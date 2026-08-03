-- SiqRide: Storage buckets (private access)

INSERT INTO storage.buckets (id, name, public) VALUES
  ('licenses', 'licenses', false),
  ('selfies', 'selfies', false),
  ('ids', 'ids', false),
  ('vehicle-photos', 'vehicle-photos', false);

-- LICENSES: renters upload, admins view
CREATE POLICY "Renters can upload own license"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'licenses'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Renters can view own license"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'licenses'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Admins can view all licenses"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'licenses'
    AND EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  );

-- SELFIES: users upload own, admins view all
CREATE POLICY "Users can upload own selfie"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'selfies'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Users can view own selfie"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'selfies'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Admins can view all selfies"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'selfies'
    AND EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  );

-- IDS: owner/driver applicants upload, admins view
CREATE POLICY "Applicants can upload own ID"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'ids'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Applicants can view own ID"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'ids'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Admins can view all IDs"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'ids'
    AND EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  );

-- VEHICLE PHOTOS: owners upload for their vehicles, public view for approved vehicles
CREATE POLICY "Owners can upload vehicle photos"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'vehicle-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Owners can view own vehicle photos"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'vehicle-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Owners can delete own vehicle photos"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'vehicle-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Anyone can view approved vehicle photos"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'vehicle-photos'
    AND EXISTS (
      SELECT 1 FROM vehicles v
      JOIN vehicle_photos vp ON vp.vehicle_id = v.id
      WHERE v.status = 'approved'
        AND vp.photo_url LIKE '%' || name
    )
  );

CREATE POLICY "Admins can view all vehicle photos"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'vehicle-photos'
    AND EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  );
