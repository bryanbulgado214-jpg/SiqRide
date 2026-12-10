-- SiqRide: owners block dates, and a scheduled job sends booking reminders
--
-- 1. Blocked dates (vehicle_blocks): an owner marks days a scooter isn't
--    available on SiqRide (personal use, repairs, rented to a walk-in
--    customer). Renters can't book over them; owners can't block over a
--    confirmed booking. Renters and guests see only "unavailable" ranges
--    (get_vehicle_unavailable_dates), never the reason.
--    Blocking the days of an app booking that was just cancelled (or reported
--    as a renter no-show), or the days right after a rental ends, is how an
--    off-app deal would look: it raises a 'blocked_after_booking' flag.
--
-- 2. send_booking_reminders() runs every 15 minutes (pg_cron, where available):
--    expires unanswered requests, reminds both sides on pickup and return
--    day, asks the renter "Did you get your scooter?" / "When did you return
--    it?", nudges owners to record payments and mark rentals completed, and
--    flags confirmed bookings past their return date with no payment
--    ('payment_not_recorded'). Each reminder goes out once per booking
--    (booking_reminders). Reminders are in-app notifications (Alerts).

-- ============================================================
-- 1. NEW FLAG KINDS
-- ============================================================

ALTER TABLE booking_flags DROP CONSTRAINT booking_flags_kind_check;
ALTER TABLE booking_flags ADD CONSTRAINT booking_flags_kind_check CHECK (kind IN (
  'owner_no_show', 'renter_no_show', 'pickup_not_recorded', 'returned_late',
  'rebooked_shorter', 'cancelled_at_pickup', 'blocked_after_booking', 'payment_not_recorded'));

-- ============================================================
-- 2. BLOCKED DATES
-- ============================================================

CREATE TABLE public.vehicle_blocks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id  uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  owner_id    uuid NOT NULL REFERENCES profiles(id),
  start_date  date NOT NULL,
  end_date    date NOT NULL,                       -- last blocked day (inclusive)
  reason      text NOT NULL CHECK (reason IN ('personal', 'maintenance', 'walk_in', 'other')),
  note        text CHECK (length(note) <= 200),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_block_dates CHECK (end_date >= start_date AND end_date - start_date < 366)
);

CREATE INDEX idx_vehicle_blocks_vehicle ON vehicle_blocks(vehicle_id, end_date);

COMMENT ON TABLE vehicle_blocks IS 'Days an owner made a vehicle unavailable on SiqRide. Renters see them only through get_vehicle_unavailable_dates().';

ALTER TABLE vehicle_blocks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners view their blocked dates"
  ON vehicle_blocks FOR SELECT USING (owner_id = auth.uid() OR is_admin());
CREATE POLICY "Owners block dates on their vehicles"
  ON vehicle_blocks FOR INSERT
  WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM vehicles v WHERE v.id = vehicle_id AND v.owner_id = auth.uid()));
CREATE POLICY "Owners remove their blocked dates"
  ON vehicle_blocks FOR DELETE USING (owner_id = auth.uid() OR is_admin());
-- No UPDATE: remove a block and add a new one.

/** Any block on the vehicle that covers a day of [p_from, p_to) (booking convention: the return day is free). */
CREATE OR REPLACE FUNCTION public.vehicle_is_blocked(p_vehicle uuid, p_from date, p_to date)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM vehicle_blocks
     WHERE vehicle_id = p_vehicle
       AND daterange(start_date, end_date, '[]') && daterange(p_from, p_to)
  );
$$;

CREATE OR REPLACE FUNCTION public.guard_vehicle_blocks()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.created_at := now();
  IF NEW.end_date < NEW.start_date THEN
    RAISE EXCEPTION 'The last blocked day can''t be before the first' USING ERRCODE = 'P0001';
  END IF;
  IF NOT is_api_user() OR is_admin() THEN
    RETURN NEW;
  END IF;
  IF NEW.start_date < manila_today() THEN
    RAISE EXCEPTION 'You can only block today or later' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM bookings
     WHERE vehicle_id = NEW.vehicle_id
       AND status::text IN ('accepted_awaiting_payment', 'payment_submitted', 'paid_confirmed')
       AND daterange(pickup_date, return_date) && daterange(NEW.start_date, NEW.end_date, '[]')
  ) THEN
    RAISE EXCEPTION 'You have a confirmed booking on some of those dates' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_guard_vehicle_blocks BEFORE INSERT ON vehicle_blocks
  FOR EACH ROW EXECUTE FUNCTION guard_vehicle_blocks();

-- Renters can't request blocked days; owners can't accept a request over their own block.
CREATE OR REPLACE FUNCTION public.guard_booking_blocks()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT is_api_user() OR is_admin() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF vehicle_is_blocked(NEW.vehicle_id, NEW.pickup_date, NEW.return_date) THEN
      RAISE EXCEPTION 'This vehicle isn''t available on some of those dates' USING ERRCODE = 'P0001';
    END IF;
  ELSIF NEW.status = 'accepted_awaiting_payment' AND OLD.status IS DISTINCT FROM NEW.status
        AND vehicle_is_blocked(NEW.vehicle_id, NEW.pickup_date, NEW.return_date) THEN
    RAISE EXCEPTION 'You blocked some of these dates. Remove the block under Availability first, or decline' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_guard_booking_blocks BEFORE INSERT OR UPDATE OF status ON bookings
  FOR EACH ROW EXECUTE FUNCTION guard_booking_blocks();

-- What a renter (or guest) may know: which days are taken, from today on.
-- Ranges are inclusive (start_date .. end_date are both unavailable).
CREATE OR REPLACE FUNCTION public.get_vehicle_unavailable_dates(p_vehicle uuid)
RETURNS TABLE (start_date date, end_date date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s, e FROM (
    SELECT b.pickup_date AS s, b.return_date - 1 AS e
      FROM bookings b
     WHERE b.vehicle_id = p_vehicle
       AND b.status::text IN ('accepted_awaiting_payment', 'payment_submitted', 'paid_confirmed')
    UNION ALL
    SELECT k.start_date, k.end_date FROM vehicle_blocks k WHERE k.vehicle_id = p_vehicle
  ) taken
  WHERE e >= manila_today()
    AND EXISTS (SELECT 1 FROM vehicles v WHERE v.id = p_vehicle AND v.status = 'approved')
  ORDER BY s;
$$;

REVOKE ALL ON FUNCTION public.get_vehicle_unavailable_dates(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_vehicle_unavailable_dates(uuid) TO anon, authenticated;

-- Blocking the days of an app booking that was just called off, or the days
-- right after a rental ends, looks like the rental carried on outside the app.
CREATE OR REPLACE FUNCTION public.flag_suspicious_block()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b bookings%ROWTYPE;
  v_vehicle text;
  v_renter text;
  v_range text := to_char(NEW.start_date, 'FMMon FMDD')
                  || CASE WHEN NEW.end_date > NEW.start_date THEN '–' || to_char(NEW.end_date, 'FMMon FMDD') ELSE '' END;
  v_reason text := CASE NEW.reason WHEN 'personal' THEN 'personal use' WHEN 'maintenance' THEN 'maintenance'
                                   WHEN 'walk_in' THEN 'walk-in customer' ELSE 'other' END;
BEGIN
  SELECT make || ' ' || model INTO v_vehicle FROM vehicles WHERE id = NEW.vehicle_id;

  -- A cancelled (or "renter didn't show up") booking for those days in the last 14 days
  SELECT * INTO b FROM bookings
   WHERE vehicle_id = NEW.vehicle_id
     AND status = 'cancelled'
     AND accepted_at IS NOT NULL
     AND cancelled_at > now() - interval '14 days'
     AND daterange(pickup_date, return_date) && daterange(NEW.start_date, NEW.end_date, '[]')
   ORDER BY cancelled_at DESC
   LIMIT 1;
  IF FOUND THEN
    SELECT full_name INTO v_renter FROM profiles WHERE id = b.renter_id;
    PERFORM flag_booking(b.id, 'blocked_after_booking',
      'Owner blocked ' || v_range || ' (' || v_reason || ') for the ' || v_vehicle || ', the dates of '
        || coalesce(v_renter, 'a renter') || '''s booking that was '
        || CASE WHEN b.no_show_by = 'renter' THEN 'reported as a renter no-show' ELSE 'cancelled' END
        || '. Did the rental happen outside the app?');
    RETURN NULL;
  END IF;

  -- A rental under way (or just finished) that ends the day the block starts, or the day before
  SELECT * INTO b FROM bookings
   WHERE vehicle_id = NEW.vehicle_id
     AND status IN ('paid_confirmed', 'completed')
     AND NEW.start_date BETWEEN return_date - 1 AND return_date + 1
   ORDER BY return_date DESC
   LIMIT 1;
  IF FOUND THEN
    SELECT full_name INTO v_renter FROM profiles WHERE id = b.renter_id;
    PERFORM flag_booking(b.id, 'blocked_after_booking',
      'Owner blocked ' || v_range || ' (' || v_reason || ') for the ' || v_vehicle || ', right after '
        || coalesce(v_renter, 'a renter') || '''s rental ending ' || to_char(b.return_date, 'FMMon FMDD')
        || '. Did the renter keep it longer outside the app?');
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER trg_flag_suspicious_block AFTER INSERT ON vehicle_blocks
  FOR EACH ROW EXECUTE FUNCTION flag_suspicious_block();

-- ============================================================
-- 3. SCHEDULED REMINDERS
-- ============================================================

-- Which reminders went out, so each is sent once per booking.
CREATE TABLE public.booking_reminders (
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  kind       text NOT NULL,
  sent_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (booking_id, kind)
);
ALTER TABLE booking_reminders ENABLE ROW LEVEL SECURITY; -- no policies: internal only

CREATE OR REPLACE FUNCTION public.send_reminder(
  p_booking uuid, p_kind text, p_user uuid, p_title text, p_body text, p_link text
)
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO booking_reminders (booking_id, kind) VALUES (p_booking, p_kind) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;
  INSERT INTO notifications (user_id, title, body, link) VALUES (p_user, p_title, p_body, p_link);
  RETURN 1;
END $$;

REVOKE ALL ON FUNCTION public.send_reminder(uuid, text, uuid, text, text, text) FROM PUBLIC, anon, authenticated;

-- p_now is for tests; the schedule calls it without arguments.
CREATE OR REPLACE FUNCTION public.send_booking_reminders(p_now timestamptz DEFAULT now())
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_local timestamp := p_now AT TIME ZONE 'Asia/Manila';
  v_today date := v_local::date;
  v_hour int := extract(hour FROM v_local);
  v_sent int := 0;
  r record;
BEGIN
  -- Requests the owner never answered
  FOR r IN
    SELECT b.id, b.renter_id FROM bookings b
     WHERE b.status = 'pending_owner_response' AND b.request_expires_at <= p_now
  LOOP
    UPDATE bookings SET status = 'expired' WHERE id = r.id;
    INSERT INTO notifications (user_id, title, body, link)
    VALUES (r.renter_id, 'Request expired', 'The owner didn''t respond in time. Nothing was charged; try another scooter.',
            '/renter/bookings/' || r.id);
    v_sent := v_sent + 1;
  END LOOP;

  FOR r IN
    SELECT b.*, v.make || ' ' || v.model AS vehicle, rp.full_name AS renter_name
      FROM bookings b
      JOIN vehicles v ON v.id = b.vehicle_id
      JOIN profiles rp ON rp.id = b.renter_id
     WHERE b.status IN ('accepted_awaiting_payment', 'paid_confirmed', 'completed')
       AND b.pickup_date <= v_today + 1
       AND b.return_date >= v_today - 14
  LOOP
    IF r.status = 'accepted_awaiting_payment' THEN
      -- Morning of pickup day: both sides
      IF r.pickup_date = v_today AND v_hour >= 7 THEN
        v_sent := v_sent + send_reminder(r.id, 'pickup_today_renter', r.renter_id, 'Pickup today',
          'Bring your driver''s license and ₱' || to_char(r.total_amount, 'FM999,999,990.00')
            || ' for the ' || r.vehicle || '. Pay the owner once you have the scooter.',
          '/renter/bookings/' || r.id);
        v_sent := v_sent + send_reminder(r.id, 'pickup_today_owner', r.owner_id, 'Pickup today',
          'Check ' || r.renter_name || '''s license, hand over the ' || r.vehicle
            || ', then record the payment in the app.',
          '/owner/bookings/' || r.id);
      END IF;
      -- Evening of pickup day (or later): ask the renter
      IF r.renter_pickup_confirmed_at IS NULL
         AND (r.pickup_date < v_today OR (r.pickup_date = v_today AND v_hour >= 18)) THEN
        v_sent := v_sent + send_reminder(r.id, 'pickup_check', r.renter_id, 'Did you get your scooter?',
          'Let us know on the booking, or report it if the owner didn''t show up.',
          '/renter/bookings/' || r.id);
      END IF;
      -- Day after pickup with nothing recorded: nudge the owner
      IF r.pickup_date < v_today THEN
        v_sent := v_sent + send_reminder(r.id, 'record_payment', r.owner_id, 'Record the payment',
          'The pickup for the ' || r.vehicle || ' was ' || to_char(r.pickup_date, 'FMMon FMDD')
            || '. Record how ' || r.renter_name || ' paid you, or report that they didn''t show up.',
          '/owner/bookings/' || r.id);
      END IF;
      -- Past the return date and still nothing: tell admins
      IF r.return_date < v_today
         AND NOT EXISTS (SELECT 1 FROM booking_flags f WHERE f.booking_id = r.id AND f.kind = 'payment_not_recorded') THEN
        PERFORM flag_booking(r.id, 'payment_not_recorded',
          'The ' || r.vehicle || ' booking for ' || to_char(r.pickup_date, 'FMMon FMDD') || '–' || to_char(r.return_date, 'FMMon FMDD')
            || ' has ended, but the owner never recorded a payment and nobody reported a no-show'
            || CASE WHEN r.renter_pickup_confirmed_at IS NOT NULL THEN ' (the renter says they got the scooter).' ELSE '.' END);
        v_sent := v_sent + 1;
      END IF;
    END IF;

    IF r.status = 'paid_confirmed' THEN
      IF r.return_date = v_today AND v_hour >= 7 THEN
        v_sent := v_sent + send_reminder(r.id, 'return_today', r.renter_id, 'Return day',
          'Return the ' || r.vehicle || ' to the owner today. Keeping it longer? Book the extra days in SiqRide.',
          '/renter/bookings/' || r.id);
      END IF;
      IF r.return_date < v_today THEN
        v_sent := v_sent + send_reminder(r.id, 'mark_completed', r.owner_id, 'Mark the rental completed',
          'Once you have the ' || r.vehicle || ' back, mark the booking completed so '
            || r.renter_name || ' can leave a review.',
          '/owner/bookings/' || r.id);
      END IF;
    END IF;

    IF r.status IN ('paid_confirmed', 'completed') AND r.renter_returned_on IS NULL
       AND (r.return_date < v_today OR (r.return_date = v_today AND v_hour >= 18)) THEN
      v_sent := v_sent + send_reminder(r.id, 'return_check', r.renter_id, 'When did you return the scooter?',
        'Confirm the day on your booking. It keeps your rental record accurate.',
        '/renter/bookings/' || r.id);
    END IF;
  END LOOP;

  RETURN v_sent;
END $$;

REVOKE ALL ON FUNCTION public.send_booking_reminders(timestamptz) FROM PUBLIC, anon, authenticated;

-- Run it every 15 minutes where pg_cron exists (hosted Supabase). Local test
-- databases (PGlite) don't have it; there the function is called directly.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
    PERFORM cron.schedule('siqride-booking-reminders', '*/15 * * * *', 'SELECT public.send_booking_reminders()');
  ELSE
    RAISE NOTICE 'pg_cron is not available: booking reminders will not run on a schedule';
  END IF;
END $$;
