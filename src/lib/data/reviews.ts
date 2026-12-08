"use server";

import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";

/** Whether this booking already has its (one) review. */
export async function hasReview(bookingId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const supabase = await createClient();
  const { count } = await supabase
    .from("reviews")
    .select("id", { count: "exact", head: true })
    .eq("booking_id", bookingId);
  return (count ?? 0) > 0;
}

export async function submitReview(formData: FormData) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const bookingId = formData.get("booking_id") as string;
  const vehicleRating = Number(formData.get("vehicle_rating"));
  const ownerRating = Number(formData.get("owner_rating"));
  const comment = (formData.get("comment") as string) || null;

  if (!bookingId || !vehicleRating || !ownerRating) {
    return { error: "Please rate both the vehicle and owner." };
  }

  // Verify this booking is completed and belongs to the user
  const { data: booking } = await supabase
    .from("bookings")
    .select("id, vehicle_id, owner_id, renter_id, status")
    .eq("id", bookingId)
    .single();

  if (!booking) return { error: "Booking not found." };
  if (booking.renter_id !== user.id) return { error: "Not your booking." };
  if (booking.status !== "completed") {
    return { error: "You can only review completed bookings." };
  }

  // Check if already reviewed
  const { data: existing } = await supabase
    .from("reviews")
    .select("id")
    .eq("booking_id", bookingId)
    .single();

  if (existing) return { error: "You already reviewed this booking." };

  const { error } = await supabase.from("reviews").insert({
    booking_id: bookingId,
    vehicle_id: booking.vehicle_id,
    reviewer_id: user.id,
    owner_id: booking.owner_id,
    vehicle_rating: vehicleRating,
    owner_rating: ownerRating,
    comment,
  });

  if (error) return { error: error.message };
  return {};
}
