/** Ride-specific badge labels (scooter bookings use the shared ones). */
export const RIDE_LABELS: Record<string, string> = {
  pending_driver_response: "Waiting for a driver",
  accepted_awaiting_payment: "Confirmed · pay the driver",
  paid_confirmed: "Paid",
  completed: "Done · paid",
  declined: "Declined",
  expired: "No driver answered",
  cancelled: "Cancelled",
};

/** "Dec 14 at 2:30 PM" from a ride's date and time columns. */
export function rideWhen(date: string, time: string): string {
  const [h, m] = time.split(":").map(Number);
  const day = new Date(`${date}T00:00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric" });
  const clock = `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  return `${day} at ${clock}`;
}
