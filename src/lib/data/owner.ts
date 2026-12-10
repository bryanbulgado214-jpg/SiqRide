"use server";

import { z } from "zod";
import { TOWNS, isTown } from "@/lib/siquijor";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { notify } from "@/lib/notify";

// ── Dashboard Stats ──────────────────────────────────────────

export interface OwnerStats {
  activeVehicles: number;
  pendingRequests: number;
  activeBookings: number;
  totalEarnings: number;
}

export async function getOwnerDashboardStats(): Promise<OwnerStats> {
  if (!isSupabaseConfigured())
    return { activeVehicles: 0, pendingRequests: 0, activeBookings: 0, totalEarnings: 0 };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return { activeVehicles: 0, pendingRequests: 0, activeBookings: 0, totalEarnings: 0 };

  const [vehicles, pending, active, earnings] = await Promise.all([
    supabase
      .from("vehicles")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", user.id)
      .eq("status", "approved"),
    supabase
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", user.id)
      .eq("status", "pending_owner_response"),
    supabase
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", user.id)
      .eq("status", "paid_confirmed"),
    supabase
      .from("payments")
      .select("amount, booking:bookings!inner(owner_id)")
      .eq("booking.owner_id", user.id)
      .eq("status", "paid"),
  ]);

  const totalEarnings =
    (earnings.data as { amount: number | string }[] | null)?.reduce(
      (sum, p) => sum + Number(p.amount),
      0
    ) ?? 0;

  return {
    activeVehicles: vehicles.count ?? 0,
    pendingRequests: pending.count ?? 0,
    activeBookings: active.count ?? 0,
    totalEarnings,
  };
}

// ── Owner Vehicles ───────────────────────────────────────────

export interface OwnerVehicle {
  id: string;
  owner_id: string;
  type: string;
  make: string;
  model: string;
  year: number;
  plate_number: string;
  daily_rate: number;
  location: string;
  /** One of the six towns (00021); null on listings from before it */
  town: string | null;
  description: string | null;
  status: string;
  created_at: string;
  /** Why an admin rejected it, if they did. */
  admin_notes: string | null;
  /** Paths to the vehicle's papers in the private vehicle-docs bucket (00017). */
  cr_url: string | null;
  or_url: string | null;
  deed_url: string | null;
  /** Set for listings approved before the CR/OR check: add papers by then or it leaves search (00022). */
  papers_due_at: string | null;
  photos: { id: string; photo_url: string; sort_order: number }[];
}

export async function getOwnerVehicles(): Promise<OwnerVehicle[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("vehicles")
    .select(
      `
      *,
      photos:vehicle_photos(id, photo_url, sort_order)
    `
    )
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false });

  if (error || !data) return [];
  return data as unknown as OwnerVehicle[];
}

export async function getOwnerVehicle(id: string): Promise<OwnerVehicle | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from("vehicles")
    .select(
      `
      *,
      photos:vehicle_photos(id, photo_url, sort_order)
    `
    )
    .eq("id", id)
    .eq("owner_id", user.id)
    .single();

  if (error || !data) return null;
  return data as unknown as OwnerVehicle;
}

const vehicleSchema = z.object({
  type: z.enum(["scooter", "motorcycle", "car"]),
  make: z.string().trim().min(1, "Enter the make").max(40),
  model: z.string().trim().min(1, "Enter the model").max(60),
  year: z.coerce.number().int().min(1990, "Check the year").max(new Date().getFullYear() + 1, "Check the year"),
  plateNumber: z.string().trim().min(2, "Enter the plate number").max(20),
  dailyRate: z.coerce.number().positive("Enter the daily rate").max(100000),
  town: z.enum(TOWNS, { message: "Choose the town where renters pick it up" }),
  location: z.string().trim().min(2, "Add the area or a landmark").max(100),
  description: z.string().trim().max(1000).optional(),
});

export interface NewVehicleInput {
  type: string;
  make: string;
  model: string;
  year: number | string;
  plateNumber: string;
  dailyRate: number | string;
  town: string;
  location: string;
  description?: string;
  /** Paths uploaded from the browser (uploadPrivatePhoto) */
  photoPaths: string[];
  crPath: string;
  orPath: string;
  deedPath: string | null;
}

/** Turns database errors about listings into something an owner can act on. */
function listingError(message: string) {
  if (/already listed/.test(message) || /CR and latest OR|deed of sale|awaiting admin approval/.test(message)) {
    return message;
  }
  return "Couldn't save the listing. Please try again.";
}

/**
 * A new listing, sent for review. Every vehicle in a fleet is checked on its
 * own: the database requires photos of its CR and OR (00017).
 */
export async function createVehicle(input: NewVehicleInput): Promise<{ vehicleId?: string; error?: string }> {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const parsed = vehicleSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Please log in again" };

  const own = (path: string | null | undefined) => !!path && path.startsWith(`${user.id}/`);
  if (!input.photoPaths.length || !input.photoPaths.every(own)) return { error: "Add at least one photo of the vehicle" };
  if (!own(input.crPath) || !own(input.orPath)) return { error: "Add photos of the vehicle's CR and latest OR" };
  if (input.deedPath && !own(input.deedPath)) return { error: "Upload the deed of sale again" };

  const { data: vehicle, error } = await supabase
    .from("vehicles")
    .insert({
      owner_id: user.id,
      type: v.type,
      make: v.make,
      model: v.model,
      year: v.year,
      plate_number: v.plateNumber,
      daily_rate: v.dailyRate,
      town: v.town,
      location: v.location,
      description: v.description || null,
      cr_url: input.crPath,
      or_url: input.orPath,
      deed_url: input.deedPath,
      status: "pending_approval",
    })
    .select("id")
    .single();
  if (error || !vehicle) return { error: listingError(error?.message ?? "") };

  const photos = input.photoPaths.map((path, i) => ({
    vehicle_id: vehicle.id,
    photo_url: supabase.storage.from("vehicle-photos").getPublicUrl(path).data.publicUrl,
    sort_order: i,
  }));
  await supabase.from("vehicle_photos").insert(photos);

  return { vehicleId: vehicle.id };
}

export async function updateVehicle(vehicleId: string, formData: FormData) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  // Verify ownership
  const { data: existing } = await supabase
    .from("vehicles")
    .select("id, owner_id")
    .eq("id", vehicleId)
    .single();

  if (!existing || existing.owner_id !== user.id) {
    return { error: "Vehicle not found." };
  }

  const updates: Record<string, unknown> = {};
  const fields = ["type", "make", "model", "location", "description"] as const;
  for (const f of fields) {
    const val = formData.get(f);
    if (val !== null) updates[f] = val;
  }

  const town = formData.get("town");
  if (town !== null) {
    if (!isTown(town)) return { error: "Choose the town where renters pick it up" };
    updates.town = town;
  }

  const year = formData.get("year");
  if (year) updates.year = Number(year);
  const dailyRate = formData.get("daily_rate");
  if (dailyRate) updates.daily_rate = Number(dailyRate);
  const plateNumber = formData.get("plate_number");
  if (plateNumber) updates.plate_number = plateNumber;

  // New papers (uploaded from the browser). Changing the plate or papers of a
  // listed vehicle sends it back for review (00017).
  for (const [field, column] of [
    ["cr_path", "cr_url"],
    ["or_path", "or_url"],
    ["deed_path", "deed_url"],
  ] as const) {
    const path = formData.get(field);
    if (typeof path === "string" && path) {
      if (!path.startsWith(`${user.id}/`)) return { error: "Upload the papers again" };
      updates[column] = path;
    }
  }
  // Fixed after a rejection (or a draft): send it for review
  if (formData.get("resubmit") === "1") updates.status = "pending_approval";

  const { error } = await supabase
    .from("vehicles")
    .update(updates)
    .eq("id", vehicleId);

  if (error) return { error: listingError(error.message) };
  return {};
}

export async function deleteVehicle(vehicleId: string) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { data: vehicle } = await supabase
    .from("vehicles")
    .select("id, owner_id, status")
    .eq("id", vehicleId)
    .single();

  if (!vehicle || vehicle.owner_id !== user.id) {
    return { error: "Vehicle not found." };
  }

  // Only allow deleting pending or rejected vehicles
  if (vehicle.status === "approved") {
    return { error: "Cannot delete an approved vehicle. Contact admin." };
  }

  await supabase.from("vehicle_photos").delete().eq("vehicle_id", vehicleId);
  const { error } = await supabase.from("vehicles").delete().eq("id", vehicleId);

  if (error) return { error: error.message };
  return {};
}

// ── Owner Bookings ───────────────────────────────────────────

export interface OwnerBooking {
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
  /** When the owner checked the renter's license at pickup (00011). */
  license_checked_at: string | null;
  /** SiqRide's commission, fixed when the booking was made (00012). */
  commission_rate: number;
  commission_amount: number;
  /** Pay at pickup and no-shows (00013) */
  no_show_by: "owner" | "renter" | null;
  no_show_note: string | null;
  renter_pickup_confirmed_at: string | null;
  vehicle: { make: string; model: string; type: string } | null;
  renter: { full_name: string; avatar_url: string | null } | null;
}

export async function getOwnerBookingRequests(): Promise<OwnerBooking[]> {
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
      vehicle:vehicles(make, model, type),
      renter:profiles!bookings_renter_id_fkey(full_name, avatar_url)
    `
    )
    .eq("owner_id", user.id)
    .eq("status", "pending_owner_response")
    .order("created_at", { ascending: false });

  if (error || !data) return [];
  return data as unknown as OwnerBooking[];
}

export async function getOwnerBookings(): Promise<OwnerBooking[]> {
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
      vehicle:vehicles(make, model, type),
      renter:profiles!bookings_renter_id_fkey(full_name, avatar_url)
    `
    )
    .eq("owner_id", user.id)
    .neq("status", "pending_owner_response")
    .order("created_at", { ascending: false });

  if (error || !data) return [];
  return data as unknown as OwnerBooking[];
}

export async function getOwnerBookingDetail(
  bookingId: string
): Promise<OwnerBooking | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from("bookings")
    .select(
      `
      *,
      vehicle:vehicles(make, model, type),
      renter:profiles!bookings_renter_id_fkey(full_name, avatar_url)
    `
    )
    .eq("id", bookingId)
    .eq("owner_id", user.id)
    .single();

  if (error || !data) return null;
  return data as unknown as OwnerBooking;
}

export interface PickupLicense {
  fullName: string;
  licenseNumber: string | null;
  licenseExpiry: string | null;
  /** Short-lived link to the front of the license (private bucket). */
  photoUrl: string | null;
}

/**
 * The renter's license, for the owner to compare with the real card and the
 * person at pickup. Only for paid bookings with this owner (the database
 * function and storage policy enforce that).
 */
export async function getPickupLicense(bookingId: string): Promise<PickupLicense | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("get_booking_renter_license", { p_booking_id: bookingId });
  const row = Array.isArray(data) ? data[0] : null;
  if (error || !row) return null;

  let photoUrl: string | null = null;
  if (row.license_url) {
    const { data: signed } = await supabase.storage.from("licenses").createSignedUrl(row.license_url, 60 * 30);
    photoUrl = signed?.signedUrl ?? null;
  }
  return {
    fullName: row.full_name,
    licenseNumber: row.license_number,
    licenseExpiry: row.license_expiry,
    photoUrl,
  };
}

/** Owner taps "License checked" at pickup. Required before completing the rental. */
export async function markLicenseChecked(bookingId: string): Promise<{ error?: string }> {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_license_checked", { p_booking_id: bookingId });
  if (error) return { error: error.message };
  return {};
}

export async function acceptBooking(bookingId: string) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { data: booking } = await supabase
    .from("bookings")
    .select("id, status, owner_id, renter_id, request_expires_at")
    .eq("id", bookingId)
    .single();

  if (!booking) return { error: "Booking not found." };
  if (booking.owner_id !== user.id) return { error: "Not your booking." };
  if (booking.status !== "pending_owner_response") {
    return { error: "This booking can no longer be accepted." };
  }

  // Check if expired
  if (new Date(booking.request_expires_at) < new Date()) {
    await supabase
      .from("bookings")
      .update({ status: "expired" })
      .eq("id", bookingId);
    return { error: "This request has expired." };
  }

  const { error } = await supabase
    .from("bookings")
    .update({ status: "accepted_awaiting_payment" })
    .eq("id", bookingId);

  if (error) return { error: error.message };

  await notify(supabase, {
    user_id: booking.renter_id,
    title: "Booking accepted!",
    body: "Your scooter is confirmed. Pay the owner at pickup (bring your driver's license), and use Messages to arrange the time and place.",
    link: `/renter/bookings/${bookingId}`,
  });

  return {};
}

export async function declineBooking(bookingId: string, reason: string) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { data: booking } = await supabase
    .from("bookings")
    .select("id, status, owner_id, renter_id")
    .eq("id", bookingId)
    .single();

  if (!booking) return { error: "Booking not found." };
  if (booking.owner_id !== user.id) return { error: "Not your booking." };
  if (booking.status !== "pending_owner_response") {
    return { error: "This booking can no longer be declined." };
  }

  const { error } = await supabase
    .from("bookings")
    .update({ status: "declined", decline_reason: reason || null })
    .eq("id", bookingId);

  if (error) return { error: error.message };

  await notify(supabase, {
    user_id: booking.renter_id,
    title: "Booking declined",
    body: reason
      ? `The owner declined your booking: ${reason}`
      : "The owner declined your booking request.",
    link: `/renter/bookings/${bookingId}`,
  });

  return {};
}

// ── Owner Earnings ──────────────────────────────────────────

export interface EarningsData {
  thisMonth: number;
  total: number;
  transactions: {
    id: string;
    amount: number;
    created_at: string;
    booking: { vehicle: { make: string; model: string } | null } | null;
    payer: { full_name: string } | null;
  }[];
}

export async function getOwnerEarnings(): Promise<EarningsData> {
  if (!isSupabaseConfigured())
    return { thisMonth: 0, total: 0, transactions: [] };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { thisMonth: 0, total: 0, transactions: [] };

  const { data, error } = await supabase
    .from("payments")
    .select(
      `
      id, amount, created_at,
      booking:bookings!inner(owner_id, vehicle:vehicles(make, model)),
      payer:profiles!payments_payer_id_fkey(full_name)
    `
    )
    .eq("booking.owner_id", user.id)
    .eq("status", "paid")
    .order("created_at", { ascending: false });

  if (error || !data) return { thisMonth: 0, total: 0, transactions: [] };

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  let total = 0;
  let thisMonth = 0;
  for (const p of data) {
    const amt = Number(p.amount);
    total += amt;
    if (new Date(p.created_at) >= monthStart) thisMonth += amt;
  }

  return { thisMonth, total, transactions: data as unknown as EarningsData["transactions"] };
}

export async function markBookingCompleted(bookingId: string) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { data: booking } = await supabase
    .from("bookings")
    .select("id, status, owner_id, renter_id")
    .eq("id", bookingId)
    .single();

  if (!booking) return { error: "Booking not found." };
  if (booking.owner_id !== user.id) return { error: "Not your booking." };
  if (booking.status !== "paid_confirmed") {
    return { error: "Only paid bookings can be marked completed." };
  }

  const { error } = await supabase
    .from("bookings")
    .update({ status: "completed" })
    .eq("id", bookingId);

  if (error) return { error: error.message };

  await notify(supabase, {
    user_id: booking.renter_id,
    title: "Booking completed",
    body: "Your rental has been marked as completed. Please leave a review!",
    link: `/renter/bookings/${bookingId}/review`,
  });

  return {};
}
