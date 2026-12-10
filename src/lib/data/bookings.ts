"use server";

import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { isOnSiquijor } from "@/lib/siquijor";
import { notify } from "@/lib/notify";

export interface BookingWithDetails {
  id: string;
  renter_id: string;
  vehicle_id: string;
  owner_id: string;
  pickup_date: string;
  return_date: string;
  pickup_location: string | null;
  pickup_lat: number | null;
  pickup_lng: number | null;
  duration_days: number;
  daily_rate: number;
  total_amount: number;
  status: string;
  decline_reason: string | null;
  request_expires_at: string;
  created_at: string;
  /** Pay at pickup and no-shows (00013) */
  license_checked_at: string | null;
  no_show_by: "owner" | "renter" | null;
  no_show_note: string | null;
  renter_pickup_confirmed_at: string | null;
  renter_returned_on: string | null;
  vehicle: {
    make: string;
    model: string;
    type: string;
    location: string;
    plate_number: string;
  } | null;
  owner: { full_name: string; avatar_url: string | null } | null;
  renter: { full_name: string; avatar_url: string | null } | null;
}

export async function getRenterBookings(): Promise<BookingWithDetails[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("bookings")
    .select(
      `
      *,
      vehicle:vehicles(make, model, type, location, plate_number),
      owner:profiles!bookings_owner_id_fkey(full_name, avatar_url),
      renter:profiles!bookings_renter_id_fkey(full_name, avatar_url)
    `
    )
    .eq("renter_id", user.id)
    .order("created_at", { ascending: false });

  if (error || !data) return [];

  return data as unknown as BookingWithDetails[];
}

export async function getBooking(
  id: string
): Promise<BookingWithDetails | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("bookings")
    .select(
      `
      *,
      vehicle:vehicles(make, model, type, location, plate_number),
      owner:profiles!bookings_owner_id_fkey(full_name, avatar_url),
      renter:profiles!bookings_renter_id_fkey(full_name, avatar_url)
    `
    )
    .eq("id", id)
    .single();

  if (error || !data) return null;

  return data as unknown as BookingWithDetails;
}

export async function createBooking(formData: FormData) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  // Check renter is verified
  const { data: verification } = await supabase
    .from("renter_verifications")
    .select("status")
    .eq("renter_id", user.id)
    .single();

  if (!verification || !["approved", "verified"].includes(verification.status)) {
    return { error: "UNVERIFIED" };
  }

  const vehicleId = formData.get("vehicle_id") as string;
  const pickupDate = formData.get("pickup_date") as string;
  const returnDate = formData.get("return_date") as string;
  const pickupLocation = ((formData.get("pickup_location") as string) || "").trim().slice(0, 200) || null;
  // Optional pin from the map (00015); the database also checks it's on Siquijor.
  const rawLat = formData.get("pickup_lat");
  const rawLng = formData.get("pickup_lng");
  let pickupPoint: { pickup_lat: number; pickup_lng: number } | null = null;
  if (rawLat || rawLng) {
    const p = { lat: Number(rawLat), lng: Number(rawLng) };
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng) || !isOnSiquijor(p)) {
      return { error: "The pin must be on Siquijor. Move it or remove it." };
    }
    pickupPoint = { pickup_lat: p.lat, pickup_lng: p.lng };
  }

  if (!vehicleId || !pickupDate || !returnDate) {
    return { error: "All date fields are required." };
  }

  // Fetch vehicle to get rate + owner
  const { data: vehicle, error: vErr } = await supabase
    .from("vehicles")
    .select("id, owner_id, daily_rate, status")
    .eq("id", vehicleId)
    .single();

  if (vErr || !vehicle) return { error: "Vehicle not found." };
  if (vehicle.status !== "approved") return { error: "Vehicle is not available." };

  // Server-computed FINAL total
  const pickup = new Date(pickupDate);
  const ret = new Date(returnDate);
  const diffMs = ret.getTime() - pickup.getTime();
  const durationDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (durationDays <= 0) return { error: "Return date must be after pick-up date." };

  const totalAmount = Number((vehicle.daily_rate * durationDays).toFixed(2));

  // request_expires_at = now + 1 hour
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

  const { data: booking, error: bErr } = await supabase
    .from("bookings")
    .insert({
      renter_id: user.id,
      vehicle_id: vehicleId,
      owner_id: vehicle.owner_id,
      pickup_date: pickupDate,
      return_date: returnDate,
      pickup_location: pickupLocation,
      ...pickupPoint,
      duration_days: durationDays,
      daily_rate: vehicle.daily_rate,
      total_amount: totalAmount,
      status: "pending_owner_response",
      request_expires_at: expiresAt,
    })
    .select("id")
    .single();

  if (bErr) return { error: bErr.message };

  // Create notification for owner
  await notify(supabase, {
    user_id: vehicle.owner_id,
    title: "New booking request",
    body: `A renter wants to book your vehicle (${pickupDate} to ${returnDate}). You have 1 hour to respond.`,
    link: "/owner/booking-requests",
  });

  return { bookingId: booking!.id };
}

export async function cancelBooking(bookingId: string) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { data: booking } = await supabase
    .from("bookings")
    .select("id, status, renter_id, owner_id")
    .eq("id", bookingId)
    .single();

  if (!booking) return { error: "Booking not found." };
  if (booking.renter_id !== user.id) return { error: "Not your booking." };

  if (
    booking.status !== "pending_owner_response" &&
    booking.status !== "accepted_awaiting_payment"
  ) {
    return { error: "This booking can no longer be cancelled." };
  }

  const { error } = await supabase
    .from("bookings")
    .update({ status: "cancelled" })
    .eq("id", bookingId);

  if (error) return { error: error.message };

  // Notify owner
  await notify(supabase, {
    user_id: booking.owner_id,
    title: "Booking cancelled",
    body: "A renter cancelled their booking request.",
    link: "/owner/bookings",
  });

  return {};
}

export async function checkRenterVerified(): Promise<{
  verified: boolean;
  status: string | null;
}> {
  if (!isSupabaseConfigured()) return { verified: false, status: null };
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { verified: false, status: null };

  const { data } = await supabase
    .from("renter_verifications")
    .select("status")
    .eq("renter_id", user.id)
    .single();

  if (!data) return { verified: false, status: "unsubmitted" };

  return {
    verified: data.status === "approved" || data.status === "verified",
    status: data.status,
  };
}

export async function computeBookingTotal(
  vehicleId: string,
  pickupDate: string,
  returnDate: string
): Promise<{
  dailyRate: number;
  durationDays: number;
  totalAmount: number;
} | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();

  const { data: vehicle } = await supabase
    .from("vehicles")
    .select("daily_rate")
    .eq("id", vehicleId)
    .single();

  if (!vehicle) return null;

  const pickup = new Date(pickupDate);
  const ret = new Date(returnDate);
  const diffMs = ret.getTime() - pickup.getTime();
  const durationDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (durationDays <= 0) return null;

  return {
    dailyRate: vehicle.daily_rate,
    durationDays,
    totalAmount: Number((vehicle.daily_rate * durationDays).toFixed(2)),
  };
}
