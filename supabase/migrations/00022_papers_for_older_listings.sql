-- SiqRide: papers for listings approved before the CR/OR check
--
-- Since 00017 every listing needs photos of its CR and latest OR, but listings
-- approved before then have none. enforce_listing_papers() (hourly, pg_cron):
--   1. gives each listing without papers a deadline (14 days) and tells the owner
--   2. reminds the owner 3 days before
--   3. at the deadline, takes the listing out of search: it becomes "rejected"
--      with a reason, so the owner uses the usual "Fix" flow (add the papers,
--      send it for review) and an admin approves it again
-- Adding the papers clears the deadline. Uploading papers to a live listing
-- already sends it back for review (00017). Confirmed bookings are not touched.

ALTER TABLE vehicles
  ADD COLUMN papers_due_at timestamptz,
  ADD COLUMN papers_reminded_at timestamptz;

-- Owners can't move their own deadline; adding both papers clears it.
CREATE OR REPLACE FUNCTION public.guard_vehicle_papers_due()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF is_api_user() AND NOT is_admin() THEN
    IF TG_OP = 'INSERT' THEN
      NEW.papers_due_at := NULL;
      NEW.papers_reminded_at := NULL;
    ELSE
      NEW.papers_due_at := OLD.papers_due_at;
      NEW.papers_reminded_at := OLD.papers_reminded_at;
    END IF;
  END IF;
  IF NEW.cr_url IS NOT NULL AND NEW.or_url IS NOT NULL THEN
    NEW.papers_due_at := NULL;
    NEW.papers_reminded_at := NULL;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_guard_vehicle_papers_due
  BEFORE INSERT OR UPDATE ON vehicles
  FOR EACH ROW EXECUTE FUNCTION guard_vehicle_papers_due();

-- A renter keeps seeing the vehicle of their booking when the listing leaves
-- search (hidden for missing papers, paused or sent back for review).
CREATE POLICY "Renters can view vehicles they booked"
  ON vehicles FOR SELECT
  USING (EXISTS (SELECT 1 FROM bookings b WHERE b.vehicle_id = vehicles.id AND b.renter_id = auth.uid()));

CREATE OR REPLACE FUNCTION public.enforce_listing_papers(p_now timestamptz DEFAULT now(), p_days integer DEFAULT 14)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r record;
  v_due timestamptz := p_now + make_interval(days => p_days);
  v_asked integer := 0;
  v_reminded integer := 0;
  v_paused integer := 0;
  v_hidden text := 'Add photos of the CR and latest OR, then send it for review. It''s hidden from search until an admin checks them.';
BEGIN
  -- 1. A deadline for listings (live, paused by the owner, or waiting for review) without papers
  FOR r IN
    SELECT owner_id, count(*) AS n,
           string_agg(make || ' ' || model || ' (' || plate_number || ')', ', ' ORDER BY plate_number) AS names
      FROM vehicles
     WHERE papers_due_at IS NULL AND (cr_url IS NULL OR or_url IS NULL)
       AND status IN ('approved', 'inactive', 'unavailable', 'pending_approval')
     GROUP BY owner_id
  LOOP
    UPDATE vehicles SET papers_due_at = v_due
     WHERE owner_id = r.owner_id AND papers_due_at IS NULL AND (cr_url IS NULL OR or_url IS NULL)
       AND status IN ('approved', 'inactive', 'unavailable', 'pending_approval');
    INSERT INTO notifications (user_id, title, body, link)
    VALUES (r.owner_id, 'Add the CR and OR for your listings',
            'SiqRide now checks the papers of every vehicle. Add photos of the CR and latest OR for '
              || CASE WHEN r.n = 1 THEN 'your ' ELSE '' END || r.names
              || ' by ' || to_char(v_due AT TIME ZONE 'Asia/Manila', 'FMMon FMDD') || ', or '
              || CASE WHEN r.n = 1 THEN 'it' ELSE 'they' END || ' will be hidden from search until you do.',
            '/owner/vehicles');
    v_asked := v_asked + r.n;
  END LOOP;

  -- 2. Reminder, 3 days before the deadline
  FOR r IN
    SELECT owner_id, count(*) AS n, min(papers_due_at) AS due,
           string_agg(make || ' ' || model || ' (' || plate_number || ')', ', ' ORDER BY plate_number) AS names
      FROM vehicles
     WHERE papers_due_at > p_now AND papers_due_at <= p_now + interval '3 days'
       AND papers_reminded_at IS NULL AND (cr_url IS NULL OR or_url IS NULL)
       AND status IN ('approved', 'inactive', 'unavailable', 'pending_approval')
     GROUP BY owner_id
  LOOP
    UPDATE vehicles SET papers_reminded_at = p_now
     WHERE owner_id = r.owner_id AND papers_due_at > p_now AND papers_due_at <= p_now + interval '3 days'
       AND papers_reminded_at IS NULL AND (cr_url IS NULL OR or_url IS NULL)
       AND status IN ('approved', 'inactive', 'unavailable', 'pending_approval');
    INSERT INTO notifications (user_id, title, body, link)
    VALUES (r.owner_id, 'Papers due soon',
            'Add photos of the CR and latest OR for ' || CASE WHEN r.n = 1 THEN 'your ' ELSE '' END || r.names
              || ' by ' || to_char(r.due AT TIME ZONE 'Asia/Manila', 'FMMon FMDD')
              || ' to keep ' || CASE WHEN r.n = 1 THEN 'it' ELSE 'them' END || ' in search.',
            '/owner/vehicles');
    v_reminded := v_reminded + r.n;
  END LOOP;

  -- 3. Past the deadline: out of search until the papers are checked
  FOR r IN
    SELECT owner_id, count(*) AS n,
           string_agg(make || ' ' || model || ' (' || plate_number || ')', ', ' ORDER BY plate_number) AS names
      FROM vehicles
     WHERE papers_due_at <= p_now AND (cr_url IS NULL OR or_url IS NULL)
       AND status IN ('approved', 'inactive', 'unavailable', 'pending_approval')
     GROUP BY owner_id
  LOOP
    UPDATE vehicles SET status = 'rejected', admin_notes = v_hidden
     WHERE owner_id = r.owner_id AND papers_due_at <= p_now AND (cr_url IS NULL OR or_url IS NULL)
       AND status IN ('approved', 'inactive', 'unavailable', 'pending_approval');
    INSERT INTO notifications (user_id, title, body, link)
    VALUES (r.owner_id, 'Listings hidden until papers are added',
            CASE WHEN r.n = 1 THEN 'Your ' ELSE '' END || r.names
              || CASE WHEN r.n = 1 THEN ' is' ELSE ' are' END
              || ' hidden from search because the CR and OR weren''t added in time. Add them from your listings and send '
              || CASE WHEN r.n = 1 THEN 'it' ELSE 'them' END
              || ' for review. Bookings you already confirmed are not affected.',
            '/owner/vehicles');
    v_paused := v_paused + r.n;
  END LOOP;

  RETURN jsonb_build_object('asked', v_asked, 'reminded', v_reminded, 'paused', v_paused);
END $$;

REVOKE EXECUTE ON FUNCTION public.enforce_listing_papers(timestamptz, integer) FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
    PERFORM cron.schedule('siqride-listing-papers', '23 * * * *', 'SELECT public.enforce_listing_papers()');
  ELSE
    RAISE NOTICE 'pg_cron is not available: run SELECT enforce_listing_papers() to ask for missing papers';
  END IF;
END $$;

-- Start the clock for listings that are missing papers now.
SELECT public.enforce_listing_papers();
