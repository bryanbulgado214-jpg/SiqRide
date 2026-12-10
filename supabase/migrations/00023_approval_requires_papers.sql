-- SiqRide: no listing goes live without its papers
--
-- A listing is only shown to renters once an admin approves it, and approval
-- now requires (in the database, admins included): photos of the CR and latest
-- OR, a town, at least one photo of the vehicle, and an approved owner account.
--
-- This replaces the 14-day grace period of 00022: listings that are live (or
-- waiting for review) without papers are hidden at once and set to "rejected"
-- with the reason, so the owner adds the papers with "Fix" and an admin approves
-- the listing again. Confirmed bookings are not touched, and renters keep seeing
-- the vehicle of their booking (policy from 00022).

-- 1. Remove the grace period from 00022
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'siqride-listing-papers') THEN
      PERFORM cron.unschedule('siqride-listing-papers');
    END IF;
  END IF;
END $$;

DROP FUNCTION public.enforce_listing_papers(timestamptz, integer);
DROP TRIGGER trg_guard_vehicle_papers_due ON vehicles;
DROP FUNCTION public.guard_vehicle_papers_due();
ALTER TABLE vehicles DROP COLUMN papers_due_at, DROP COLUMN papers_reminded_at;

-- 2. What an approval needs. Checked when a listing goes live from review
--    (or is created live), whoever does it through the API. Named to fire after
--    trg_guard_vehicles, so owners trying to approve are told it needs an admin.
CREATE OR REPLACE FUNCTION public.guard_vehicle_approval()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF is_api_user() AND NEW.status = 'approved'
     AND (TG_OP = 'INSERT' OR OLD.status NOT IN ('approved', 'inactive', 'unavailable')) THEN
    IF NEW.cr_url IS NULL OR NEW.or_url IS NULL THEN
      RAISE EXCEPTION 'A listing can''t be approved without photos of its CR and latest OR' USING ERRCODE = '23514';
    END IF;
    IF NEW.town IS NULL THEN
      RAISE EXCEPTION 'A listing can''t be approved without its town' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM vehicle_photos WHERE vehicle_id = NEW.id) THEN
      RAISE EXCEPTION 'A listing can''t be approved without a photo of the vehicle' USING ERRCODE = '23514';
    END IF;
    IF NOT is_approved_owner(NEW.owner_id) THEN
      RAISE EXCEPTION 'A listing can''t be approved until its owner''s account is approved' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_vehicles_approval_check
  BEFORE INSERT OR UPDATE ON vehicles
  FOR EACH ROW EXECUTE FUNCTION guard_vehicle_approval();

-- 3. Hide listings that are live, paused or waiting for review without papers.
CREATE OR REPLACE FUNCTION public.hide_listings_without_papers()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r record;
  v_total integer := 0;
BEGIN
  FOR r IN
    SELECT owner_id, count(*) AS n,
           string_agg(make || ' ' || model || ' (' || plate_number || ')', ', ' ORDER BY plate_number) AS names
      FROM vehicles
     WHERE (cr_url IS NULL OR or_url IS NULL)
       AND status IN ('approved', 'inactive', 'unavailable', 'pending_approval')
     GROUP BY owner_id
  LOOP
    UPDATE vehicles
       SET status = 'rejected',
           admin_notes = 'Add photos of the CR and latest OR, then send it for review. It''s hidden from search until an admin approves it.'
     WHERE owner_id = r.owner_id AND (cr_url IS NULL OR or_url IS NULL)
       AND status IN ('approved', 'inactive', 'unavailable', 'pending_approval');
    INSERT INTO notifications (user_id, title, body, link)
    VALUES (r.owner_id, 'Add the CR and OR for your listings',
            CASE WHEN r.n = 1 THEN 'Your ' ELSE '' END || r.names
              || CASE WHEN r.n = 1 THEN ' is' ELSE ' are' END
              || ' hidden from search: SiqRide only shows vehicles approved with photos of their CR and latest OR. Add them from your listings and send '
              || CASE WHEN r.n = 1 THEN 'it' ELSE 'them' END
              || ' for review. Bookings you already confirmed are not affected.',
            '/owner/vehicles');
    v_total := v_total + r.n;
  END LOOP;
  RETURN v_total;
END $$;

REVOKE EXECUTE ON FUNCTION public.hide_listings_without_papers() FROM PUBLIC, anon, authenticated;

SELECT public.hide_listings_without_papers();
