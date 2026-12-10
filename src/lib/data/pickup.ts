"use server";

import { z } from "zod";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";

// Pay at pickup (00013): nothing is paid upfront. At pickup the owner checks
// the renter's license, takes cash/GCash/Maya and records it. Either side can
// report a no-show from the pickup date. The renter separately confirms they
// got the scooter and when they returned it. The database enforces all of it.

/** How the owner takes payment at pickup (no details set = cash only). */
export interface PayTo {
  accepts_cash: boolean;
  gcash_number: string | null;
  gcash_name: string | null;
  maya_number: string | null;
  maya_name: string | null;
}

export async function getPayAtPickup(bookingId: string): Promise<PayTo | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_booking_payment_details", { p_booking_id: bookingId });
  return (Array.isArray(data) ? data[0] : null) ?? null;
}

type Result = { error?: string };

async function call(fn: string, args: Record<string, unknown>): Promise<Result> {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  return error ? { error: error.message } : {};
}

const id = z.string().uuid();

/** Owner: the renter paid at pickup. Needs the license check first. */
export async function recordPickupPayment(bookingId: string, method: "cash" | "gcash" | "maya", reference?: string): Promise<Result> {
  if (!id.safeParse(bookingId).success) return { error: "Booking not found" };
  return call("record_pickup_payment", {
    p_booking_id: bookingId,
    p_method: method,
    p_reference: method === "cash" ? null : (reference ?? "").trim() || null,
  });
}

/** Renter ("owner didn't show up") or owner ("renter didn't show up"), from the pickup date. */
export async function reportNoShow(bookingId: string, note?: string): Promise<Result> {
  if (!id.safeParse(bookingId).success) return { error: "Booking not found" };
  return call("report_no_show", { p_booking_id: bookingId, p_note: (note ?? "").trim().slice(0, 300) || null });
}

/** Renter: "Yes, I have the scooter." */
export async function confirmPickup(bookingId: string): Promise<Result> {
  if (!id.safeParse(bookingId).success) return { error: "Booking not found" };
  return call("confirm_pickup_by_renter", { p_booking_id: bookingId });
}

/** Renter: the day they returned the scooter (YYYY-MM-DD). */
export async function confirmReturn(bookingId: string, returnedOn: string): Promise<Result> {
  if (!id.safeParse(bookingId).success) return { error: "Booking not found" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(returnedOn)) return { error: "Choose the day you returned the scooter" };
  return call("confirm_return_by_renter", { p_booking_id: bookingId, p_returned_on: returnedOn });
}
