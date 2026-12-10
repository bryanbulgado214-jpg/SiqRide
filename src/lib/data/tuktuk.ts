"use server";

import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { notify } from "@/lib/notify";
import { manilaToday } from "@/lib/format-dates";

type Person = { full_name: string; avatar_url: string | null; phone: string | null };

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
  cancel_reason: string | null;
  cancelled_by: "renter" | "driver" | null;
  request_expires_at: string;
  created_at: string;
  renter: Person | null;
  driver: Person | null;
}

export interface RidePaymentDetails {
  accepts_cash: boolean;
  gcash_number: string | null;
  gcash_name: string | null;
  maya_number: string | null;
  maya_name: string | null;
}

const RIDE_SELECT = `
  *,
  renter:profiles!tuktuk_ride_requests_renter_id_fkey(full_name, avatar_url, phone),
  driver:profiles!tuktuk_ride_requests_driver_id_fkey(full_name, avatar_url, phone)
`;

async function session() {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ? { supabase, user } : null;
}

// ── Passenger ────────────────────────────────────────────────

export async function createTuktukRequest(formData: FormData) {
  const s = await session();
  if (!s) return { error: "Please log in first." };

  const pickupLocation = String(formData.get("pickup_location") ?? "").trim();
  const dropoffLocation = String(formData.get("dropoff_location") ?? "").trim();
  const rideDate = String(formData.get("ride_date") ?? "");
  const rideTime = String(formData.get("ride_time") ?? "");
  const passengers = Number(formData.get("passengers") || 1);

  if (!pickupLocation || !dropoffLocation || !rideDate || !rideTime) {
    return { error: "Fill in where, where to, the date and the time." };
  }
  if (rideDate < manilaToday()) return { error: "Pick today or a later date." };
  if (!Number.isInteger(passengers) || passengers < 1 || passengers > 6) {
    return { error: "A tuktuk takes 1 to 6 passengers." };
  }

  // The database sets the status, driver, fare and the one-hour expiry.
  const { data, error } = await s.supabase
    .from("tuktuk_ride_requests")
    .insert({
      renter_id: s.user.id,
      pickup_location: pickupLocation.slice(0, 200),
      dropoff_location: dropoffLocation.slice(0, 200),
      ride_date: rideDate,
      ride_time: rideTime,
      passengers,
      request_expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    })
    .select("id")
    .single();

  if (error) return { error: error.message };
  return { requestId: data!.id };
}

export async function getRenterTuktukRequests(): Promise<TuktukRequest[]> {
  const s = await session();
  if (!s) return [];
  const { data, error } = await s.supabase
    .from("tuktuk_ride_requests")
    .select(RIDE_SELECT)
    .eq("renter_id", s.user.id)
    .order("created_at", { ascending: false });
  if (error || !data) return [];
  return data as unknown as TuktukRequest[];
}

/** Passenger (any time before the ride is done) or driver (once accepted, with a reason). */
export async function cancelTuktukRequest(requestId: string, reason?: string) {
  const s = await session();
  if (!s) return { error: "Please log in first." };
  const { error } = await s.supabase.rpc("cancel_ride", {
    p_ride: requestId,
    p_reason: reason?.trim() || null,
  });
  if (error) return { error: error.message };
  return {};
}

/** How the driver takes payment, once the ride is accepted. */
export async function getRidePaymentDetails(requestId: string): Promise<RidePaymentDetails | null> {
  const s = await session();
  if (!s) return null;
  const { data } = await s.supabase.rpc("get_ride_payment_details", { p_ride: requestId });
  return (data as RidePaymentDetails[] | null)?.[0] ?? null;
}

// ── Driver ───────────────────────────────────────────────────

/** Open requests any approved driver can take, and the rides this driver has accepted. */
export async function getDriverTuktukRequests(): Promise<{
  open: TuktukRequest[];
  mine: TuktukRequest[];
}> {
  const s = await session();
  if (!s) return { open: [], mine: [] };

  const [open, mine] = await Promise.all([
    s.supabase
      .from("tuktuk_ride_requests")
      .select(RIDE_SELECT)
      .is("driver_id", null)
      .eq("status", "pending_driver_response")
      .gt("request_expires_at", new Date().toISOString())
      .order("created_at", { ascending: false }),
    s.supabase
      .from("tuktuk_ride_requests")
      .select(RIDE_SELECT)
      .eq("driver_id", s.user.id)
      .in("status", ["accepted_awaiting_payment", "completed", "cancelled"])
      .order("ride_date", { ascending: false })
      .order("ride_time", { ascending: false })
      .limit(30),
  ]);

  return {
    open: (open.data ?? []) as unknown as TuktukRequest[],
    mine: (mine.data ?? []) as unknown as TuktukRequest[],
  };
}

export async function acceptTuktukRequest(requestId: string, fare: number) {
  const s = await session();
  if (!s) return { error: "Please log in first." };
  if (!Number.isFinite(fare) || fare <= 0 || fare > 100000) {
    return { error: "Enter the fare in pesos." };
  }

  const { data: req } = await s.supabase
    .from("tuktuk_ride_requests")
    .select("id, status, renter_id, request_expires_at, ride_date, ride_time")
    .eq("id", requestId)
    .single();

  if (!req || req.status !== "pending_driver_response") {
    return { error: "This request is no longer available." };
  }
  if (new Date(req.request_expires_at) <= new Date()) {
    await s.supabase.from("tuktuk_ride_requests").update({ status: "expired" }).eq("id", requestId);
    return { error: "This request has expired." };
  }

  const { error } = await s.supabase
    .from("tuktuk_ride_requests")
    .update({
      driver_id: s.user.id,
      total_amount: Math.round(fare * 100) / 100,
      status: "accepted_awaiting_payment",
    })
    .eq("id", requestId);
  if (error) return { error: error.message };

  await notify(s.supabase, {
    user_id: req.renter_id,
    title: "A driver accepted your tuktuk ride",
    body: `Your fare is ₱${fare.toLocaleString("en-PH")}. Pay the driver at the end of the ride, in cash or by GCash or Maya.`,
    link: "/renter/tuktuk",
  });
  return {};
}

export async function declineTuktukRequest(requestId: string, reason: string) {
  const s = await session();
  if (!s) return { error: "Please log in first." };

  const { data: req } = await s.supabase
    .from("tuktuk_ride_requests")
    .select("id, status, renter_id")
    .eq("id", requestId)
    .single();
  if (!req || req.status !== "pending_driver_response") {
    return { error: "This request is no longer available." };
  }

  const { error } = await s.supabase
    .from("tuktuk_ride_requests")
    .update({ driver_id: s.user.id, status: "declined", decline_reason: reason.trim() || null })
    .eq("id", requestId);
  if (error) return { error: error.message };

  await notify(s.supabase, {
    user_id: req.renter_id,
    title: "Tuktuk ride declined",
    body: reason.trim()
      ? `A driver declined your tuktuk ride: ${reason.trim()}. You can send the request again.`
      : "A driver declined your tuktuk ride request. You can send the request again.",
    link: "/renter/tuktuk",
  });
  return {};
}

/** The driver records the fare paid at the end of the ride; the ride is then done. */
export async function recordRidePayment(
  requestId: string,
  method: "cash" | "gcash" | "maya",
  reference?: string
) {
  const s = await session();
  if (!s) return { error: "Please log in first." };
  const { error } = await s.supabase.rpc("record_ride_payment", {
    p_ride: requestId,
    p_method: method,
    p_reference: reference?.trim() || null,
  });
  if (error) return { error: error.message };
  return {};
}
