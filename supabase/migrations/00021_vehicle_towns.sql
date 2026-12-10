-- SiqRide: which town each vehicle is in
--
-- Listings only had a free-text location ("Lazi, Siquijor"), so searching by
-- town matched spelling, and "Siquijor" (a town and the province) matched
-- nearly everything. Each vehicle now has one of the six towns; the free text
-- stays for the area or a landmark. Search filters on the town, and the map of
-- results places each vehicle at its town.

ALTER TABLE vehicles
  ADD COLUMN town text CHECK (town IN ('Siquijor', 'Larena', 'Enrique Villanueva', 'Maria', 'Lazi', 'San Juan'));

CREATE INDEX idx_vehicles_town ON vehicles(town) WHERE status = 'approved';

-- Existing listings: a town named in the location (other than the province),
-- else the town on the owner's application, else Siquijor town if the
-- location mentions Siquijor at all. Anything left stays empty until the
-- owner picks one.
UPDATE vehicles v
   SET town = coalesce(
     CASE
       WHEN v.location ~* 'larena' THEN 'Larena'
       WHEN v.location ~* 'villanueva' THEN 'Enrique Villanueva'
       WHEN v.location ~* '\mmaria\M' AND v.location !~* 'santa\s+maria' THEN 'Maria'
       WHEN v.location ~* '\mlazi\M' THEN 'Lazi'
       WHEN v.location ~* 'san\s*juan' THEN 'San Juan'
     END,
     (SELECT a.municipality FROM owner_driver_applications a WHERE a.applicant_id = v.owner_id),
     CASE WHEN v.location ~* 'siquijor' THEN 'Siquijor' END)
 WHERE v.town IS NULL;

-- New listings, and listings sent for review, need a town. Older listings
-- without one keep working until the owner next submits them.
CREATE OR REPLACE FUNCTION public.guard_vehicle_town()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF is_api_user() AND NOT is_admin() AND NEW.town IS NULL
     AND (TG_OP = 'INSERT' OR OLD.town IS NOT NULL OR NEW.status::text = 'pending_approval') THEN
    RAISE EXCEPTION 'Choose the town where renters pick up the vehicle' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_guard_vehicle_town
  BEFORE INSERT OR UPDATE ON vehicles
  FOR EACH ROW EXECUTE FUNCTION guard_vehicle_town();
