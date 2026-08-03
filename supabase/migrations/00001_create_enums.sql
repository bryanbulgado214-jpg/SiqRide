-- SiqRide: Enum types matching §5 status vocabulary

CREATE TYPE user_role AS ENUM ('renter', 'owner', 'driver', 'admin');

CREATE TYPE verification_status AS ENUM (
  'unsubmitted', 'pending', 'approved', 'verified', 'rejected'
);

CREATE TYPE owner_application_status AS ENUM (
  'pending', 'pending_approval', 'approved', 'rejected'
);

CREATE TYPE vehicle_type AS ENUM ('scooter', 'motorcycle', 'car');

CREATE TYPE vehicle_status AS ENUM (
  'draft', 'pending_approval', 'approved', 'rejected', 'inactive', 'unavailable'
);

CREATE TYPE booking_status AS ENUM (
  'pending_owner_response',
  'accepted_awaiting_payment',
  'paid_confirmed',
  'completed',
  'declined',
  'expired',
  'cancelled'
);

CREATE TYPE tuktuk_status AS ENUM (
  'pending_driver_response',
  'accepted_awaiting_payment',
  'paid_confirmed',
  'completed',
  'declined',
  'expired',
  'cancelled'
);

CREATE TYPE payment_status AS ENUM ('pending', 'paid', 'failed', 'refunded');

CREATE TYPE payment_method AS ENUM ('mock', 'xendit', 'paymongo');

CREATE TYPE owner_role_type AS ENUM ('owner', 'driver', 'both');

CREATE TYPE audit_action AS ENUM (
  'approve_renter', 'reject_renter',
  'approve_owner', 'reject_owner',
  'approve_vehicle', 'reject_vehicle',
  'other'
);
