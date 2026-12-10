export type UserRole = "renter" | "owner" | "driver" | "admin";

export type VerificationStatus =
  | "unsubmitted"
  | "pending"
  | "approved"
  | "verified"
  | "rejected";

export type OwnerApplicationStatus =
  | "pending"
  | "pending_approval"
  | "approved"
  | "rejected";

export type VehicleStatus =
  | "draft"
  | "pending_approval"
  | "approved"
  | "rejected"
  | "inactive"
  | "unavailable";

export type BookingStatus =
  | "pending_owner_response"
  | "accepted_awaiting_payment"
  | "payment_submitted"
  | "paid_confirmed"
  | "completed"
  | "declined"
  | "expired"
  | "cancelled";

export type TuktukStatus =
  | "pending_driver_response"
  | "accepted_awaiting_payment"
  | "paid_confirmed"
  | "completed"
  | "declined"
  | "expired"
  | "cancelled";

export type PaymentStatus = "pending" | "paid" | "failed" | "refunded";

export type BadgeTone =
  | "gray"
  | "amber"
  | "green"
  | "red"
  | "blue"
  | "purple";

export const STATUS_TONE_MAP: Record<string, BadgeTone> = {
  unsubmitted: "gray",
  pending: "amber",
  pending_approval: "amber",
  approved: "green",
  verified: "green",
  available: "green",
  active: "green",
  paid: "green",
  rejected: "red",
  declined: "red",
  failed: "red",
  draft: "gray",
  inactive: "gray",
  expired: "gray",
  cancelled: "gray",
  unavailable: "gray",
  pending_owner_response: "amber",
  pending_driver_response: "amber",
  accepted_awaiting_payment: "blue",
  payment_submitted: "amber",
  paid_confirmed: "green",
  completed: "purple",
  refunded: "blue",
};

export const STATUS_LABEL_MAP: Record<string, string> = {
  unsubmitted: "Not submitted",
  pending: "Pending review",
  pending_approval: "Pending approval",
  approved: "Approved",
  verified: "Verified",
  available: "Available",
  active: "Active",
  paid: "Paid",
  rejected: "Rejected",
  declined: "Declined",
  failed: "Failed",
  draft: "Draft",
  inactive: "Inactive",
  expired: "Expired",
  cancelled: "Cancelled",
  unavailable: "Unavailable",
  pending_owner_response: "Awaiting owner",
  pending_driver_response: "Awaiting driver",
  accepted_awaiting_payment: "Confirmed · pay at pickup",
  payment_submitted: "Payment sent · awaiting owner",
  paid_confirmed: "Rental under way",
  completed: "Completed",
  refunded: "Refunded",
};
