-- SiqRide: Seed data
-- Run AFTER migrations. Uses deterministic UUIDs for cross-references.
-- In production, auth.users would be created via Supabase Auth; here we insert
-- profiles directly assuming matching auth.users exist.

-- ============================================================
-- Users (profiles)
-- ============================================================

-- Admin
INSERT INTO profiles (id, role, full_name, email, phone) VALUES
  ('00000000-0000-0000-0000-000000000001', 'admin', 'Admin SiqRide', 'admin@siqride.com', '+639170000001');

-- Verified renter
INSERT INTO profiles (id, role, full_name, email, phone) VALUES
  ('00000000-0000-0000-0000-000000000010', 'renter', 'Maria Santos', 'maria@example.com', '+639171000010');

-- Pending renter (unverified)
INSERT INTO profiles (id, role, full_name, email, phone) VALUES
  ('00000000-0000-0000-0000-000000000011', 'renter', 'Ana Reyes', 'ana@example.com', '+639171000011');

-- Approved owner
INSERT INTO profiles (id, role, full_name, email, phone) VALUES
  ('00000000-0000-0000-0000-000000000020', 'owner', 'Juan Dela Cruz', 'juan@example.com', '+639172000020');

-- Approved driver (tuktuk)
INSERT INTO profiles (id, role, full_name, email, phone) VALUES
  ('00000000-0000-0000-0000-000000000021', 'driver', 'Pedro Garcia', 'pedro@example.com', '+639172000021');

-- ============================================================
-- Renter verifications
-- ============================================================

-- Maria: verified
INSERT INTO renter_verifications (id, renter_id, license_url, selfie_url, status, reviewed_by, reviewed_at) VALUES
  ('00000000-0000-0000-0001-000000000010', '00000000-0000-0000-0000-000000000010',
   'licenses/00000000-0000-0000-0000-000000000010/license.jpg',
   'selfies/00000000-0000-0000-0000-000000000010/selfie.jpg',
   'verified',
   '00000000-0000-0000-0000-000000000001',
   now() - interval '2 days');

-- Ana: pending
INSERT INTO renter_verifications (id, renter_id, license_url, selfie_url, status) VALUES
  ('00000000-0000-0000-0001-000000000011', '00000000-0000-0000-0000-000000000011',
   'licenses/00000000-0000-0000-0000-000000000011/license.jpg',
   'selfies/00000000-0000-0000-0000-000000000011/selfie.jpg',
   'pending');

-- ============================================================
-- Owner/driver applications
-- ============================================================

-- Juan: approved owner
INSERT INTO owner_driver_applications (id, applicant_id, owner_role, id_url, selfie_url, status, reviewed_by, reviewed_at) VALUES
  ('00000000-0000-0000-0002-000000000020', '00000000-0000-0000-0000-000000000020',
   'owner',
   'ids/00000000-0000-0000-0000-000000000020/id.jpg',
   'selfies/00000000-0000-0000-0000-000000000020/selfie.jpg',
   'approved',
   '00000000-0000-0000-0000-000000000001',
   now() - interval '5 days');

-- Pedro: approved driver
INSERT INTO owner_driver_applications (id, applicant_id, owner_role, id_url, selfie_url, status, reviewed_by, reviewed_at) VALUES
  ('00000000-0000-0000-0002-000000000021', '00000000-0000-0000-0000-000000000021',
   'driver',
   'ids/00000000-0000-0000-0000-000000000021/id.jpg',
   'selfies/00000000-0000-0000-0000-000000000021/selfie.jpg',
   'approved',
   '00000000-0000-0000-0000-000000000001',
   now() - interval '4 days');

-- ============================================================
-- Vehicles (all owned by Juan)
-- ============================================================

-- Vehicle 1: approved scooter
INSERT INTO vehicles (id, owner_id, type, make, model, year, plate_number, daily_rate, location, description, status,
  reviewed_by, reviewed_at) VALUES
  ('00000000-0000-0000-0003-000000000001', '00000000-0000-0000-0000-000000000020',
   'scooter', 'Honda', 'Click 125i', 2023, 'ABC 1234', 500.00,
   'San Juan, Siquijor',
   'Well-maintained scooter, perfect for island exploration. Automatic transmission, comes with 2 helmets.',
   'approved',
   '00000000-0000-0000-0000-000000000001',
   now() - interval '3 days');

-- Vehicle 2: approved motorcycle
INSERT INTO vehicles (id, owner_id, type, make, model, year, plate_number, daily_rate, location, description, status,
  reviewed_by, reviewed_at) VALUES
  ('00000000-0000-0000-0003-000000000002', '00000000-0000-0000-0000-000000000020',
   'motorcycle', 'Yamaha', 'NMAX 155', 2024, 'DEF 5678', 800.00,
   'Lazi, Siquijor',
   'Premium maxi-scooter with ABS. Great for longer trips around the island.',
   'approved',
   '00000000-0000-0000-0000-000000000001',
   now() - interval '3 days');

-- Vehicle 3: pending approval car
INSERT INTO vehicles (id, owner_id, type, make, model, year, plate_number, daily_rate, location, description, status) VALUES
  ('00000000-0000-0000-0003-000000000003', '00000000-0000-0000-0000-000000000020',
   'car', 'Toyota', 'Wigo', 2022, 'GHI 9012', 2500.00,
   'Siquijor Town',
   'Compact car, automatic, air-conditioned. Perfect for families.',
   'pending_approval');

-- ============================================================
-- Sample booking (Maria renting Juan's scooter)
-- ============================================================

INSERT INTO bookings (id, renter_id, vehicle_id, owner_id, pickup_date, return_date, pickup_location,
  duration_days, daily_rate, total_amount, status, request_expires_at) VALUES
  ('00000000-0000-0000-0004-000000000001', '00000000-0000-0000-0000-000000000010',
   '00000000-0000-0000-0003-000000000001', '00000000-0000-0000-0000-000000000020',
   '2026-08-10', '2026-08-13', 'Coco Grove Resort, San Juan',
   3, 500.00, 1500.00,
   'pending_owner_response',
   now() + interval '1 hour');

-- ============================================================
-- Sample tuktuk request (Maria requesting Pedro)
-- ============================================================

INSERT INTO tuktuk_ride_requests (id, renter_id, driver_id, pickup_location, dropoff_location,
  ride_date, ride_time, passengers, total_amount, status, request_expires_at) VALUES
  ('00000000-0000-0000-0005-000000000001', '00000000-0000-0000-0000-000000000010',
   NULL,
   'Coco Grove Resort', 'Cambugahay Falls',
   '2026-08-11', '09:00', 2, 200.00,
   'pending_driver_response',
   now() + interval '1 hour');

-- ============================================================
-- Sample notifications
-- ============================================================

INSERT INTO notifications (user_id, title, body, link) VALUES
  ('00000000-0000-0000-0000-000000000001', 'New renter verification', 'Ana Reyes submitted documents for verification.', '/admin/renter-verifications'),
  ('00000000-0000-0000-0000-000000000001', 'New vehicle listing', 'Juan Dela Cruz submitted a Toyota Wigo for approval.', '/admin/vehicle-approvals'),
  ('00000000-0000-0000-0000-000000000020', 'New booking request', 'Maria Santos wants to rent your Honda Click 125i (Aug 10–13).', '/owner/booking-requests'),
  ('00000000-0000-0000-0000-000000000010', 'Booking submitted', 'Your booking request for Honda Click 125i has been submitted. The owner has 1 hour to respond.', '/renter/bookings');

-- ============================================================
-- Audit log entries
-- ============================================================

INSERT INTO admin_audit_logs (admin_id, action, target_type, target_id, details) VALUES
  ('00000000-0000-0000-0000-000000000001', 'approve_renter', 'renter_verification', '00000000-0000-0000-0001-000000000010',
   '{"renter_name": "Maria Santos"}'::jsonb),
  ('00000000-0000-0000-0000-000000000001', 'approve_owner', 'owner_driver_application', '00000000-0000-0000-0002-000000000020',
   '{"applicant_name": "Juan Dela Cruz", "role": "owner"}'::jsonb),
  ('00000000-0000-0000-0000-000000000001', 'approve_owner', 'owner_driver_application', '00000000-0000-0000-0002-000000000021',
   '{"applicant_name": "Pedro Garcia", "role": "driver"}'::jsonb),
  ('00000000-0000-0000-0000-000000000001', 'approve_vehicle', 'vehicle', '00000000-0000-0000-0003-000000000001',
   '{"vehicle": "Honda Click 125i", "owner": "Juan Dela Cruz"}'::jsonb),
  ('00000000-0000-0000-0000-000000000001', 'approve_vehicle', 'vehicle', '00000000-0000-0000-0003-000000000002',
   '{"vehicle": "Yamaha NMAX 155", "owner": "Juan Dela Cruz"}'::jsonb);
