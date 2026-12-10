import { z } from "zod";

// ============================================================
// Enums (matching Postgres enums exactly)
// ============================================================

export const UserRoleEnum = z.enum(["renter", "owner", "driver", "admin"]);
export const VerificationStatusEnum = z.enum(["unsubmitted", "pending", "approved", "verified", "rejected"]);
export const OwnerApplicationStatusEnum = z.enum(["pending", "pending_approval", "approved", "rejected"]);
export const VehicleTypeEnum = z.enum(["scooter", "motorcycle", "car"]);
export const VehicleStatusEnum = z.enum(["draft", "pending_approval", "approved", "rejected", "inactive", "unavailable"]);
export const BookingStatusEnum = z.enum([
  "pending_owner_response", "accepted_awaiting_payment", "payment_submitted", "paid_confirmed",
  "completed", "declined", "expired", "cancelled",
]);
export const TuktukStatusEnum = z.enum([
  "pending_driver_response", "accepted_awaiting_payment", "paid_confirmed",
  "completed", "declined", "expired", "cancelled",
]);
export const PaymentStatusEnum = z.enum(["pending", "paid", "failed", "refunded"]);
export const PaymentMethodEnum = z.enum(["mock", "xendit", "paymongo", "gcash", "maya"]);
export const OwnerRoleTypeEnum = z.enum(["owner", "driver", "both"]);
export const AuditActionEnum = z.enum([
  "approve_renter", "reject_renter",
  "approve_owner", "reject_owner",
  "approve_vehicle", "reject_vehicle",
  "other",
]);

// ============================================================
// Table schemas
// ============================================================

export const ProfileSchema = z.object({
  id: z.string().uuid(),
  role: UserRoleEnum,
  full_name: z.string().min(1),
  email: z.string().email(),
  phone: z.string().nullable(),
  avatar_url: z.string().url().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export const RenterVerificationSchema = z.object({
  id: z.string().uuid(),
  renter_id: z.string().uuid(),
  license_url: z.string().nullable(),
  selfie_url: z.string().nullable(),
  status: VerificationStatusEnum,
  admin_notes: z.string().nullable(),
  reviewed_by: z.string().uuid().nullable(),
  reviewed_at: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export const OwnerDriverApplicationSchema = z.object({
  id: z.string().uuid(),
  applicant_id: z.string().uuid(),
  owner_role: OwnerRoleTypeEnum,
  id_url: z.string().nullable(),
  selfie_url: z.string().nullable(),
  status: OwnerApplicationStatusEnum,
  admin_notes: z.string().nullable(),
  reviewed_by: z.string().uuid().nullable(),
  reviewed_at: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export const VehicleSchema = z.object({
  id: z.string().uuid(),
  owner_id: z.string().uuid(),
  type: VehicleTypeEnum,
  make: z.string().min(1),
  model: z.string().min(1),
  year: z.number().int().min(1990).max(2030),
  plate_number: z.string().min(1),
  daily_rate: z.number().positive(),
  location: z.string().min(1),
  description: z.string().nullable(),
  status: VehicleStatusEnum,
  admin_notes: z.string().nullable(),
  reviewed_by: z.string().uuid().nullable(),
  reviewed_at: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export const VehiclePhotoSchema = z.object({
  id: z.string().uuid(),
  vehicle_id: z.string().uuid(),
  photo_url: z.string(),
  sort_order: z.number().int(),
  created_at: z.string().datetime(),
});

export const BookingSchema = z.object({
  id: z.string().uuid(),
  renter_id: z.string().uuid(),
  vehicle_id: z.string().uuid(),
  owner_id: z.string().uuid(),
  pickup_date: z.string(),
  return_date: z.string(),
  pickup_location: z.string().nullable(),
  duration_days: z.number().int().positive(),
  daily_rate: z.number().positive(),
  total_amount: z.number().positive(),
  status: BookingStatusEnum,
  decline_reason: z.string().nullable(),
  request_expires_at: z.string().datetime(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export const TuktukRideRequestSchema = z.object({
  id: z.string().uuid(),
  renter_id: z.string().uuid(),
  driver_id: z.string().uuid().nullable(),
  pickup_location: z.string().min(1),
  dropoff_location: z.string().min(1),
  ride_date: z.string(),
  ride_time: z.string(),
  passengers: z.number().int().positive(),
  total_amount: z.number().positive().nullable(),
  status: TuktukStatusEnum,
  decline_reason: z.string().nullable(),
  request_expires_at: z.string().datetime(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export const PaymentSchema = z.object({
  id: z.string().uuid(),
  booking_id: z.string().uuid().nullable(),
  tuktuk_request_id: z.string().uuid().nullable(),
  payer_id: z.string().uuid(),
  amount: z.number().positive(),
  method: PaymentMethodEnum,
  status: PaymentStatusEnum,
  provider_ref: z.string().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export const ConversationSchema = z.object({
  id: z.string().uuid(),
  booking_id: z.string().uuid().nullable(),
  tuktuk_request_id: z.string().uuid().nullable(),
  renter_id: z.string().uuid(),
  owner_driver_id: z.string().uuid(),
  created_at: z.string().datetime(),
});

export const MessageSchema = z.object({
  id: z.string().uuid(),
  conversation_id: z.string().uuid(),
  sender_id: z.string().uuid(),
  body: z.string().min(1),
  read_at: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
});

export const ReviewSchema = z.object({
  id: z.string().uuid(),
  booking_id: z.string().uuid(),
  reviewer_id: z.string().uuid(),
  vehicle_id: z.string().uuid(),
  owner_id: z.string().uuid(),
  vehicle_rating: z.number().int().min(1).max(5),
  owner_rating: z.number().int().min(1).max(5),
  comment: z.string().nullable(),
  created_at: z.string().datetime(),
});

export const AdminAuditLogSchema = z.object({
  id: z.string().uuid(),
  admin_id: z.string().uuid(),
  action: AuditActionEnum,
  target_type: z.string(),
  target_id: z.string().uuid(),
  details: z.record(z.string(), z.unknown()).nullable(),
  created_at: z.string().datetime(),
});

export const NotificationSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  title: z.string(),
  body: z.string(),
  read: z.boolean(),
  link: z.string().nullable(),
  created_at: z.string().datetime(),
});

// ============================================================
// Form input schemas (for client-side validation)
// ============================================================

export const LoginFormSchema = z.object({
  email: z.string().email("Please enter a valid email"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export const RenterRegistrationSchema = z.object({
  full_name: z.string().min(2, "Name is required"),
  email: z.string().email("Please enter a valid email"),
  phone: z.string().min(10, "Please enter a valid phone number"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  agreed_to_terms: z.literal(true, { error: "You must agree to the terms" }),
});

export const OwnerRegistrationSchema = z.object({
  full_name: z.string().min(2, "Name is required"),
  email: z.string().email("Please enter a valid email"),
  phone: z.string().min(10, "Please enter a valid phone number"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  owner_role: OwnerRoleTypeEnum,
  agreed_to_terms: z.literal(true, { error: "You must agree to the terms" }),
});

export const VehicleFormSchema = z.object({
  type: VehicleTypeEnum,
  make: z.string().min(1, "Make is required"),
  model: z.string().min(1, "Model is required"),
  year: z.number().int().min(1990).max(2030),
  plate_number: z.string().min(1, "Plate number is required"),
  daily_rate: z.number().positive("Daily rate must be positive"),
  location: z.string().min(1, "Location is required"),
  description: z.string().optional(),
});

export const BookingRequestSchema = z.object({
  vehicle_id: z.string().uuid(),
  pickup_date: z.string().min(1, "Pick-up date is required"),
  return_date: z.string().min(1, "Return date is required"),
  pickup_location: z.string().optional(),
});

export const TuktukRequestFormSchema = z.object({
  pickup_location: z.string().min(1, "Pick-up location is required"),
  dropoff_location: z.string().min(1, "Drop-off location is required"),
  ride_date: z.string().min(1, "Date is required"),
  ride_time: z.string().min(1, "Time is required"),
  passengers: z.number().int().min(1).max(6),
});

export const ReviewFormSchema = z.object({
  vehicle_rating: z.number().int().min(1, "Vehicle rating is required").max(5),
  owner_rating: z.number().int().min(1, "Owner rating is required").max(5),
  comment: z.string().optional(),
});

export const DeclineReasonSchema = z.object({
  reason: z.string().optional(),
});

// ============================================================
// Derived TypeScript types
// ============================================================

export type Profile = z.infer<typeof ProfileSchema>;
export type RenterVerification = z.infer<typeof RenterVerificationSchema>;
export type OwnerDriverApplication = z.infer<typeof OwnerDriverApplicationSchema>;
export type Vehicle = z.infer<typeof VehicleSchema>;
export type VehiclePhoto = z.infer<typeof VehiclePhotoSchema>;
export type Booking = z.infer<typeof BookingSchema>;
export type TuktukRideRequest = z.infer<typeof TuktukRideRequestSchema>;
export type Payment = z.infer<typeof PaymentSchema>;
export type Conversation = z.infer<typeof ConversationSchema>;
export type Message = z.infer<typeof MessageSchema>;
export type Review = z.infer<typeof ReviewSchema>;
export type AdminAuditLog = z.infer<typeof AdminAuditLogSchema>;
export type Notification = z.infer<typeof NotificationSchema>;

export type LoginForm = z.infer<typeof LoginFormSchema>;
export type RenterRegistration = z.infer<typeof RenterRegistrationSchema>;
export type OwnerRegistration = z.infer<typeof OwnerRegistrationSchema>;
export type VehicleForm = z.infer<typeof VehicleFormSchema>;
export type BookingRequest = z.infer<typeof BookingRequestSchema>;
export type TuktukRequestForm = z.infer<typeof TuktukRequestFormSchema>;
export type ReviewForm = z.infer<typeof ReviewFormSchema>;
