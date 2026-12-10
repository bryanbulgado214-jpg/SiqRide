-- SiqRide: owner and driver applications that actually reach admins
--
-- The owner/driver sign-up form showed upload tiles but never uploaded
-- anything or created an application, so no owner could be approved without
-- editing the database. Now (like renter verification, 00010):
--   * sign-up only creates the account; the owner then fills in /apply, which
--     uploads the photos from the browser to their own folders (ids, selfies)
--   * this guard checks a submission is complete and points at photos the
--     applicant uploaded; drivers (who carry passengers) must use a driver's
--     license as their ID
--   * admins are notified, and must give a reason to reject
-- An applicant can resubmit after a rejection (00003 policy), not while pending.

ALTER TABLE owner_driver_applications
  ADD COLUMN id_type text CHECK (id_type IN (
    'drivers_license', 'philsys', 'passport', 'umid', 'postal', 'voters', 'prc', 'other')),
  ADD COLUMN id_back_url text,
  ADD COLUMN municipality text CHECK (municipality IN (
    'Siquijor', 'Larena', 'Enrique Villanueva', 'Maria', 'Lazi', 'San Juan')),
  ADD COLUMN address text CHECK (length(address) <= 200),
  ADD COLUMN submitted_at timestamptz;

COMMENT ON COLUMN owner_driver_applications.id_url IS 'Front of the government ID (path in the private ids bucket)';
COMMENT ON COLUMN owner_driver_applications.id_back_url IS 'Back of the ID, if it has one (ids bucket)';
COMMENT ON COLUMN owner_driver_applications.municipality IS 'Where on Siquijor the applicant is based';

CREATE OR REPLACE FUNCTION public.guard_owner_applications()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT is_api_user() THEN
    RETURN NEW;
  END IF;

  IF is_admin() THEN
    IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
      IF NEW.status = 'rejected' AND length(trim(coalesce(NEW.admin_notes, ''))) < 3 THEN
        RAISE EXCEPTION 'Say why the application is rejected, so the applicant can fix it' USING ERRCODE = '23514';
      END IF;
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

  IF NEW.status <> 'pending' THEN
    RAISE EXCEPTION 'Only an admin can approve or reject an application' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.admin_notes := NULL;
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
  ELSE
    NEW.applicant_id := OLD.applicant_id;
    NEW.admin_notes := OLD.admin_notes; -- the last rejection reason stays for the admin to see
    NEW.reviewed_by := OLD.reviewed_by;
    NEW.reviewed_at := OLD.reviewed_at;
    NEW.created_at := OLD.created_at;
  END IF;

  -- Everything an admin needs to decide
  IF NOT (is_own_upload('ids', NEW.id_url) AND is_own_upload('selfies', NEW.selfie_url)) THEN
    RAISE EXCEPTION 'Upload a photo of your ID and a selfie first' USING ERRCODE = '23514';
  END IF;
  IF NEW.id_back_url IS NOT NULL AND NOT is_own_upload('ids', NEW.id_back_url) THEN
    RAISE EXCEPTION 'Upload the back of your ID again' USING ERRCODE = '23514';
  END IF;
  IF NEW.id_type IS NULL THEN
    RAISE EXCEPTION 'Choose which ID you''re sending' USING ERRCODE = '23514';
  END IF;
  IF NEW.owner_role IN ('driver', 'both') AND NEW.id_type <> 'drivers_license' THEN
    RAISE EXCEPTION 'Tuktuk drivers need to send their driver''s license as their ID' USING ERRCODE = '23514';
  END IF;
  IF NEW.municipality IS NULL THEN
    RAISE EXCEPTION 'Choose the town where you''re based' USING ERRCODE = '23514';
  END IF;
  NEW.address := nullif(trim(NEW.address), '');
  NEW.submitted_at := now();

  RETURN NEW;
END $$;

-- Tell admins about new and resubmitted applications.
CREATE OR REPLACE FUNCTION public.notify_admins_of_owner_application()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_name text;
  v_role text := CASE NEW.owner_role WHEN 'driver' THEN 'tuktuk driver' WHEN 'both' THEN 'owner and driver' ELSE 'scooter owner' END;
BEGIN
  IF NEW.status <> 'pending' OR (TG_OP = 'UPDATE' AND OLD.status = 'pending') THEN
    RETURN NULL;
  END IF;
  SELECT coalesce(nullif(trim(full_name), ''), 'Someone') INTO v_name FROM profiles WHERE id = NEW.applicant_id;
  INSERT INTO notifications (user_id, title, body, link)
  SELECT p.id, 'Owner application to review',
         coalesce(v_name, 'Someone') || ' applied as a ' || v_role
           || coalesce(' in ' || NEW.municipality, '')
           || CASE WHEN TG_OP = 'UPDATE' THEN ' (resubmitted after a rejection).' ELSE '.' END,
         '/admin/owner-driver-approvals'
    FROM profiles p WHERE p.role = 'admin';
  RETURN NULL;
END $$;

CREATE TRIGGER trg_notify_admins_of_owner_application
  AFTER INSERT OR UPDATE OF status ON owner_driver_applications
  FOR EACH ROW EXECUTE FUNCTION notify_admins_of_owner_application();
