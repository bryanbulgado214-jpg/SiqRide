-- SiqRide: pay at pickup, no-show reports, and checks against off-app deals
--
-- Paying the owner before seeing the scooter leaves the renter exposed if the
-- owner never turns up. So, for now, nothing is paid upfront (00012's "send a
-- receipt first" flow is retired):
--
--   pending_owner_response --owner accepts--> accepted_awaiting_payment
--       ("Confirmed · pay at pickup"; the chat opens so they can arrange it)
--   at pickup: the owner checks the license (mark_license_checked), takes the
--       money (cash, GCash or Maya) and records it (record_pickup_payment)
--       --> paid_confirmed ("Rental under way"; commission now owed)
--   either side can report a no-show from the pickup date (report_no_show)
--       --> cancelled, with no_show_by set; admins are alerted
--
-- Against "book 5 days, agree on 3 in the app, pay the rest in cash":
--   * dates can't be edited after acceptance (00005); cancelling and rebooking
--     the same owner for less within a week keeps the original commission
--   * the renter separately confirms they got the scooter and when they
--     returned it; mismatches with the owner's records raise admin flags
--   * cancelling an accepted booking at pickup time raises a flag
-- Flags are in booking_flags; admins see them at /admin/flags.
--
-- New enum values can't be used in the transaction that adds them (setup.sql
-- is one transaction), so 'cash' only appears inside plpgsql bodies.

ALTER TYPE payment_method ADD VALUE IF NOT EXISTS 'cash';

-- ============================================================
-- 1. RETIRE THE PAY-FIRST FLOW (00012)
-- ============================================================

DROP FUNCTION IF EXISTS public.submit_payment_proof(uuid, text, text, text);
DROP FUNCTION IF EXISTS public.review_payment(uuid, boolean, text);

-- Anything sent under the old flow goes back to "pay at pickup".
UPDATE payments SET status = 'failed', rejection_reason = 'Replaced by paying at pickup', updated_at = now()
 WHERE status = 'pending' AND booking_id IN (SELECT id FROM bookings WHERE status::text = 'payment_submitted');
UPDATE bookings SET status = 'accepted_awaiting_payment' WHERE status::text = 'payment_submitted';

-- ============================================================
-- 2. HOW THE OWNER TAKES PAYMENT: cash, GCash, Maya
-- ============================================================

ALTER TABLE owner_payment_details ADD COLUMN accepts_cash boolean NOT NULL DEFAULT true;
ALTER TABLE owner_payment_details DROP CONSTRAINT chk_some_method;
ALTER TABLE owner_payment_details ADD CONSTRAINT chk_some_method
  CHECK (accepts_cash OR gcash_number IS NOT NULL OR maya_number IS NOT NULL);

COMMENT ON TABLE owner_payment_details IS 'How an owner takes payment at pickup (no row = cash only). Renters read it through get_booking_payment_details().';

DROP FUNCTION IF EXISTS public.get_booking_payment_details(uuid);

-- For the renter (and owner, admins) of a confirmed booking: how to pay at pickup.
CREATE FUNCTION public.get_booking_payment_details(p_booking_id uuid)
RETURNS TABLE (accepts_cash boolean, gcash_number text, gcash_name text, maya_number text, maya_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b bookings%ROWTYPE;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND
     OR NOT (auth.uid() IN (b.renter_id, b.owner_id) OR is_admin())
     OR b.status::text NOT IN ('accepted_awaiting_payment', 'paid_confirmed') THEN
    RETURN;
  END IF;
  RETURN QUERY
    SELECT coalesce(d.accepts_cash, true), d.gcash_number, d.gcash_name, d.maya_number, d.maya_name
      FROM (SELECT 1) one
      LEFT JOIN owner_payment_details d ON d.owner_id = b.owner_id;
END $$;

REVOKE ALL ON FUNCTION public.get_booking_payment_details(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_booking_payment_details(uuid) TO authenticated;

-- ============================================================
-- 3. BOOKING COLUMNS AND WHO MAY WRITE THEM
-- ============================================================

ALTER TABLE bookings
  ADD COLUMN accepted_at TIMESTAMPTZ,
  ADD COLUMN cancelled_at TIMESTAMPTZ,
  ADD COLUMN no_show_by TEXT CHECK (no_show_by IN ('owner', 'renter')),
  ADD COLUMN no_show_reported_at TIMESTAMPTZ,
  ADD COLUMN no_show_note TEXT CHECK (length(no_show_note) <= 300),
  ADD COLUMN renter_pickup_confirmed_at TIMESTAMPTZ,
  ADD COLUMN renter_returned_on DATE,
  ADD COLUMN commission_basis_booking_id UUID REFERENCES bookings(id);

COMMENT ON COLUMN bookings.no_show_by IS 'Who didn''t turn up at pickup, as reported by the other side (the booking is then cancelled)';
COMMENT ON COLUMN bookings.renter_pickup_confirmed_at IS 'The renter confirmed they got the scooter (checked against the owner recording the payment)';
COMMENT ON COLUMN bookings.renter_returned_on IS 'The day the renter says they returned the scooter (checked against return_date)';
COMMENT ON COLUMN bookings.commission_basis_booking_id IS 'A cancelled booking for more days with the same owner whose commission this rebooking keeps';

-- Same as 00012 without the "payment details before accepting" rule (no row
-- now means cash), plus: API users can't write the new columns directly.
CREATE OR REPLACE FUNCTION public.guard_booking_payments()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT is_api_user() OR is_admin() THEN
    RETURN NEW;
  END IF;
  IF (NEW.commission_rate, NEW.commission_amount, NEW.commission_basis_booking_id)
     IS DISTINCT FROM (OLD.commission_rate, OLD.commission_amount, OLD.commission_basis_booking_id) THEN
    RAISE EXCEPTION 'The commission is set by SiqRide' USING ERRCODE = '42501';
  END IF;
  IF (NEW.accepted_at, NEW.cancelled_at, NEW.no_show_by, NEW.no_show_reported_at, NEW.no_show_note,
      NEW.renter_pickup_confirmed_at, NEW.renter_returned_on)
     IS DISTINCT FROM
     (OLD.accepted_at, OLD.cancelled_at, OLD.no_show_by, OLD.no_show_reported_at, OLD.no_show_note,
      OLD.renter_pickup_confirmed_at, OLD.renter_returned_on) THEN
    RAISE EXCEPTION 'Use the buttons on the booking to record this' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

-- Timestamps for acceptance and cancellation (runs after the guards, by name).
CREATE OR REPLACE FUNCTION public.stamp_booking_status()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'accepted_awaiting_payment' AND NEW.accepted_at IS NULL THEN
      NEW.accepted_at := now();
    ELSIF NEW.status = 'cancelled' AND NEW.cancelled_at IS NULL THEN
      NEW.cancelled_at := now();
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_stamp_booking_status BEFORE UPDATE ON bookings
  FOR EACH ROW EXECUTE FUNCTION stamp_booking_status();

-- ============================================================
-- 4. FLAGS FOR ADMINS
-- ============================================================

CREATE TABLE public.booking_flags (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id      uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  owner_id        uuid NOT NULL REFERENCES profiles(id),
  renter_id       uuid NOT NULL REFERENCES profiles(id),
  kind            text NOT NULL CHECK (kind IN (
                    'owner_no_show', 'renter_no_show', 'pickup_not_recorded',
                    'returned_late', 'rebooked_shorter', 'cancelled_at_pickup')),
  details         text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  resolved_at     timestamptz,
  resolved_by     uuid REFERENCES profiles(id),
  resolution_note text CHECK (length(resolution_note) <= 500)
);

CREATE INDEX idx_booking_flags_open ON booking_flags(created_at) WHERE resolved_at IS NULL;
CREATE INDEX idx_booking_flags_owner ON booking_flags(owner_id, kind, created_at);

ALTER TABLE booking_flags ENABLE ROW LEVEL SECURITY;

-- Admins only. Flags are raised by the functions below, never inserted from the API.
CREATE POLICY "Admins can view booking flags"
  ON booking_flags FOR SELECT USING (is_admin());
CREATE POLICY "Admins can resolve booking flags"
  ON booking_flags FOR UPDATE USING (is_admin()) WITH CHECK (is_admin());

CREATE OR REPLACE FUNCTION public.flag_booking(p_booking_id uuid, p_kind text, p_details text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b bookings%ROWTYPE;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  INSERT INTO booking_flags (booking_id, owner_id, renter_id, kind, details)
  VALUES (b.id, b.owner_id, b.renter_id, p_kind, p_details);
  INSERT INTO notifications (user_id, title, body, link)
  SELECT p.id, 'Booking flagged', p_details, '/admin/flags'
    FROM profiles p WHERE p.role = 'admin';
END $$;

REVOKE ALL ON FUNCTION public.flag_booking(uuid, text, text) FROM PUBLIC, anon, authenticated;

-- ============================================================
-- 5. THE CHAT OPENS WHEN THE OWNER ACCEPTS
-- ============================================================

CREATE OR REPLACE FUNCTION public.open_booking_chat()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'accepted_awaiting_payment' AND OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO conversations (booking_id, renter_id, owner_driver_id)
    VALUES (NEW.id, NEW.renter_id, NEW.owner_id)
    ON CONFLICT (booking_id) DO NOTHING;
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER trg_open_booking_chat AFTER UPDATE OF status ON bookings
  FOR EACH ROW EXECUTE FUNCTION open_booking_chat();

-- ============================================================
-- 6. PICKUP: LICENSE CHECK, THEN PAYMENT
-- ============================================================

-- The owner sees the renter's license from acceptance, to check it at pickup.
CREATE OR REPLACE FUNCTION public.get_booking_renter_license(p_booking_id uuid)
RETURNS TABLE (full_name text, license_number text, license_expiry date, license_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.full_name, v.license_number, v.license_expiry, v.license_url
    FROM bookings b
    JOIN profiles p ON p.id = b.renter_id
    JOIN renter_verifications v ON v.renter_id = b.renter_id
   WHERE b.id = p_booking_id
     AND b.status IN ('accepted_awaiting_payment', 'paid_confirmed')
     AND (b.owner_id = auth.uid() OR is_admin());
$$;

CREATE OR REPLACE FUNCTION public.can_view_license_for_pickup(p_path text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
      FROM renter_verifications v
      JOIN bookings b ON b.renter_id = v.renter_id
     WHERE v.license_url = p_path
       AND b.owner_id = auth.uid()
       AND b.status IN ('accepted_awaiting_payment', 'paid_confirmed')
  );
$$;

CREATE OR REPLACE FUNCTION public.mark_license_checked(p_booking_id uuid)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b bookings%ROWTYPE;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR b.owner_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Only the owner can check the license' USING ERRCODE = '42501';
  END IF;
  IF b.status NOT IN ('accepted_awaiting_payment', 'paid_confirmed') THEN
    RAISE EXCEPTION 'The license is checked at pickup, for a confirmed booking' USING ERRCODE = 'P0001';
  END IF;
  IF b.license_checked_at IS NOT NULL THEN
    RETURN b.license_checked_at;
  END IF;

  UPDATE bookings SET license_checked_at = now(), license_checked_by = auth.uid() WHERE id = b.id;
  RETURN now();
END $$;

-- The owner took the money at pickup. Starts the rental; the commission is now owed.
CREATE OR REPLACE FUNCTION public.record_pickup_payment(p_booking_id uuid, p_method text, p_reference text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b bookings%ROWTYPE;
  v_ref text := nullif(upper(regexp_replace(coalesce(p_reference, ''), '\s', '', 'g')), '');
  v_label text;
  v_payment uuid;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR b.owner_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;
  IF b.status <> 'accepted_awaiting_payment' THEN
    RAISE EXCEPTION 'This booking isn''t waiting for payment' USING ERRCODE = 'P0001';
  END IF;
  IF b.license_checked_at IS NULL THEN
    RAISE EXCEPTION 'Check the renter''s driver''s license first' USING ERRCODE = 'P0001';
  END IF;
  IF p_method IS NULL OR p_method NOT IN ('cash', 'gcash', 'maya') THEN
    RAISE EXCEPTION 'Choose how the renter paid: cash, GCash or Maya' USING ERRCODE = 'P0001';
  END IF;
  v_label := CASE p_method WHEN 'cash' THEN 'cash' WHEN 'gcash' THEN 'GCash' ELSE 'Maya' END;

  IF p_method = 'cash' THEN
    v_ref := NULL;
  ELSIF v_ref IS NOT NULL THEN
    IF v_ref !~ '^[A-Z0-9-]{6,30}$' THEN
      RAISE EXCEPTION 'That doesn''t look like a % reference number', v_label USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM payments WHERE method::text = p_method AND reference_number = v_ref AND status <> 'failed') THEN
      RAISE EXCEPTION 'This reference number has already been used for a payment' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  INSERT INTO payments (booking_id, payer_id, amount, method, status, reference_number, reviewed_at, reviewed_by)
  VALUES (b.id, b.renter_id, b.total_amount, p_method::payment_method, 'paid', v_ref, now(), auth.uid())
  RETURNING id INTO v_payment;

  UPDATE bookings SET status = 'paid_confirmed' WHERE id = b.id;

  INSERT INTO notifications (user_id, title, body, link)
  VALUES (b.renter_id, 'Enjoy your ride!',
          'The owner recorded your payment of ₱' || to_char(b.total_amount, 'FM999,999,990.00') || ' by ' || v_label
            || '. Return the scooter by ' || to_char(b.return_date, 'FMMon FMDD') || '. If the payment is wrong, tell us from the booking.',
          '/renter/bookings/' || b.id);

  RETURN v_payment;
END $$;

REVOKE ALL ON FUNCTION public.record_pickup_payment(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_pickup_payment(uuid, text, text) TO authenticated;

-- ============================================================
-- 7. NO-SHOWS
-- ============================================================

-- From the pickup date, either side of a confirmed booking can say the other
-- didn't turn up. The booking is cancelled (no commission), the other side is
-- told and admins are alerted. An owner reported twice in 90 days has their
-- listings paused until an admin re-approves them.
CREATE OR REPLACE FUNCTION public.report_no_show(p_booking_id uuid, p_note text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b bookings%ROWTYPE;
  v_by text;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 300), '');
  v_name text;
  v_strikes int;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() NOT IN (b.renter_id, b.owner_id) THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;
  IF b.status <> 'accepted_awaiting_payment' THEN
    RAISE EXCEPTION 'Only a confirmed booking that hasn''t started can be reported as a no-show' USING ERRCODE = 'P0001';
  END IF;
  IF manila_today() < b.pickup_date THEN
    RAISE EXCEPTION 'You can report a no-show from the pickup date' USING ERRCODE = 'P0001';
  END IF;

  v_by := CASE WHEN auth.uid() = b.renter_id THEN 'owner' ELSE 'renter' END; -- who didn't show
  UPDATE bookings
     SET status = 'cancelled', no_show_by = v_by, no_show_reported_at = now(), no_show_note = v_note
   WHERE id = b.id;

  IF v_by = 'owner' THEN
    SELECT full_name INTO v_name FROM profiles WHERE id = b.owner_id;
    INSERT INTO notifications (user_id, title, body, link)
    VALUES (b.owner_id, 'Renter reported you didn''t show up',
            'The booking was cancelled. SiqRide will contact you. Repeated no-shows pause your listings.',
            '/owner/bookings/' || b.id);
    SELECT count(*) INTO v_strikes FROM booking_flags
     WHERE owner_id = b.owner_id AND kind = 'owner_no_show' AND created_at > now() - interval '90 days';
    v_strikes := v_strikes + 1;
    IF v_strikes >= 2 THEN
      UPDATE vehicles SET status = 'pending_approval' WHERE owner_id = b.owner_id AND status = 'approved';
      INSERT INTO notifications (user_id, title, body, link)
      VALUES (b.owner_id, 'Your listings are paused',
              'Renters reported ' || v_strikes || ' no-shows in 90 days. An admin will review your listings before they go live again.',
              '/owner/vehicles');
    END IF;
    PERFORM flag_booking(b.id, 'owner_no_show',
      'Renter says ' || coalesce(v_name, 'the owner') || ' didn''t turn up on ' || to_char(b.pickup_date, 'FMMon FMDD')
        || CASE WHEN v_strikes >= 2 THEN ' (' || v_strikes || ' in 90 days: listings paused)' ELSE '' END
        || coalesce(': "' || v_note || '"', '.'));
  ELSE
    SELECT full_name INTO v_name FROM profiles WHERE id = b.renter_id;
    INSERT INTO notifications (user_id, title, body, link)
    VALUES (b.renter_id, 'Booking cancelled: no-show',
            'The owner reported that you didn''t pick up the scooter. If that''s wrong, message SiqRide support.',
            '/renter/bookings/' || b.id);
    PERFORM flag_booking(b.id, 'renter_no_show',
      'Owner says ' || coalesce(v_name, 'the renter') || ' didn''t pick up on ' || to_char(b.pickup_date, 'FMMon FMDD')
        || coalesce(': "' || v_note || '"', '.'));
  END IF;

  RETURN v_by;
END $$;

REVOKE ALL ON FUNCTION public.report_no_show(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_no_show(uuid, text) TO authenticated;

-- ============================================================
-- 8. THE RENTER'S SIDE OF THE STORY
-- ============================================================

-- "Did you get your scooter?" Yes. If the owner hasn't recorded a payment,
-- the owner is reminded and admins are told.
CREATE OR REPLACE FUNCTION public.confirm_pickup_by_renter(p_booking_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b bookings%ROWTYPE;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR b.renter_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;
  IF b.status NOT IN ('accepted_awaiting_payment', 'paid_confirmed', 'completed') THEN
    RAISE EXCEPTION 'This booking isn''t active' USING ERRCODE = 'P0001';
  END IF;
  IF manila_today() < b.pickup_date THEN
    RAISE EXCEPTION 'You can confirm this from the pickup date' USING ERRCODE = 'P0001';
  END IF;
  IF b.renter_pickup_confirmed_at IS NOT NULL THEN
    RETURN;
  END IF;

  UPDATE bookings SET renter_pickup_confirmed_at = now() WHERE id = b.id;

  IF b.status = 'accepted_awaiting_payment' THEN
    INSERT INTO notifications (user_id, title, body, link)
    VALUES (b.owner_id, 'Record the payment',
            'The renter says they have the scooter. Record how they paid you on the booking.',
            '/owner/bookings/' || b.id);
    PERFORM flag_booking(b.id, 'pickup_not_recorded',
      'Renter says they got the scooter, but the owner hasn''t recorded the payment.');
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.confirm_pickup_by_renter(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_pickup_by_renter(uuid) TO authenticated;

-- "When did you return it?" Later than booked means days off the app.
CREATE OR REPLACE FUNCTION public.confirm_return_by_renter(p_booking_id uuid, p_returned_on date)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b bookings%ROWTYPE;
  v_extra int;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR b.renter_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;
  IF b.status NOT IN ('paid_confirmed', 'completed') THEN
    RAISE EXCEPTION 'You can confirm the return once the rental has started' USING ERRCODE = 'P0001';
  END IF;
  IF b.renter_returned_on IS NOT NULL THEN
    RAISE EXCEPTION 'You already told us when you returned it' USING ERRCODE = 'P0001';
  END IF;
  IF p_returned_on IS NULL OR p_returned_on < b.pickup_date OR p_returned_on > manila_today() THEN
    RAISE EXCEPTION 'Choose a date between the pickup date and today' USING ERRCODE = 'P0001';
  END IF;

  UPDATE bookings SET renter_returned_on = p_returned_on WHERE id = b.id;

  v_extra := p_returned_on - b.return_date;
  IF v_extra > 0 THEN
    PERFORM flag_booking(b.id, 'returned_late',
      'Renter returned the scooter on ' || to_char(p_returned_on, 'FMMon FMDD') || ', ' || v_extra
        || ' day' || CASE WHEN v_extra = 1 THEN '' ELSE 's' END || ' after the booked return (' || to_char(b.return_date, 'FMMon FMDD')
        || '). Days outside the app?');
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.confirm_return_by_renter(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_return_by_renter(uuid, date) TO authenticated;

-- ============================================================
-- 9. CANCEL-AND-REBOOK, AND CANCELLING AT PICKUP
-- ============================================================

-- Same as 00012, plus: rebooking the same owner for less, within a week of
-- cancelling an accepted booking for overlapping dates, keeps the original
-- booking's commission.
CREATE OR REPLACE FUNCTION public.set_booking_commission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  prev bookings%ROWTYPE;
BEGIN
  NEW.commission_rate := commission_rate();
  NEW.commission_amount := round(NEW.total_amount * NEW.commission_rate, 2);
  NEW.commission_basis_booking_id := NULL;

  SELECT * INTO prev FROM bookings p
   WHERE p.renter_id = NEW.renter_id
     AND p.owner_id = NEW.owner_id
     AND p.status = 'cancelled'
     AND p.no_show_by IS NULL
     AND p.accepted_at IS NOT NULL
     AND p.cancelled_at > now() - interval '7 days'
     AND p.total_amount > NEW.total_amount
     AND daterange(p.pickup_date - 2, p.return_date + 2) && daterange(NEW.pickup_date, NEW.return_date)
   ORDER BY p.commission_amount DESC
   LIMIT 1;
  IF FOUND AND prev.commission_amount > NEW.commission_amount THEN
    NEW.commission_amount := prev.commission_amount;
    NEW.commission_basis_booking_id := prev.id;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.flag_booking_changes()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  prev bookings%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.commission_basis_booking_id IS NOT NULL THEN
      SELECT * INTO prev FROM bookings WHERE id = NEW.commission_basis_booking_id;
      PERFORM flag_booking(NEW.id, 'rebooked_shorter',
        'Renter cancelled a ' || prev.duration_days || '-day booking and rebooked the same owner for '
          || NEW.duration_days || ' day' || CASE WHEN NEW.duration_days = 1 THEN '' ELSE 's' END
          || '. The original commission (₱' || to_char(prev.commission_amount, 'FM999,990.00') || ') still applies.');
    END IF;
  ELSIF NEW.status = 'cancelled' AND OLD.status = 'accepted_awaiting_payment'
        AND NEW.no_show_by IS NULL AND manila_today() >= NEW.pickup_date - 1 THEN
    PERFORM flag_booking(NEW.id, 'cancelled_at_pickup',
      'A confirmed booking was cancelled on ' || to_char(manila_today(), 'FMMon FMDD') || ', for pickup on '
        || to_char(NEW.pickup_date, 'FMMon FMDD') || '. Check it wasn''t rented outside the app.');
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER trg_flag_booking_insert AFTER INSERT ON bookings
  FOR EACH ROW EXECUTE FUNCTION flag_booking_changes();
CREATE TRIGGER trg_flag_booking_update AFTER UPDATE OF status ON bookings
  FOR EACH ROW EXECUTE FUNCTION flag_booking_changes();
