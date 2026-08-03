-- SiqRide: Row-Level Security policies
-- Convention: auth.uid() = current user, role checked via profiles table

-- Helper: get current user's role
CREATE OR REPLACE FUNCTION public.get_user_role()
RETURNS user_role AS $$
  SELECT role FROM profiles WHERE id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- ============================================================
-- PROFILES
-- ============================================================
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own profile"
  ON profiles FOR SELECT
  USING (id = auth.uid());

CREATE POLICY "Users can update own profile"
  ON profiles FOR UPDATE
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

CREATE POLICY "Admins can view all profiles"
  ON profiles FOR SELECT
  USING (get_user_role() = 'admin');

CREATE POLICY "Service role inserts profile on signup"
  ON profiles FOR INSERT
  WITH CHECK (id = auth.uid());

-- Owners/drivers can see renter profiles for their bookings
CREATE POLICY "Owners can view renter profiles for their bookings"
  ON profiles FOR SELECT
  USING (
    id IN (
      SELECT renter_id FROM bookings WHERE owner_id = auth.uid()
      UNION
      SELECT renter_id FROM tuktuk_ride_requests WHERE driver_id = auth.uid()
    )
  );

-- Renters can see owner profiles for vehicles they're viewing
CREATE POLICY "Renters can view owner profiles"
  ON profiles FOR SELECT
  USING (
    id IN (SELECT owner_id FROM vehicles WHERE status = 'approved')
  );

-- ============================================================
-- RENTER_VERIFICATIONS
-- ============================================================
ALTER TABLE renter_verifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Renters can view own verification"
  ON renter_verifications FOR SELECT
  USING (renter_id = auth.uid());

CREATE POLICY "Renters can insert own verification"
  ON renter_verifications FOR INSERT
  WITH CHECK (renter_id = auth.uid());

CREATE POLICY "Renters can update own pending verification"
  ON renter_verifications FOR UPDATE
  USING (renter_id = auth.uid() AND status IN ('unsubmitted', 'rejected'))
  WITH CHECK (renter_id = auth.uid());

CREATE POLICY "Admins can view all verifications"
  ON renter_verifications FOR SELECT
  USING (get_user_role() = 'admin');

CREATE POLICY "Admins can update verifications"
  ON renter_verifications FOR UPDATE
  USING (get_user_role() = 'admin');

-- ============================================================
-- OWNER_DRIVER_APPLICATIONS
-- ============================================================
ALTER TABLE owner_driver_applications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Applicants can view own application"
  ON owner_driver_applications FOR SELECT
  USING (applicant_id = auth.uid());

CREATE POLICY "Applicants can insert own application"
  ON owner_driver_applications FOR INSERT
  WITH CHECK (applicant_id = auth.uid());

CREATE POLICY "Applicants can update own rejected application"
  ON owner_driver_applications FOR UPDATE
  USING (applicant_id = auth.uid() AND status = 'rejected')
  WITH CHECK (applicant_id = auth.uid());

CREATE POLICY "Admins can view all applications"
  ON owner_driver_applications FOR SELECT
  USING (get_user_role() = 'admin');

CREATE POLICY "Admins can update applications"
  ON owner_driver_applications FOR UPDATE
  USING (get_user_role() = 'admin');

-- ============================================================
-- VEHICLES
-- ============================================================
ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;

-- Anyone can see approved vehicles (for search/browse)
CREATE POLICY "Anyone can view approved vehicles"
  ON vehicles FOR SELECT
  USING (status = 'approved');

CREATE POLICY "Owners can view own vehicles"
  ON vehicles FOR SELECT
  USING (owner_id = auth.uid());

CREATE POLICY "Owners can insert own vehicles"
  ON vehicles FOR INSERT
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "Owners can update own vehicles"
  ON vehicles FOR UPDATE
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "Admins can view all vehicles"
  ON vehicles FOR SELECT
  USING (get_user_role() = 'admin');

CREATE POLICY "Admins can update vehicles"
  ON vehicles FOR UPDATE
  USING (get_user_role() = 'admin');

-- ============================================================
-- VEHICLE_PHOTOS
-- ============================================================
ALTER TABLE vehicle_photos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view photos of approved vehicles"
  ON vehicle_photos FOR SELECT
  USING (
    vehicle_id IN (SELECT id FROM vehicles WHERE status = 'approved')
  );

CREATE POLICY "Owners can manage own vehicle photos"
  ON vehicle_photos FOR ALL
  USING (
    vehicle_id IN (SELECT id FROM vehicles WHERE owner_id = auth.uid())
  );

CREATE POLICY "Admins can view all photos"
  ON vehicle_photos FOR SELECT
  USING (get_user_role() = 'admin');

-- ============================================================
-- BOOKINGS
-- ============================================================
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Renters can view own bookings"
  ON bookings FOR SELECT
  USING (renter_id = auth.uid());

CREATE POLICY "Owners can view bookings for their vehicles"
  ON bookings FOR SELECT
  USING (owner_id = auth.uid());

CREATE POLICY "Renters can create bookings"
  ON bookings FOR INSERT
  WITH CHECK (renter_id = auth.uid());

CREATE POLICY "Renters can cancel own pending bookings"
  ON bookings FOR UPDATE
  USING (
    renter_id = auth.uid()
    AND status IN ('pending_owner_response', 'accepted_awaiting_payment')
  );

CREATE POLICY "Owners can respond to bookings"
  ON bookings FOR UPDATE
  USING (
    owner_id = auth.uid()
    AND status = 'pending_owner_response'
  );

CREATE POLICY "Owners can mark paid bookings completed"
  ON bookings FOR UPDATE
  USING (
    owner_id = auth.uid()
    AND status = 'paid_confirmed'
  );

CREATE POLICY "Admins can view all bookings"
  ON bookings FOR SELECT
  USING (get_user_role() = 'admin');

-- ============================================================
-- TUKTUK_RIDE_REQUESTS
-- ============================================================
ALTER TABLE tuktuk_ride_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Renters can view own tuktuk requests"
  ON tuktuk_ride_requests FOR SELECT
  USING (renter_id = auth.uid());

CREATE POLICY "Drivers can view pending tuktuk requests"
  ON tuktuk_ride_requests FOR SELECT
  USING (
    get_user_role() IN ('driver', 'owner')
    AND (driver_id IS NULL OR driver_id = auth.uid())
  );

CREATE POLICY "Renters can create tuktuk requests"
  ON tuktuk_ride_requests FOR INSERT
  WITH CHECK (renter_id = auth.uid());

CREATE POLICY "Drivers can accept/decline tuktuk requests"
  ON tuktuk_ride_requests FOR UPDATE
  USING (
    (driver_id = auth.uid() OR driver_id IS NULL)
    AND status = 'pending_driver_response'
  );

CREATE POLICY "Renters can cancel own pending tuktuk requests"
  ON tuktuk_ride_requests FOR UPDATE
  USING (
    renter_id = auth.uid()
    AND status IN ('pending_driver_response', 'accepted_awaiting_payment')
  );

CREATE POLICY "Admins can view all tuktuk requests"
  ON tuktuk_ride_requests FOR SELECT
  USING (get_user_role() = 'admin');

-- ============================================================
-- PAYMENTS
-- ============================================================
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Payers can view own payments"
  ON payments FOR SELECT
  USING (payer_id = auth.uid());

CREATE POLICY "Owners can view payments for their bookings"
  ON payments FOR SELECT
  USING (
    booking_id IN (SELECT id FROM bookings WHERE owner_id = auth.uid())
    OR tuktuk_request_id IN (SELECT id FROM tuktuk_ride_requests WHERE driver_id = auth.uid())
  );

CREATE POLICY "Payers can create payments"
  ON payments FOR INSERT
  WITH CHECK (payer_id = auth.uid());

CREATE POLICY "Admins can view all payments"
  ON payments FOR SELECT
  USING (get_user_role() = 'admin');

-- ============================================================
-- CONVERSATIONS (messaging unlocked only after payment)
-- ============================================================
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Participants can view own conversations"
  ON conversations FOR SELECT
  USING (renter_id = auth.uid() OR owner_driver_id = auth.uid());

-- Conversations are system-created on payment confirmation, not user-created
CREATE POLICY "System creates conversations (service role only)"
  ON conversations FOR INSERT
  WITH CHECK (false);

CREATE POLICY "Admins can view all conversations"
  ON conversations FOR SELECT
  USING (get_user_role() = 'admin');

-- ============================================================
-- MESSAGES (server-side guard: only if conversation exists = payment confirmed)
-- ============================================================
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Participants can view messages in their conversations"
  ON messages FOR SELECT
  USING (
    conversation_id IN (
      SELECT id FROM conversations
      WHERE renter_id = auth.uid() OR owner_driver_id = auth.uid()
    )
  );

CREATE POLICY "Participants can send messages in their conversations"
  ON messages FOR INSERT
  WITH CHECK (
    sender_id = auth.uid()
    AND conversation_id IN (
      SELECT id FROM conversations
      WHERE renter_id = auth.uid() OR owner_driver_id = auth.uid()
    )
  );

CREATE POLICY "Recipients can mark messages read"
  ON messages FOR UPDATE
  USING (
    sender_id != auth.uid()
    AND conversation_id IN (
      SELECT id FROM conversations
      WHERE renter_id = auth.uid() OR owner_driver_id = auth.uid()
    )
  );

CREATE POLICY "Admins can view all messages"
  ON messages FOR SELECT
  USING (get_user_role() = 'admin');

-- ============================================================
-- REVIEWS
-- ============================================================
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;

-- Anyone can read reviews (for vehicle detail pages)
CREATE POLICY "Anyone can view reviews"
  ON reviews FOR SELECT
  USING (true);

CREATE POLICY "Renters can create reviews for completed bookings"
  ON reviews FOR INSERT
  WITH CHECK (
    reviewer_id = auth.uid()
    AND booking_id IN (
      SELECT id FROM bookings
      WHERE renter_id = auth.uid() AND status = 'completed'
    )
  );

-- ============================================================
-- ADMIN_AUDIT_LOGS
-- ============================================================
ALTER TABLE admin_audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view audit logs"
  ON admin_audit_logs FOR SELECT
  USING (get_user_role() = 'admin');

CREATE POLICY "Admins can insert audit logs"
  ON admin_audit_logs FOR INSERT
  WITH CHECK (get_user_role() = 'admin' AND admin_id = auth.uid());

-- ============================================================
-- NOTIFICATIONS
-- ============================================================
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own notifications"
  ON notifications FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY "Users can mark own notifications read"
  ON notifications FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Admins can view all notifications"
  ON notifications FOR SELECT
  USING (get_user_role() = 'admin');
