-- SiqRide: guest browsing
--
-- Tourists browse listings without an account and only sign up when they tap
-- "Book". Approved vehicles, their photos and reviews were already readable by
-- anyone (00003). This migration closes what that exposed and makes photos load.

-- ============================================================
-- PROFILES: no more contact details for every approved owner
-- ============================================================

-- 00003 let anyone, including guests, read the whole profile (email, phone)
-- of every owner with an approved vehicle.
DROP POLICY IF EXISTS "Renters can view owner profiles" ON profiles;

-- Renters still see the full profile of the owner/driver they booked with.
CREATE POLICY "Renters can view their owners and drivers"
  ON profiles FOR SELECT
  USING (
    id IN (
      SELECT owner_id FROM bookings WHERE renter_id = auth.uid()
      UNION
      SELECT driver_id FROM tuktuk_ride_requests
        WHERE renter_id = auth.uid() AND driver_id IS NOT NULL
    )
  );

-- Public display names for listings and reviews: name and photo only, and only
-- for owners with an approved vehicle and people who have written a review.
-- The view runs with its owner's rights (security_invoker off) so it can read
-- those three columns past the profiles RLS; it never exposes email or phone.
CREATE VIEW public.public_profiles
WITH (security_invoker = false) AS
SELECT p.id, p.full_name, p.avatar_url
FROM profiles p
WHERE EXISTS (SELECT 1 FROM vehicles v WHERE v.owner_id = p.id AND v.status = 'approved')
   OR EXISTS (SELECT 1 FROM reviews r WHERE r.reviewer_id = p.id);

REVOKE ALL ON public.public_profiles FROM PUBLIC;
GRANT SELECT ON public.public_profiles TO anon, authenticated;

-- ============================================================
-- VEHICLE PHOTOS: serve from the public URL
-- ============================================================

-- The app stores getPublicUrl() links, which only work on a public bucket, so
-- no listing photo could load. Scooter photos aren't sensitive; uploads,
-- deletes and listing files through the API still follow the 00004 policies.
UPDATE storage.buckets SET public = true WHERE id = 'vehicle-photos';
