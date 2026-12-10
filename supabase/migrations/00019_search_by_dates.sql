-- SiqRide: search by dates
--
-- Search showed every approved vehicle, including ones already booked or
-- blocked for the tourist's dates; they only found out on the booking form.
-- get_unavailable_vehicle_ids() lists the vehicles that can't be booked for
-- a stay, using the same rules as the booking guards:
--   * confirmed bookings (accepted or paid) overlapping [pickup, return): the
--     return day is free for the next renter, as in vehicle_is_booked()
--   * owner blocks (end day included), as in vehicle_is_blocked()
-- Requests still waiting for an owner don't hide a vehicle (they may be
-- declined or expire). Like get_vehicle_unavailable_dates(), it's open to
-- guests and says only that a vehicle is taken, never by whom or why.

CREATE OR REPLACE FUNCTION public.get_unavailable_vehicle_ids(p_pickup date, p_return date)
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT b.vehicle_id
    FROM bookings b
   WHERE p_return > p_pickup
     AND b.status::text IN ('accepted_awaiting_payment', 'payment_submitted', 'paid_confirmed')
     AND daterange(b.pickup_date, b.return_date) && daterange(p_pickup, p_return)
  UNION
  SELECT k.vehicle_id
    FROM vehicle_blocks k
   WHERE p_return > p_pickup
     AND daterange(k.start_date, k.end_date, '[]') && daterange(p_pickup, p_return)
$$;

REVOKE ALL ON FUNCTION public.get_unavailable_vehicle_ids(date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_unavailable_vehicle_ids(date, date) TO anon, authenticated;
