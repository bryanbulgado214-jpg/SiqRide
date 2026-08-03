"use server";

import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";

export interface TuktukRequest {
  id: string;
  renter_id: string;
  driver_id: string | null;
  pickup_location: string;
  dropoff_location: string;
  ride_date: string;
  ride_time: string;
  passengers: number;
  total_amount: number | null;
  status: string;
  decline_reason: string | null;
  request_expires_at: string;
  created_at: string;
  renter: { full_name: string; avatar_url: string | null } | null;
  driver: { full_name: string; avatar_url: string | null } | null;
}

// ── Renter Actions ───────────────────────────────────────────

export async function createTuktukRequest(formData: FormData) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const pickupLocation = formData.get("pickup_location") as string;
  const dropoffLocation = formData.get("dropoff_location") as string;
  const rideDate = formData.get("ride_date") as string;
  const rideTime = formData.get("ride_time") as string;
  const passengers = Number(formData.get("passengers") || 1);

  if (!pickupLocation || !dropoffLocation || !rideDate || !rideTime) {
    return { error: "All fields are required." };
  }

  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

  const { data, error } = await supabase
    .from("tuktuk_ride_requests")
    .insert({
      renter_id: user.id,
      pickup_location: pickupLocation,
      dropoff_location: dropoffLocation,
      ride_date: rideDate,
      ride_time: rideTime,
      passengers,
      status: "pending_driver_response",
      request_expires_at: expiresAt,
    })
    .select("id")
    .single();

  if (error) return { error: error.message };
  return { requestId: data!.id };
}

export async function getRenterTuktukRequests(): Promise<TuktukRequest[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("tuktuk_ride_requests")
    .select(
      `
      *,
      renter:profiles!tuktuk_ride_requests_renter_id_fkey(full_name, avatar_url),
      driver:profiles!tuktuk_ride_requests_driver_id_fkey(full_name, avatar_url)
    `
    )
    .eq("renter_id", user.id)
    .order("created_at", { ascending: false });

  if (error || !data) return [];
  return data as unknown as TuktukRequest[];
}

export async function cancelTuktukRequest(requestId: string) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { data: req } = await supabase
    .from("tuktuk_ride_requests")
    .select("id, status, renter_id")
    .eq("id", requestId)
    .single();

  if (!req) return { error: "Request not found." };
  if (req.renter_id !== user.id) return { error: "Not your request." };

  if (
    req.status !== "pending_driver_response" &&
    req.status !== "accepted_awaiting_payment"
  ) {
    return { error: "This request can no longer be cancelled." };
  }

  const { error } = await supabase
    .from("tuktuk_ride_requests")
    .update({ status: "cancelled" })
    .eq("id", requestId);

  if (error) return { error: error.message };
  return {};
}

// ── Driver Actions ───────────────────────────────────────────

export async function getDriverTuktukRequests(): Promise<TuktukRequest[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("tuktuk_ride_requests")
    .select(
      `
      *,
      renter:profiles!tuktuk_ride_requests_renter_id_fkey(full_name, avatar_url),
      driver:profiles!tuktuk_ride_requests_driver_id_fkey(full_name, avatar_url)
    `
    )
    .or(`driver_id.is.null,driver_id.eq.${user.id}`)
    .eq("status", "pending_driver_response")
    .order("created_at", { ascending: false });

  if (error || !data) return [];
  return data as unknown as TuktukRequest[];
}

export async function acceptTuktukRequest(requestId: string, fare: number) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { data: req } = await supabase
    .from("tuktuk_ride_requests")
    .select("id, status, renter_id, request_expires_at")
    .eq("id", requestId)
    .single();

  if (!req) return { error: "Request not found." };
  if (req.status !== "pending_driver_response") {
    return { error: "This request is no longer available." };
  }

  if (new Date(req.request_expires_at) < new Date()) {
    await supabase
      .from("tuktuk_ride_requests")
      .update({ status: "expired" })
      .eq("id", requestId);
    return { error: "This request has expired." };
  }

  const { error } = await supabase
    .from("tuktuk_ride_requests")
    .update({
      driver_id: user.id,
      total_amount: fare,
      status: "accepted_awaiting_payment",
    })
    .eq("id", requestId);

  if (error) return { error: error.message };

  await supabase.from("notifications").insert({
    user_id: req.renter_id,
    title: "Tuktuk ride accepted!",
    body: `A driver accepted your ride request. Fare: ₱${fare}. Please proceed to payment.`,
    link: "/renter/tuktuk",
  });

  return {};
}

export async function declineTuktukRequest(requestId: string, reason: string) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { data: req } = await supabase
    .from("tuktuk_ride_requests")
    .select("id, status, renter_id")
    .eq("id", requestId)
    .single();

  if (!req) return { error: "Request not found." };
  if (req.status !== "pending_driver_response") {
    return { error: "This request is no longer available." };
  }

  const { error } = await supabase
    .from("tuktuk_ride_requests")
    .update({
      driver_id: user.id,
      status: "declined",
      decline_reason: reason || null,
    })
    .eq("id", requestId);

  if (error) return { error: error.message };

  await supabase.from("notifications").insert({
    user_id: req.renter_id,
    title: "Tuktuk ride declined",
    body: reason
      ? `A driver declined your ride: ${reason}`
      : "A driver declined your ride request.",
    link: "/renter/tuktuk",
  });

  return {};
}

export async function completeTuktukRide(requestId: string) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { data: req } = await supabase
    .from("tuktuk_ride_requests")
    .select("id, status, driver_id, renter_id")
    .eq("id", requestId)
    .single();

  if (!req) return { error: "Request not found." };
  if (req.driver_id !== user.id) return { error: "Not your ride." };
  if (req.status !== "paid_confirmed") {
    return { error: "Only paid rides can be marked completed." };
  }

  const { error } = await supabase
    .from("tuktuk_ride_requests")
    .update({ status: "completed" })
    .eq("id", requestId);

  if (error) return { error: error.message };

  await supabase.from("notifications").insert({
    user_id: req.renter_id,
    title: "Ride completed",
    body: "Your tuktuk ride has been marked as completed.",
    link: "/renter/tuktuk",
  });

  return {};
}
