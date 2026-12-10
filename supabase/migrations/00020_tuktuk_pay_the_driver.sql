-- SiqRide: tuktuk rides, paid to the driver
--
-- Rides could be requested and accepted but never finished: nothing moved an
-- accepted ride to paid (the mock payment only covered scooter bookings), and
-- drivers only saw unanswered requests. Now, like scooters (00013):
--   * the driver accepts and sets the fare: "Confirmed · pay the driver"
--   * the passenger pays at the end of the ride (cash, GCash or Maya) and the
--     driver records it (record_ride_payment) from the ride date: the ride is
--     completed and the payment stored
--   * either side can call off an accepted ride (cancel_ride); a driver must
--     say why, and the other side is told
--   * approved tuktuk drivers are alerted to each new request, and requests
--     nobody answered expire every 5 minutes (pg_cron) with a note to the passenger
--   * the passenger sees how the driver takes payment (get_ride_payment_details)
-- No commission on rides yet.

ALTER TABLE tuktuk_ride_requests
  ADD COLUMN accepted_at timestamptz,
  ADD COLUMN completed_at timestamptz,
  ADD COLUMN cancelled_at timestamptz,
  ADD COLUMN cancelled_by text CHECK (cancelled_by IN ('renter', 'driver')),
  ADD COLUMN cancel_reason text CHECK (length(cancel_reason) <= 300);

-- These columns are set by the database only (the 00005 guard predates them).
CREATE OR REPLACE FUNCTION public.stamp_tuktuk_status()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF is_api_user() AND NOT is_admin() THEN
    NEW.accepted_at := OLD.accepted_at;
    NEW.completed_at := OLD.completed_at;
    NEW.cancelled_at := OLD.cancelled_at;
    NEW.cancelled_by := OLD.cancelled_by;
    NEW.cancel_reason := OLD.cancel_reason;
    IF NEW.status = 'cancelled' AND OLD.status <> 'cancelled' THEN
      NEW.cancelled_at := now();
      NEW.cancelled_by := 'renter'; -- the only API user the guard lets cancel
    END IF;
  END IF;
  IF NEW.status = 'accepted_awaiting_payment' AND OLD.status = 'pending_driver_response' THEN
    NEW.accepted_at := now();
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_stamp_tuktuk_status BEFORE UPDATE ON tuktuk_ride_requests
  FOR EACH ROW EXECUTE FUNCTION stamp_tuktuk_status();

-- How the passenger can pay this driver (cash and/or GCash/Maya).
CREATE OR REPLACE FUNCTION public.get_ride_payment_details(p_ride uuid)
RETURNS TABLE (accepts_cash boolean, gcash_number text, gcash_name text, maya_number text, maya_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r tuktuk_ride_requests%ROWTYPE;
BEGIN
  SELECT * INTO r FROM tuktuk_ride_requests WHERE id = p_ride;
  IF NOT FOUND OR r.driver_id IS NULL
     OR NOT (auth.uid() IN (r.renter_id, r.driver_id) OR is_admin())
     OR r.status <> 'accepted_awaiting_payment' THEN
    RETURN;
  END IF;
  RETURN QUERY
    SELECT coalesce(d.accepts_cash, true), d.gcash_number, d.gcash_name, d.maya_number, d.maya_name
      FROM (SELECT 1) one
      LEFT JOIN owner_payment_details d ON d.owner_id = r.driver_id;
END $$;
REVOKE ALL ON FUNCTION public.get_ride_payment_details(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_ride_payment_details(uuid) TO authenticated;

-- The driver records the fare paid at the end of the ride; the ride is done.
CREATE OR REPLACE FUNCTION public.record_ride_payment(p_ride uuid, p_method text, p_reference text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r tuktuk_ride_requests%ROWTYPE;
  v_ref text := nullif(upper(regexp_replace(coalesce(p_reference, ''), '\s', '', 'g')), '');
  v_label text;
  v_payment uuid;
BEGIN
  SELECT * INTO r FROM tuktuk_ride_requests WHERE id = p_ride FOR UPDATE;
  IF NOT FOUND OR r.driver_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Ride not found' USING ERRCODE = 'P0002';
  END IF;
  IF r.status <> 'accepted_awaiting_payment' THEN
    RAISE EXCEPTION 'This ride isn''t waiting for payment' USING ERRCODE = 'P0001';
  END IF;
  IF r.ride_date > manila_today() THEN
    RAISE EXCEPTION 'You can record the payment on the day of the ride' USING ERRCODE = 'P0001';
  END IF;
  IF p_method IS NULL OR p_method NOT IN ('cash', 'gcash', 'maya') THEN
    RAISE EXCEPTION 'Choose how the passenger paid: cash, GCash or Maya' USING ERRCODE = 'P0001';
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

  INSERT INTO payments (tuktuk_request_id, payer_id, amount, method, status, reference_number, reviewed_at, reviewed_by)
  VALUES (r.id, r.renter_id, r.total_amount, p_method::payment_method, 'paid', v_ref, now(), auth.uid())
  RETURNING id INTO v_payment;

  UPDATE tuktuk_ride_requests SET status = 'completed', completed_at = now() WHERE id = r.id;

  INSERT INTO notifications (user_id, title, body, link)
  VALUES (r.renter_id, 'Thanks for riding!',
          'Your driver recorded your fare of ₱' || to_char(r.total_amount, 'FM999,999,990.00') || ' by ' || v_label
            || '. If that''s wrong, tell us from Help.',
          '/renter/tuktuk');
  RETURN v_payment;
END $$;
REVOKE ALL ON FUNCTION public.record_ride_payment(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_ride_payment(uuid, text, text) TO authenticated;

-- Calling off a ride: the passenger any time before it's done, the driver once
-- accepted (with a reason). The other side is told.
CREATE OR REPLACE FUNCTION public.cancel_ride(p_ride uuid, p_reason text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r tuktuk_ride_requests%ROWTYPE;
  v_reason text := nullif(left(btrim(coalesce(p_reason, '')), 300), '');
  v_by text;
  v_when text;
BEGIN
  SELECT * INTO r FROM tuktuk_ride_requests WHERE id = p_ride FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR auth.uid() NOT IN (r.renter_id, coalesce(r.driver_id, r.renter_id)) THEN
    RAISE EXCEPTION 'Ride not found' USING ERRCODE = 'P0002';
  END IF;
  v_by := CASE WHEN auth.uid() = r.renter_id THEN 'renter' ELSE 'driver' END;
  IF NOT (r.status = 'accepted_awaiting_payment' OR (v_by = 'renter' AND r.status = 'pending_driver_response')) THEN
    RAISE EXCEPTION 'This ride can''t be cancelled any more' USING ERRCODE = 'P0001';
  END IF;
  IF v_by = 'driver' AND length(coalesce(v_reason, '')) < 3 THEN
    RAISE EXCEPTION 'Tell the passenger why you''re cancelling' USING ERRCODE = '23514';
  END IF;

  UPDATE tuktuk_ride_requests
     SET status = 'cancelled', cancelled_at = now(), cancelled_by = v_by, cancel_reason = v_reason
   WHERE id = r.id;

  v_when := to_char(r.ride_date, 'FMMon FMDD') || ' at ' || to_char(r.ride_time, 'FMHH12:MI AM');
  IF v_by = 'driver' THEN
    INSERT INTO notifications (user_id, title, body, link)
    VALUES (r.renter_id, 'Your driver cancelled',
            'Your tuktuk ride on ' || v_when || ' was cancelled by the driver: ' || v_reason || '. You can request another ride.',
            '/renter/tuktuk');
  ELSIF r.driver_id IS NOT NULL THEN
    INSERT INTO notifications (user_id, title, body, link)
    VALUES (r.driver_id, 'Ride cancelled',
            'The passenger cancelled the tuktuk ride on ' || v_when || coalesce(': ' || v_reason, '') || '.',
            '/owner/tuktuk-requests');
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.cancel_ride(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_ride(uuid, text) TO authenticated;

-- Approved tuktuk drivers hear about every new request (they have an hour).
CREATE OR REPLACE FUNCTION public.notify_drivers_of_ride()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO notifications (user_id, title, body, link)
  SELECT a.applicant_id, 'New tuktuk request',
         NEW.passengers || CASE WHEN NEW.passengers = 1 THEN ' passenger' ELSE ' passengers' END
           || ' from ' || left(NEW.pickup_location, 60) || ' to ' || left(NEW.dropoff_location, 60)
           || ' on ' || to_char(NEW.ride_date, 'FMMon FMDD') || ' at ' || to_char(NEW.ride_time, 'FMHH12:MI AM')
           || '. Answer within an hour.',
         '/owner/tuktuk-requests'
    FROM owner_driver_applications a
   WHERE a.status = 'approved' AND a.owner_role IN ('driver', 'both') AND a.applicant_id <> NEW.renter_id;
  RETURN NULL;
END $$;

CREATE TRIGGER trg_notify_drivers_of_ride
  AFTER INSERT ON tuktuk_ride_requests
  FOR EACH ROW EXECUTE FUNCTION notify_drivers_of_ride();

-- Requests nobody accepted in time.
CREATE OR REPLACE FUNCTION public.expire_tuktuk_requests(p_now timestamptz DEFAULT now())
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r record;
  v_count integer := 0;
BEGIN
  FOR r IN
    UPDATE tuktuk_ride_requests SET status = 'expired'
     WHERE status = 'pending_driver_response' AND request_expires_at <= p_now
    RETURNING id, renter_id, ride_date, ride_time
  LOOP
    INSERT INTO notifications (user_id, title, body, link)
    VALUES (r.renter_id, 'No driver this time',
            'No driver accepted your tuktuk ride for ' || to_char(r.ride_date, 'FMMon FMDD') || ' at '
              || to_char(r.ride_time, 'FMHH12:MI AM') || ' within an hour. You can send the request again.',
            '/renter/tuktuk');
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END $$;
REVOKE EXECUTE ON FUNCTION public.expire_tuktuk_requests(timestamptz) FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
    PERFORM cron.schedule('siqride-expire-rides', '*/5 * * * *', 'SELECT public.expire_tuktuk_requests()');
  ELSE
    RAISE NOTICE 'pg_cron is not available: unanswered tuktuk requests will not expire on a schedule';
  END IF;
END $$;
