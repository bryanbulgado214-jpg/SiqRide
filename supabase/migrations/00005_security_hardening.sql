-- SiqRide: Security hardening (December 2026 review)
--
-- Why: the Supabase anon key ships to every browser, so any signed-in user can
-- call the database directly and skip the server actions. RLS + triggers here
-- are the real security boundary. This migration:
--   * stops privilege escalation (users making themselves admin/approved)
--   * enforces "no booking unless verified" and server-computed prices in the DB
--   * enforces allowed status transitions for bookings and tuktuk rides
--   * fixes UPDATE policies that blocked legitimate owner/driver actions
--     (Postgres reuses USING as WITH CHECK when WITH CHECK is omitted)
--   * moves cross-user writes (payments, conversations, notifications) into
--     SECURITY DEFINER functions with their own checks
--
-- Pattern: guard triggers only restrict API users (roles anon/authenticated).
-- Migrations, the service role and the SECURITY DEFINER functions below run as
-- the table owner and are trusted.

-- ============================================================
-- Helpers
-- ============================================================

CREATE OR REPLACE FUNCTION public.get_user_role()
RETURNS user_role
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin');
$$;

-- True for requests from the public API. False for migrations, the service
-- role, and code running inside the SECURITY DEFINER functions in this file.
CREATE OR REPLACE FUNCTION public.is_api_user()
RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT current_user IN ('anon', 'authenticated');
$$;

CREATE OR REPLACE FUNCTION public.is_verified_renter(p_user uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM renter_verifications
    WHERE renter_id = p_user AND status IN ('approved', 'verified')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_approved_owner(p_user uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM owner_driver_applications
    WHERE applicant_id = p_user AND status = 'approved'
  );
$$;

-- Is the vehicle already taken (accepted or paid) for any day in [p_from, p_to)?
-- SECURITY DEFINER because renters can't see other people's bookings.
CREATE OR REPLACE FUNCTION public.vehicle_is_booked(
  p_vehicle uuid, p_from date, p_to date, p_exclude uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM bookings
    WHERE vehicle_id = p_vehicle
      AND status IN ('accepted_awaiting_payment', 'paid_confirmed')
      AND (p_exclude IS NULL OR id <> p_exclude)
      AND daterange(pickup_date, return_date) && daterange(p_from, p_to)
  );
$$;

CREATE OR REPLACE FUNCTION public.manila_today()
RETURNS date
LANGUAGE sql STABLE AS $$
  SELECT (now() AT TIME ZONE 'Asia/Manila')::date;
$$;

-- ============================================================
-- PROFILES: nobody but an admin can change a role
-- ============================================================

CREATE OR REPLACE FUNCTION public.guard_profiles()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT is_api_user() OR is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Owners/drivers may sign up as such, but can't list or drive until an
    -- admin approves their application (see is_approved_owner).
    IF NEW.role NOT IN ('renter', 'owner', 'driver') THEN
      RAISE EXCEPTION 'Cannot sign up with role %', NEW.role USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.role IS DISTINCT FROM OLD.role OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Only an admin can change account roles' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER trg_guard_profiles BEFORE INSERT OR UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION guard_profiles();

CREATE POLICY "Admins can update profiles"
  ON profiles FOR UPDATE
  USING (is_admin())
  WITH CHECK (is_admin());

-- ============================================================
-- RENTER_VERIFICATIONS: only admins decide the outcome
-- ============================================================

CREATE OR REPLACE FUNCTION public.guard_renter_verifications()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT is_api_user() THEN
    RETURN NEW;
  END IF;

  IF is_admin() THEN
    IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
      NEW.reviewed_by := auth.uid();
      NEW.reviewed_at := now();
      INSERT INTO admin_audit_logs (admin_id, action, target_type, target_id, details)
      VALUES (
        auth.uid(),
        CASE WHEN NEW.status IN ('approved', 'verified') THEN 'approve_renter'::audit_action
             WHEN NEW.status = 'rejected' THEN 'reject_renter'::audit_action
             ELSE 'other'::audit_action END,
        'renter_verification', NEW.id,
        jsonb_build_object('renter_id', NEW.renter_id, 'from', OLD.status, 'to', NEW.status, 'notes', NEW.admin_notes)
      );
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status NOT IN ('unsubmitted', 'pending') THEN
    RAISE EXCEPTION 'Only an admin can approve or reject a verification' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.admin_notes := NULL;
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
  ELSE
    NEW.renter_id := OLD.renter_id;
    NEW.admin_notes := OLD.admin_notes;
    NEW.reviewed_by := OLD.reviewed_by;
    NEW.reviewed_at := OLD.reviewed_at;
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER trg_guard_renter_verifications BEFORE INSERT OR UPDATE ON renter_verifications
  FOR EACH ROW EXECUTE FUNCTION guard_renter_verifications();

-- ============================================================
-- OWNER_DRIVER_APPLICATIONS: only admins decide; approval sets the role
-- ============================================================

CREATE OR REPLACE FUNCTION public.guard_owner_applications()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT is_api_user() THEN
    RETURN NEW;
  END IF;

  IF is_admin() THEN
    IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
      NEW.reviewed_by := auth.uid();
      NEW.reviewed_at := now();
      IF NEW.status = 'approved' THEN
        UPDATE profiles
          SET role = CASE WHEN NEW.owner_role = 'driver' THEN 'driver'::user_role ELSE 'owner'::user_role END
          WHERE id = NEW.applicant_id AND role <> 'admin';
      END IF;
      INSERT INTO admin_audit_logs (admin_id, action, target_type, target_id, details)
      VALUES (
        auth.uid(),
        CASE WHEN NEW.status = 'approved' THEN 'approve_owner'::audit_action
             WHEN NEW.status = 'rejected' THEN 'reject_owner'::audit_action
             ELSE 'other'::audit_action END,
        'owner_driver_application', NEW.id,
        jsonb_build_object('applicant_id', NEW.applicant_id, 'from', OLD.status, 'to', NEW.status, 'notes', NEW.admin_notes)
      );
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status NOT IN ('pending', 'pending_approval') THEN
    RAISE EXCEPTION 'Only an admin can approve or reject an application' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.admin_notes := NULL;
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
  ELSE
    NEW.applicant_id := OLD.applicant_id;
    NEW.admin_notes := OLD.admin_notes;
    NEW.reviewed_by := OLD.reviewed_by;
    NEW.reviewed_at := OLD.reviewed_at;
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER trg_guard_owner_applications BEFORE INSERT OR UPDATE ON owner_driver_applications
  FOR EACH ROW EXECUTE FUNCTION guard_owner_applications();

-- ============================================================
-- VEHICLES: listings need an approved owner and admin review
-- ============================================================

CREATE OR REPLACE FUNCTION public.guard_vehicles()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT is_api_user() THEN
    RETURN NEW;
  END IF;

  IF is_admin() THEN
    IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
      NEW.reviewed_by := auth.uid();
      NEW.reviewed_at := now();
      INSERT INTO admin_audit_logs (admin_id, action, target_type, target_id, details)
      VALUES (
        auth.uid(),
        CASE WHEN NEW.status = 'approved' THEN 'approve_vehicle'::audit_action
             WHEN NEW.status = 'rejected' THEN 'reject_vehicle'::audit_action
             ELSE 'other'::audit_action END,
        'vehicle', NEW.id,
        jsonb_build_object('owner_id', NEW.owner_id, 'from', OLD.status, 'to', NEW.status, 'notes', NEW.admin_notes)
      );
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NOT is_approved_owner(auth.uid()) THEN
      RAISE EXCEPTION 'Your owner account is still awaiting admin approval' USING ERRCODE = '42501';
    END IF;
    IF NEW.status NOT IN ('draft', 'pending_approval') THEN
      RAISE EXCEPTION 'New listings must be reviewed by an admin' USING ERRCODE = '42501';
    END IF;
    NEW.admin_notes := NULL;
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
    RETURN NEW;
  END IF;

  NEW.owner_id := OLD.owner_id;
  NEW.admin_notes := OLD.admin_notes;
  NEW.reviewed_by := OLD.reviewed_by;
  NEW.reviewed_at := OLD.reviewed_at;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       -- submit (or withdraw) a listing for review
       (OLD.status IN ('draft', 'rejected', 'pending_approval') AND NEW.status IN ('draft', 'pending_approval'))
       -- pause / resume a listing that an admin already approved
    OR (OLD.status IN ('approved', 'inactive', 'unavailable') AND NEW.status IN ('approved', 'inactive', 'unavailable'))
  ) THEN
    RAISE EXCEPTION 'Changing a listing from % to % needs an admin', OLD.status, NEW.status
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER trg_guard_vehicles BEFORE INSERT OR UPDATE ON vehicles
  FOR EACH ROW EXECUTE FUNCTION guard_vehicles();

CREATE POLICY "Owners can delete own unapproved vehicles"
  ON vehicles FOR DELETE
  USING (owner_id = auth.uid() AND status <> 'approved');

-- ============================================================
-- BOOKINGS
-- ============================================================

-- On insert the database decides price, owner, status and expiry.
CREATE OR REPLACE FUNCTION public.guard_bookings_insert()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_owner uuid;
  v_rate numeric(10,2);
  v_status vehicle_status;
BEGIN
  IF NOT is_api_user() THEN
    RETURN NEW;
  END IF;

  IF NEW.renter_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'You can only book for yourself' USING ERRCODE = '42501';
  END IF;
  IF NOT is_verified_renter(auth.uid()) THEN
    RAISE EXCEPTION 'You need to be verified before booking' USING ERRCODE = '42501';
  END IF;

  SELECT owner_id, daily_rate, status INTO v_owner, v_rate, v_status
    FROM vehicles WHERE id = NEW.vehicle_id;
  IF NOT FOUND OR v_status <> 'approved' THEN
    RAISE EXCEPTION 'This vehicle is not available' USING ERRCODE = 'P0001';
  END IF;
  IF v_owner = auth.uid() THEN
    RAISE EXCEPTION 'You cannot book your own vehicle' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.return_date <= NEW.pickup_date THEN
    RAISE EXCEPTION 'Return date must be after pick-up date' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.pickup_date < manila_today() THEN
    RAISE EXCEPTION 'Pick-up date is in the past' USING ERRCODE = 'P0001';
  END IF;
  IF vehicle_is_booked(NEW.vehicle_id, NEW.pickup_date, NEW.return_date) THEN
    RAISE EXCEPTION 'This vehicle is already booked for those dates' USING ERRCODE = 'P0001';
  END IF;

  NEW.owner_id := v_owner;
  NEW.daily_rate := v_rate;
  NEW.duration_days := NEW.return_date - NEW.pickup_date;
  NEW.total_amount := v_rate * NEW.duration_days;
  NEW.status := 'pending_owner_response';
  NEW.decline_reason := NULL;
  NEW.request_expires_at := now() + interval '1 hour';
  NEW.created_at := now();
  RETURN NEW;
END $$;

CREATE TRIGGER trg_guard_bookings_insert BEFORE INSERT ON bookings
  FOR EACH ROW EXECUTE FUNCTION guard_bookings_insert();

-- On update only the status (and a decline reason) may change, along allowed paths.
-- paid_confirmed is set only by confirm_mock_payment() (and later the manual
-- payment-proof flow). Admins may override anything.
CREATE OR REPLACE FUNCTION public.guard_bookings_update()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_expired boolean := OLD.request_expires_at <= now();
BEGIN
  IF NOT is_api_user() OR is_admin() THEN
    RETURN NEW;
  END IF;

  IF (NEW.renter_id, NEW.vehicle_id, NEW.owner_id, NEW.pickup_date, NEW.return_date,
      NEW.pickup_location, NEW.duration_days, NEW.daily_rate, NEW.total_amount,
      NEW.request_expires_at, NEW.created_at)
     IS DISTINCT FROM
     (OLD.renter_id, OLD.vehicle_id, OLD.owner_id, OLD.pickup_date, OLD.return_date,
      OLD.pickup_location, OLD.duration_days, OLD.daily_rate, OLD.total_amount,
      OLD.request_expires_at, OLD.created_at) THEN
    RAISE EXCEPTION 'Only the booking status can be changed' USING ERRCODE = '42501';
  END IF;

  IF NEW.decline_reason IS DISTINCT FROM OLD.decline_reason AND NEW.status <> 'declined' THEN
    RAISE EXCEPTION 'A decline reason can only be set when declining' USING ERRCODE = '42501';
  END IF;

  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;

  IF NOT (
       (v_uid = OLD.renter_id AND OLD.status IN ('pending_owner_response', 'accepted_awaiting_payment')
          AND NEW.status = 'cancelled')
    OR (v_uid = OLD.owner_id AND OLD.status = 'pending_owner_response' AND NOT v_expired
          AND NEW.status IN ('accepted_awaiting_payment', 'declined'))
    OR (v_uid IN (OLD.owner_id, OLD.renter_id) AND OLD.status = 'pending_owner_response' AND v_expired
          AND NEW.status = 'expired')
    OR (v_uid = OLD.owner_id AND OLD.status = 'paid_confirmed' AND NEW.status = 'completed')
  ) THEN
    RAISE EXCEPTION 'This booking cannot change from % to %', OLD.status, NEW.status
      USING ERRCODE = '42501';
  END IF;

  IF NEW.status = 'accepted_awaiting_payment'
     AND vehicle_is_booked(NEW.vehicle_id, NEW.pickup_date, NEW.return_date, NEW.id) THEN
    RAISE EXCEPTION 'You already accepted another booking for those dates' USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER trg_guard_bookings_update BEFORE UPDATE ON bookings
  FOR EACH ROW EXECUTE FUNCTION guard_bookings_update();

DROP POLICY "Renters can create bookings" ON bookings;
DROP POLICY "Renters can cancel own pending bookings" ON bookings;
DROP POLICY "Owners can respond to bookings" ON bookings;
DROP POLICY "Owners can mark paid bookings completed" ON bookings;

CREATE POLICY "Verified renters can create bookings"
  ON bookings FOR INSERT
  WITH CHECK (renter_id = auth.uid() AND is_verified_renter(auth.uid()));

CREATE POLICY "Renters can update own open bookings"
  ON bookings FOR UPDATE
  USING (renter_id = auth.uid() AND status IN ('pending_owner_response', 'accepted_awaiting_payment'))
  WITH CHECK (renter_id = auth.uid());

CREATE POLICY "Owners can update bookings for their vehicles"
  ON bookings FOR UPDATE
  USING (owner_id = auth.uid() AND status IN ('pending_owner_response', 'paid_confirmed'))
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "Admins can update bookings"
  ON bookings FOR UPDATE
  USING (is_admin())
  WITH CHECK (is_admin());

-- ============================================================
-- TUKTUK_RIDE_REQUESTS
-- ============================================================

CREATE OR REPLACE FUNCTION public.guard_tuktuk_insert()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT is_api_user() THEN
    RETURN NEW;
  END IF;

  IF NEW.renter_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'You can only request rides for yourself' USING ERRCODE = '42501';
  END IF;
  IF NEW.ride_date < manila_today() THEN
    RAISE EXCEPTION 'Ride date is in the past' USING ERRCODE = 'P0001';
  END IF;

  NEW.driver_id := NULL;
  NEW.total_amount := NULL;
  NEW.status := 'pending_driver_response';
  NEW.decline_reason := NULL;
  NEW.request_expires_at := now() + interval '1 hour';
  NEW.created_at := now();
  RETURN NEW;
END $$;

CREATE TRIGGER trg_guard_tuktuk_insert BEFORE INSERT ON tuktuk_ride_requests
  FOR EACH ROW EXECUTE FUNCTION guard_tuktuk_insert();

CREATE OR REPLACE FUNCTION public.guard_tuktuk_update()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_expired boolean := OLD.request_expires_at <= now();
  v_driver boolean := is_approved_owner(auth.uid());
BEGIN
  IF NOT is_api_user() OR is_admin() THEN
    RETURN NEW;
  END IF;

  IF (NEW.renter_id, NEW.pickup_location, NEW.dropoff_location, NEW.ride_date, NEW.ride_time,
      NEW.passengers, NEW.request_expires_at, NEW.created_at)
     IS DISTINCT FROM
     (OLD.renter_id, OLD.pickup_location, OLD.dropoff_location, OLD.ride_date, OLD.ride_time,
      OLD.passengers, OLD.request_expires_at, OLD.created_at) THEN
    RAISE EXCEPTION 'Only the ride status can be changed' USING ERRCODE = '42501';
  END IF;

  -- Driver accepts an open request: claims it and sets the fare
  IF OLD.status = 'pending_driver_response' AND NEW.status = 'accepted_awaiting_payment' THEN
    IF NOT v_driver OR OLD.driver_id IS NOT NULL OR NEW.driver_id IS DISTINCT FROM v_uid
       OR v_expired OR NEW.total_amount IS NULL OR NEW.total_amount <= 0 THEN
      RAISE EXCEPTION 'You cannot accept this ride' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.driver_id IS DISTINCT FROM OLD.driver_id
     AND NOT (OLD.status = 'pending_driver_response' AND NEW.status = 'declined'
              AND v_driver AND OLD.driver_id IS NULL AND NEW.driver_id = v_uid) THEN
    RAISE EXCEPTION 'The driver can only be set by accepting or declining' USING ERRCODE = '42501';
  END IF;
  IF NEW.total_amount IS DISTINCT FROM OLD.total_amount THEN
    RAISE EXCEPTION 'The fare can only be set when accepting' USING ERRCODE = '42501';
  END IF;
  IF NEW.decline_reason IS DISTINCT FROM OLD.decline_reason AND NEW.status <> 'declined' THEN
    RAISE EXCEPTION 'A decline reason can only be set when declining' USING ERRCODE = '42501';
  END IF;

  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;

  IF NOT (
       (v_uid = OLD.renter_id AND OLD.status IN ('pending_driver_response', 'accepted_awaiting_payment')
          AND NEW.status = 'cancelled')
    OR (v_driver AND OLD.status = 'pending_driver_response' AND NOT v_expired
          AND (OLD.driver_id IS NULL OR OLD.driver_id = v_uid) AND NEW.status = 'declined')
    OR ((v_uid = OLD.renter_id OR v_driver) AND OLD.status = 'pending_driver_response' AND v_expired
          AND NEW.status = 'expired')
    OR (v_uid = OLD.driver_id AND OLD.status = 'paid_confirmed' AND NEW.status = 'completed')
  ) THEN
    RAISE EXCEPTION 'This ride cannot change from % to %', OLD.status, NEW.status
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER trg_guard_tuktuk_update BEFORE UPDATE ON tuktuk_ride_requests
  FOR EACH ROW EXECUTE FUNCTION guard_tuktuk_update();

DROP POLICY "Drivers can view pending tuktuk requests" ON tuktuk_ride_requests;
DROP POLICY "Drivers can accept/decline tuktuk requests" ON tuktuk_ride_requests;
DROP POLICY "Renters can cancel own pending tuktuk requests" ON tuktuk_ride_requests;

CREATE POLICY "Approved drivers can view open and own tuktuk requests"
  ON tuktuk_ride_requests FOR SELECT
  USING (is_approved_owner(auth.uid()) AND (driver_id IS NULL OR driver_id = auth.uid()));

CREATE POLICY "Approved drivers can update open and own tuktuk requests"
  ON tuktuk_ride_requests FOR UPDATE
  USING (
    is_approved_owner(auth.uid())
    AND ((driver_id IS NULL AND status = 'pending_driver_response') OR driver_id = auth.uid())
  )
  WITH CHECK (driver_id = auth.uid() OR (driver_id IS NULL AND status = 'expired'));

CREATE POLICY "Renters can update own open tuktuk requests"
  ON tuktuk_ride_requests FOR UPDATE
  USING (renter_id = auth.uid() AND status IN ('pending_driver_response', 'accepted_awaiting_payment'))
  WITH CHECK (renter_id = auth.uid());

CREATE POLICY "Admins can update tuktuk requests"
  ON tuktuk_ride_requests FOR UPDATE
  USING (is_admin())
  WITH CHECK (is_admin());

-- ============================================================
-- PAYMENTS: no direct inserts; mock payments go through a function
-- ============================================================

DROP POLICY "Payers can create payments" ON payments;

-- TEMPORARY until the manual GCash/Maya proof flow exists. The renter confirms
-- their own "payment", so this is OFF unless a developer enables it:
--   ALTER DATABASE postgres SET app.allow_mock_payments = 'on';
CREATE OR REPLACE FUNCTION public.confirm_mock_payment(p_booking_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b bookings%ROWTYPE;
  v_payment uuid;
BEGIN
  IF coalesce(current_setting('app.allow_mock_payments', true), '') <> 'on' THEN
    RAISE EXCEPTION 'Mock payments are disabled' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR b.renter_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;
  IF b.status <> 'accepted_awaiting_payment' THEN
    RAISE EXCEPTION 'This booking is not awaiting payment' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO payments (booking_id, payer_id, amount, method, status, provider_ref)
  VALUES (b.id, b.renter_id, b.total_amount, 'mock', 'paid',
          'MOCK-' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSMS'))
  RETURNING id INTO v_payment;

  UPDATE bookings SET status = 'paid_confirmed' WHERE id = b.id;

  INSERT INTO conversations (booking_id, renter_id, owner_driver_id)
  VALUES (b.id, b.renter_id, b.owner_id)
  ON CONFLICT (booking_id) DO NOTHING;

  INSERT INTO notifications (user_id, title, body, link)
  VALUES (b.owner_id, 'Payment received!',
          'The renter has completed payment. You can now message each other.',
          '/owner/bookings/' || b.id);

  RETURN v_payment;
END $$;

REVOKE ALL ON FUNCTION public.confirm_mock_payment(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.confirm_mock_payment(uuid) TO authenticated;

-- ============================================================
-- NOTIFICATIONS: users may notify themselves or people they have a booking with
-- ============================================================

CREATE OR REPLACE FUNCTION public.notify_user(
  p_user_id uuid, p_title text, p_body text, p_link text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT (
       is_admin()
    OR p_user_id = v_uid
    OR EXISTS (SELECT 1 FROM bookings
               WHERE (renter_id = v_uid AND owner_id = p_user_id)
                  OR (owner_id = v_uid AND renter_id = p_user_id))
    OR EXISTS (SELECT 1 FROM tuktuk_ride_requests
               WHERE (renter_id = v_uid AND driver_id = p_user_id)
                  OR (driver_id = v_uid AND renter_id = p_user_id))
  ) THEN
    RAISE EXCEPTION 'You can only notify people you have a booking with' USING ERRCODE = '42501';
  END IF;

  IF p_link IS NOT NULL AND (left(p_link, 1) <> '/' OR left(p_link, 2) = '//') THEN
    RAISE EXCEPTION 'Notification links must be paths inside SiqRide' USING ERRCODE = '22023';
  END IF;

  INSERT INTO notifications (user_id, title, body, link)
  VALUES (p_user_id, left(p_title, 120), left(p_body, 1000), p_link);
END $$;

REVOKE ALL ON FUNCTION public.notify_user(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.notify_user(uuid, text, text, text) TO authenticated;

-- ============================================================
-- MESSAGES: recipients may only mark messages read
-- ============================================================

CREATE OR REPLACE FUNCTION public.guard_messages_update()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF is_api_user()
     AND (NEW.conversation_id, NEW.sender_id, NEW.body, NEW.created_at)
         IS DISTINCT FROM (OLD.conversation_id, OLD.sender_id, OLD.body, OLD.created_at) THEN
    RAISE EXCEPTION 'Messages cannot be edited' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_guard_messages_update BEFORE UPDATE ON messages
  FOR EACH ROW EXECUTE FUNCTION guard_messages_update();

-- ============================================================
-- REVIEWS: must match the booking's vehicle and owner
-- ============================================================

DROP POLICY "Renters can create reviews for completed bookings" ON reviews;

CREATE POLICY "Renters can review their completed bookings"
  ON reviews FOR INSERT
  WITH CHECK (
    reviewer_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.id = reviews.booking_id
        AND b.renter_id = auth.uid()
        AND b.status = 'completed'
        AND b.vehicle_id = reviews.vehicle_id
        AND b.owner_id = reviews.owner_id
    )
  );
