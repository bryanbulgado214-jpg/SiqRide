-- SiqRide: renters can pin the pickup or delivery point on a map
--
-- Tourists often don't know the name of the place they're staying, so the
-- booking form lets them drop a pin (or use their phone's location). The
-- point is stored with the booking; the text field stays for landmarks and
-- directions. Only the renter, the owner and admins can see bookings (RLS).

ALTER TABLE bookings
  ADD COLUMN pickup_lat double precision,
  ADD COLUMN pickup_lng double precision,
  -- Both or neither, and on or around Siquijor (not mainland Negros or Bohol)
  ADD CONSTRAINT chk_pickup_point CHECK (
    (pickup_lat IS NULL) = (pickup_lng IS NULL)
    AND (pickup_lat IS NULL OR (pickup_lat BETWEEN 8.95 AND 9.40 AND pickup_lng BETWEEN 123.38 AND 123.85))
  );

COMMENT ON COLUMN bookings.pickup_lat IS 'Pinned pickup/delivery point (WGS84), set when booking; pickup_location holds landmarks and directions';

-- Like the other booking details, the pin is fixed once the request is sent.
CREATE OR REPLACE FUNCTION public.guard_booking_pickup_point()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF is_api_user() AND NOT is_admin()
     AND (NEW.pickup_lat, NEW.pickup_lng) IS DISTINCT FROM (OLD.pickup_lat, OLD.pickup_lng) THEN
    RAISE EXCEPTION 'The pickup point can''t be changed after booking. Agree on changes in Messages' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_guard_booking_pickup_point BEFORE UPDATE ON bookings
  FOR EACH ROW EXECUTE FUNCTION guard_booking_pickup_point();
