-- SiqRide: complete renter verification
--
-- Renters verify when they first tap "Book" (/renter/verify). Before this, the
-- sign-up form showed upload tiles but never uploaded anything, so no
-- verification request ever reached an admin. This migration:
--   1. adds the fields the verification needs: license back, number, expiry and
--      an emergency contact (license_url is the front of the license)
--   2. makes the guard check that a submission is complete, not expired, and
--      points at photos the renter actually uploaded to their own folders
--   3. notifies admins when a verification is submitted

-- ============================================================
-- 1. FIELDS
-- ============================================================

ALTER TABLE renter_verifications
  ADD COLUMN license_back_url TEXT,
  ADD COLUMN license_number TEXT,
  ADD COLUMN license_expiry DATE,
  ADD COLUMN emergency_contact_name TEXT,
  ADD COLUMN emergency_contact_phone TEXT,
  ADD COLUMN emergency_contact_relationship TEXT,
  ADD COLUMN submitted_at TIMESTAMPTZ;

COMMENT ON COLUMN renter_verifications.license_url IS 'Front of the driver''s license (path in the licenses bucket)';
COMMENT ON COLUMN renter_verifications.license_back_url IS 'Back of the driver''s license (path in the licenses bucket)';

-- ============================================================
-- 2. GUARD: complete submissions of the renter's own photos
-- ============================================================

-- True if the signed-in user uploaded this object into their own folder.
-- SECURITY DEFINER so the guard can look in storage.objects; it only answers
-- for paths in the caller's own folder.
CREATE OR REPLACE FUNCTION public.is_own_upload(p_bucket text, p_path text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_path IS NOT NULL
     AND auth.uid() IS NOT NULL
     AND split_part(p_path, '/', 1) = auth.uid()::text
     AND EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = p_bucket AND o.name = p_path);
$$;

REVOKE ALL ON FUNCTION public.is_own_upload(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_own_upload(text, text) TO authenticated;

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

  -- Submitting for review: everything an admin needs must be there.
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

-- ============================================================
-- 3. TELL ADMINS ABOUT NEW SUBMISSIONS
-- ============================================================

CREATE OR REPLACE FUNCTION public.notify_admins_of_verification()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_name text;
BEGIN
  IF NEW.status <> 'pending' OR (TG_OP = 'UPDATE' AND OLD.status = 'pending') THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(nullif(trim(full_name), ''), 'A renter') INTO v_name
    FROM profiles WHERE id = NEW.renter_id;

  INSERT INTO notifications (user_id, title, body, link)
  SELECT p.id,
         'Renter verification to review',
         coalesce(v_name, 'A renter') || ' submitted their driver''s license and selfie.',
         '/admin/renter-verifications'
    FROM profiles p
   WHERE p.role = 'admin';

  RETURN NEW;
END $$;

CREATE TRIGGER trg_notify_admins_of_verification
  AFTER INSERT OR UPDATE OF status ON renter_verifications
  FOR EACH ROW EXECUTE FUNCTION notify_admins_of_verification();
