-- SiqRide: rental businesses and their fleets
--
-- Many owners on Siquijor run a rental shop with several scooters. Now:
--   * an owner can apply as a rental business: business name, DTI/SEC/CDA
--     registration number and a photo of the mayor's (business) permit, on top
--     of the owner's own ID and selfie (00016). Admins check it all at once.
--   * renters see the business name on its listings ("verified rental business")
--   * every scooter is checked on its own: a new listing needs photos of its
--     LTO Certificate of Registration (CR) and latest Official Receipt (OR),
--     plus a deed of sale if it isn't registered in the owner's name. They go
--     to a private bucket only the owner and admins can read.
--   * a plate number can only be listed once on SiqRide
--   * changing the plate or papers of an approved listing sends it back for review
--   * admins must say why they reject a listing, and get one alert while
--     listings are waiting (not one per scooter when a fleet is added)

-- ============================================================
-- RENTAL BUSINESSES (on the owner application)
-- ============================================================

ALTER TABLE owner_driver_applications
  ADD COLUMN account_type text NOT NULL DEFAULT 'individual' CHECK (account_type IN ('individual', 'business')),
  ADD COLUMN business_name text CHECK (length(business_name) BETWEEN 2 AND 80),
  ADD COLUMN business_reg_type text CHECK (business_reg_type IN ('dti', 'sec', 'cda')),
  ADD COLUMN business_reg_number text CHECK (length(business_reg_number) BETWEEN 3 AND 40),
  ADD COLUMN business_permit_url text,
  ADD COLUMN fleet_size integer CHECK (fleet_size BETWEEN 1 AND 500);

COMMENT ON COLUMN owner_driver_applications.business_reg_type IS 'dti (sole proprietor), sec (corporation/partnership) or cda (cooperative)';
COMMENT ON COLUMN owner_driver_applications.business_permit_url IS 'Photo of the mayor''s / business permit (path in the private ids bucket)';
COMMENT ON COLUMN owner_driver_applications.fleet_size IS 'How many vehicles the business says it has, for the admin reviewing it';

-- Business details are checked before the 00016 guard (triggers run in name order).
CREATE OR REPLACE FUNCTION public.guard_owner_application_business()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT is_api_user() OR is_admin() OR NEW.status <> 'pending' THEN
    RETURN NEW;
  END IF;

  IF NEW.account_type = 'individual' THEN
    NEW.business_name := NULL;
    NEW.business_reg_type := NULL;
    NEW.business_reg_number := NULL;
    NEW.business_permit_url := NULL;
    NEW.fleet_size := NULL;
    RETURN NEW;
  END IF;

  NEW.business_name := nullif(trim(NEW.business_name), '');
  NEW.business_reg_number := upper(nullif(trim(NEW.business_reg_number), ''));
  IF NEW.owner_role = 'driver' THEN
    RAISE EXCEPTION 'A rental business rents out vehicles: choose "Rent out scooters" or "Both"' USING ERRCODE = '23514';
  END IF;
  IF NEW.business_name IS NULL THEN
    RAISE EXCEPTION 'Enter your business name' USING ERRCODE = '23514';
  END IF;
  IF NEW.business_reg_type IS NULL OR NEW.business_reg_number IS NULL THEN
    RAISE EXCEPTION 'Enter your DTI, SEC or CDA registration number' USING ERRCODE = '23514';
  END IF;
  IF NOT is_own_upload('ids', NEW.business_permit_url) THEN
    RAISE EXCEPTION 'Upload a photo of your mayor''s or business permit' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_guard_owner_application_business
  BEFORE INSERT OR UPDATE ON owner_driver_applications
  FOR EACH ROW EXECUTE FUNCTION guard_owner_application_business();

-- Name the business in the admins' alert.
CREATE OR REPLACE FUNCTION public.notify_admins_of_owner_application()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_name text;
  v_role text := CASE
    WHEN NEW.account_type = 'business' THEN 'rental business (' || NEW.business_name || ')'
    WHEN NEW.owner_role = 'driver' THEN 'tuktuk driver'
    WHEN NEW.owner_role = 'both' THEN 'owner and driver'
    ELSE 'scooter owner' END;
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

-- Listings and reviews show the business name of approved rental businesses.
-- (CREATE OR REPLACE VIEW can only add columns at the end.)
CREATE OR REPLACE VIEW public.public_profiles
WITH (security_invoker = false) AS
SELECT p.id, p.full_name, p.avatar_url,
       (SELECT a.business_name FROM owner_driver_applications a
         WHERE a.applicant_id = p.id AND a.status = 'approved' AND a.account_type = 'business') AS business_name,
       (SELECT count(*)::int FROM vehicles v WHERE v.owner_id = p.id AND v.status = 'approved') AS listed_vehicles
FROM profiles p
WHERE EXISTS (SELECT 1 FROM vehicles v WHERE v.owner_id = p.id AND v.status = 'approved')
   OR EXISTS (SELECT 1 FROM reviews r WHERE r.reviewer_id = p.id);

-- ============================================================
-- VEHICLE PAPERS (each scooter in a fleet is checked)
-- ============================================================

INSERT INTO storage.buckets (id, name, public) VALUES ('vehicle-docs', 'vehicle-docs', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Owners can upload own vehicle papers"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'vehicle-docs' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "Owners can view own vehicle papers"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'vehicle-docs' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "Admins can view all vehicle papers"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'vehicle-docs' AND is_admin());

ALTER TABLE vehicles
  ADD COLUMN cr_url text,
  ADD COLUMN or_url text,
  ADD COLUMN deed_url text,
  ADD COLUMN submitted_at timestamptz;

COMMENT ON COLUMN vehicles.cr_url IS 'LTO Certificate of Registration photo (private vehicle-docs bucket)';
COMMENT ON COLUMN vehicles.or_url IS 'Latest LTO Official Receipt photo (vehicle-docs)';
COMMENT ON COLUMN vehicles.deed_url IS 'Deed of sale, when the vehicle isn''t registered in the owner''s name (vehicle-docs)';

/** Plates compare without spaces, dashes or case: "abc-1234" is "ABC 1234". */
CREATE OR REPLACE FUNCTION public.plate_key(p_plate text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT upper(regexp_replace(coalesce(p_plate, ''), '[^A-Za-z0-9]', '', 'g'))
$$;

-- Is this plate on another listing (any owner)? Owners can't see other owners'
-- unapproved listings, so this looks past RLS and only answers yes or no.
CREATE OR REPLACE FUNCTION public.plate_is_listed(p_plate text, p_exclude uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM vehicles
     WHERE plate_key(plate_number) = plate_key(p_plate)
       AND id IS DISTINCT FROM p_exclude
       AND status <> 'rejected'
  )
$$;
REVOKE EXECUTE ON FUNCTION public.plate_is_listed(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.plate_is_listed(text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_vehicles()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_papers_changed boolean := TG_OP = 'UPDATE' AND (
    plate_key(NEW.plate_number) IS DISTINCT FROM plate_key(OLD.plate_number)
    OR NEW.cr_url IS DISTINCT FROM OLD.cr_url
    OR NEW.or_url IS DISTINCT FROM OLD.or_url
    OR NEW.deed_url IS DISTINCT FROM OLD.deed_url);
BEGIN
  IF NOT is_api_user() THEN
    RETURN NEW;
  END IF;

  IF is_admin() THEN
    IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
      IF NEW.status = 'rejected' AND length(trim(coalesce(NEW.admin_notes, ''))) < 3 THEN
        RAISE EXCEPTION 'Say why the listing is rejected, so the owner can fix it' USING ERRCODE = '23514';
      END IF;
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

  NEW.plate_number := upper(regexp_replace(trim(NEW.plate_number), '\s+', ' ', 'g'));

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
  ELSE
    NEW.owner_id := OLD.owner_id;
    NEW.admin_notes := OLD.admin_notes;
    NEW.reviewed_by := OLD.reviewed_by;
    NEW.reviewed_at := OLD.reviewed_at;
    NEW.submitted_at := OLD.submitted_at;

    -- A listed scooter with a new plate or new papers is a different scooter
    -- until an admin checks it.
    IF v_papers_changed AND OLD.status IN ('approved', 'inactive', 'unavailable') THEN
      NEW.status := 'pending_approval';
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
         -- submit (or withdraw) a listing for review
         (OLD.status IN ('draft', 'rejected', 'pending_approval') AND NEW.status IN ('draft', 'pending_approval'))
         -- pause / resume a listing that an admin already approved
      OR (OLD.status IN ('approved', 'inactive', 'unavailable') AND NEW.status IN ('approved', 'inactive', 'unavailable'))
         -- sent back for review because the plate or papers changed
      OR (v_papers_changed AND NEW.status = 'pending_approval')
    ) THEN
      RAISE EXCEPTION 'Changing a listing from % to % needs an admin', OLD.status, NEW.status
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF (TG_OP = 'INSERT' OR plate_key(NEW.plate_number) IS DISTINCT FROM plate_key(OLD.plate_number))
     AND plate_is_listed(NEW.plate_number, NEW.id) THEN
    RAISE EXCEPTION 'A vehicle with plate % is already listed on SiqRide. If it''s yours, contact us', NEW.plate_number
      USING ERRCODE = '23505';
  END IF;

  -- Sending a listing for review: its papers must be the owner's own uploads.
  IF NEW.status = 'pending_approval'
     AND (TG_OP = 'INSERT' OR OLD.status <> 'pending_approval' OR v_papers_changed) THEN
    IF NOT (is_own_upload('vehicle-docs', NEW.cr_url) AND is_own_upload('vehicle-docs', NEW.or_url)) THEN
      RAISE EXCEPTION 'Add photos of the vehicle''s CR and latest OR' USING ERRCODE = '23514';
    END IF;
    IF NEW.deed_url IS NOT NULL AND NOT is_own_upload('vehicle-docs', NEW.deed_url) THEN
      RAISE EXCEPTION 'Upload the deed of sale again' USING ERRCODE = '23514';
    END IF;
    NEW.submitted_at := now();
  END IF;

  RETURN NEW;
END $$;

-- One alert per admin while listings wait, not one per scooter in a fleet.
CREATE OR REPLACE FUNCTION public.notify_admins_of_listing()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status <> 'pending_approval' OR (TG_OP = 'UPDATE' AND OLD.status = 'pending_approval') THEN
    RETURN NULL;
  END IF;
  INSERT INTO notifications (user_id, title, body, link)
  SELECT p.id, 'Listings to review', 'New or changed vehicle listings are waiting for your check.', '/admin/vehicle-approvals'
    FROM profiles p
   WHERE p.role = 'admin'
     AND NOT EXISTS (
       SELECT 1 FROM notifications n
        WHERE n.user_id = p.id AND n.link = '/admin/vehicle-approvals' AND NOT n.read);
  RETURN NULL;
END $$;

CREATE TRIGGER trg_notify_admins_of_listing
  AFTER INSERT OR UPDATE OF status ON vehicles
  FOR EACH ROW EXECUTE FUNCTION notify_admins_of_listing();
