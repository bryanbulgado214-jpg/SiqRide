-- SiqRide: instant renter verification, plus a license check at pickup
--
-- Waiting hours for an admin doesn't work for a tourist at a rental stall. So:
--   1. The server checks each submitted license with an AI model and records
--      the outcome through record_auto_verification(): approve (instant),
--      retry (the renter can fix it right away: blurry photo, typo, expired),
--      or review (an admin decides; only these reach the admins).
--      Renters can't call it usefully: it needs a secret only the server has
--      (app_settings 'auto_verification_secret', unreadable from the API).
--   2. The owner checks the renter's physical license and face at pickup and
--      taps "License checked" (mark_license_checked); a rental can't be marked
--      completed without it.
--
-- To turn automatic checks on (SQL editor), then put the returned value in the
-- server's AUTO_VERIFICATION_SECRET environment variable:
--   INSERT INTO app_settings (key, value)
--   SELECT 'auto_verification_secret',
--          replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
--   RETURNING value;
-- Without it, every submission goes to the admins as before.

-- ============================================================
-- 1. AUTOMATIC VERIFICATION
-- ============================================================

ALTER TABLE renter_verifications
  ADD COLUMN auto_check JSONB,
  ADD COLUMN auto_checked_at TIMESTAMPTZ,
  ADD COLUMN auto_attempts INT NOT NULL DEFAULT 0;

COMMENT ON COLUMN renter_verifications.auto_check IS 'What the automatic license check found (decision, reason, details), for admins';
COMMENT ON COLUMN renter_verifications.auto_attempts IS 'Automatic "please fix and resend" rounds; after 2, an admin decides instead';

-- Same as 00010, plus: renters can't write the automatic-check columns.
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
    NEW.auto_check := NULL;
    NEW.auto_checked_at := NULL;
    NEW.auto_attempts := 0;
  ELSE
    NEW.renter_id := OLD.renter_id;
    NEW.admin_notes := OLD.admin_notes;
    NEW.reviewed_by := OLD.reviewed_by;
    NEW.reviewed_at := OLD.reviewed_at;
    NEW.auto_check := OLD.auto_check;
    NEW.auto_checked_at := OLD.auto_checked_at;
    NEW.auto_attempts := OLD.auto_attempts;
  END IF;

  IF NEW.status = 'pending' THEN
    IF NOT (is_own_upload('licenses', NEW.license_url)
            AND is_own_upload('licenses', NEW.license_back_url)
            AND is_own_upload('selfies', NEW.selfie_url)) THEN
      RAISE EXCEPTION 'Upload the front and back of your license and a selfie first' USING ERRCODE = '23514';
    END IF;
    IF length(trim(coalesce(NEW.license_number, ''))) NOT BETWEEN 4 AND 30 THEN
      RAISE EXCEPTION 'Enter your license number' USING ERRCODE = '23514';
    END IF;
    IF NEW.license_expiry IS NULL OR NEW.license_expiry <= (now() AT TIME ZONE 'Asia/Manila')::date THEN
      RAISE EXCEPTION 'Your driver''s license has expired' USING ERRCODE = '23514';
    END IF;
    IF trim(coalesce(NEW.emergency_contact_name, '')) = ''
       OR length(regexp_replace(coalesce(NEW.emergency_contact_phone, ''), '\D', '', 'g')) < 7 THEN
      RAISE EXCEPTION 'Add an emergency contact name and phone number' USING ERRCODE = '23514';
    END IF;
    NEW.license_number := upper(trim(NEW.license_number));
    NEW.submitted_at := now();
  END IF;

  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.notify_admins_of_verification_review(p_renter_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_name text;
BEGIN
  SELECT coalesce(nullif(trim(full_name), ''), 'A renter') INTO v_name FROM profiles WHERE id = p_renter_id;
  INSERT INTO notifications (user_id, title, body, link)
  SELECT p.id,
         'Renter verification to review',
         coalesce(v_name, 'A renter') || ' submitted their driver''s license and selfie.'
           || CASE WHEN p_reason IS NOT NULL THEN ' ' || p_reason ELSE '' END,
         '/admin/renter-verifications'
    FROM profiles p
   WHERE p.role = 'admin';
END $$;

REVOKE ALL ON FUNCTION public.notify_admins_of_verification_review(uuid, text) FROM PUBLIC, anon, authenticated;

-- With automatic checks on, admins hear only about submissions the check
-- sends to them (record_auto_verification); otherwise about every submission.
CREATE OR REPLACE FUNCTION public.notify_admins_of_verification()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status <> 'pending' OR (TG_OP = 'UPDATE' AND OLD.status = 'pending') THEN
    RETURN NEW;
  END IF;
  IF app_setting('auto_verification_secret') IS NOT NULL THEN
    RETURN NEW;
  END IF;
  PERFORM notify_admins_of_verification_review(NEW.renter_id, NULL);
  RETURN NEW;
END $$;

-- Called by the server after the automatic check. Returns the new status.
CREATE OR REPLACE FUNCTION public.record_auto_verification(
  p_secret text,
  p_renter_id uuid,
  p_decision text,         -- 'approve' | 'retry' | 'review'
  p_reason text,           -- for 'retry': shown to the renter; for 'review': shown to admins
  p_details jsonb
)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_secret text := app_setting('auto_verification_secret');
  v       renter_verifications%ROWTYPE;
  v_decision text := p_decision;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
BEGIN
  IF v_secret IS NULL OR p_secret IS DISTINCT FROM v_secret THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF v_decision NOT IN ('approve', 'retry', 'review') THEN
    RAISE EXCEPTION 'Unknown decision %', v_decision USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v FROM renter_verifications WHERE renter_id = p_renter_id FOR UPDATE;
  IF NOT FOUND OR v.status <> 'pending' THEN
    RETURN coalesce(v.status::text, 'unsubmitted');
  END IF;

  -- Two automatic "fix and resend" rounds at most; then a person looks.
  IF v_decision = 'retry' AND v.auto_attempts >= 2 THEN
    v_decision := 'review';
    v_reason := 'The automatic check asked them to fix it twice already: ' || coalesce(v_reason, 'see details');
  END IF;

  UPDATE renter_verifications
     SET auto_check = coalesce(p_details, '{}'::jsonb)
                      || jsonb_build_object('decision', v_decision, 'reason', v_reason),
         auto_checked_at = now(),
         status = CASE v_decision WHEN 'approve' THEN 'approved'::verification_status
                                  WHEN 'retry' THEN 'rejected'::verification_status
                                  ELSE status END,
         admin_notes = CASE v_decision WHEN 'retry' THEN v_reason
                                       WHEN 'approve' THEN NULL
                                       ELSE admin_notes END,
         reviewed_at = CASE WHEN v_decision IN ('approve', 'retry') THEN now() ELSE reviewed_at END,
         reviewed_by = CASE WHEN v_decision IN ('approve', 'retry') THEN NULL ELSE reviewed_by END,
         auto_attempts = auto_attempts + CASE WHEN v_decision = 'retry' THEN 1 ELSE 0 END
   WHERE id = v.id;

  IF v_decision = 'approve' THEN
    INSERT INTO notifications (user_id, title, body, link)
    VALUES (p_renter_id, 'Verification approved!', 'Your driver''s license is verified. You can now book scooters.', '/renter/verify');
    RETURN 'approved';
  ELSIF v_decision = 'retry' THEN
    RETURN 'rejected';
  END IF;

  PERFORM notify_admins_of_verification_review(p_renter_id, v_reason);
  RETURN 'pending';
END $$;

REVOKE ALL ON FUNCTION public.record_auto_verification(text, uuid, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_auto_verification(text, uuid, text, text, jsonb) TO authenticated;

-- ============================================================
-- 2. LICENSE CHECK AT PICKUP
-- ============================================================

ALTER TABLE bookings
  ADD COLUMN license_checked_at TIMESTAMPTZ,
  ADD COLUMN license_checked_by UUID REFERENCES profiles(id);

COMMENT ON COLUMN bookings.license_checked_at IS 'When the owner checked the renter''s physical license and face at pickup';

-- What the owner needs at pickup: the renter's name and license details, for
-- paid bookings with them only.
CREATE OR REPLACE FUNCTION public.get_booking_renter_license(p_booking_id uuid)
RETURNS TABLE (full_name text, license_number text, license_expiry date, license_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.full_name, v.license_number, v.license_expiry, v.license_url
    FROM bookings b
    JOIN profiles p ON p.id = b.renter_id
    JOIN renter_verifications v ON v.renter_id = b.renter_id
   WHERE b.id = p_booking_id
     AND b.status = 'paid_confirmed'
     AND (b.owner_id = auth.uid() OR is_admin());
$$;

REVOKE ALL ON FUNCTION public.get_booking_renter_license(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_booking_renter_license(uuid) TO authenticated;

-- True if the caller owns a paid booking with the renter whose current
-- license photo (front) this is. Used by the storage policy below.
CREATE OR REPLACE FUNCTION public.can_view_license_for_pickup(p_path text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
      FROM renter_verifications v
      JOIN bookings b ON b.renter_id = v.renter_id
     WHERE v.license_url = p_path
       AND b.owner_id = auth.uid()
       AND b.status = 'paid_confirmed'
  );
$$;

REVOKE ALL ON FUNCTION public.can_view_license_for_pickup(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_license_for_pickup(text) TO authenticated;

CREATE POLICY "Owners can view a renter's license at pickup"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'licenses' AND can_view_license_for_pickup(name));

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
  IF b.status <> 'paid_confirmed' THEN
    RAISE EXCEPTION 'The license is checked at pickup, once the booking is paid' USING ERRCODE = 'P0001';
  END IF;
  IF b.license_checked_at IS NOT NULL THEN
    RETURN b.license_checked_at;
  END IF;

  UPDATE bookings SET license_checked_at = now(), license_checked_by = auth.uid() WHERE id = b.id;
  RETURN now();
END $$;

REVOKE ALL ON FUNCTION public.mark_license_checked(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_license_checked(uuid) TO authenticated;

-- API users can't set the check themselves (only mark_license_checked can),
-- and a rental can't be completed before the license was checked.
CREATE OR REPLACE FUNCTION public.guard_booking_license_check()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT is_api_user() OR is_admin() THEN
    RETURN NEW;
  END IF;
  IF (NEW.license_checked_at, NEW.license_checked_by) IS DISTINCT FROM (OLD.license_checked_at, OLD.license_checked_by) THEN
    RAISE EXCEPTION 'Use "License checked" on the booking to record the pickup check' USING ERRCODE = '42501';
  END IF;
  IF NEW.status = 'completed' AND OLD.status <> 'completed' AND NEW.license_checked_at IS NULL THEN
    RAISE EXCEPTION 'Check the renter''s driver''s license at pickup before completing the rental' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_guard_booking_license_check BEFORE UPDATE ON bookings
  FOR EACH ROW EXECUTE FUNCTION guard_booking_license_check();
