"use server";

import { z } from "zod";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";

// Blocked dates (00014): owners mark days a vehicle isn't available on
// SiqRide. Renters and guests only see "unavailable" ranges, never why.

/** Inclusive date range (YYYY-MM-DD). */
export interface DateRange {
  start_date: string;
  end_date: string;
}

export type BlockReason = "personal" | "maintenance" | "walk_in" | "other";

export interface VehicleBlock extends DateRange {
  id: string;
  reason: BlockReason;
  note: string | null;
}

export interface UpcomingBooking {
  id: string;
  pickup_date: string;
  return_date: string;
  status: string;
}

/** Days a vehicle can't be booked, from today on (bookings and blocks). Open to guests. */
export async function getUnavailableDates(vehicleId: string): Promise<DateRange[]> {
  if (!isSupabaseConfigured() || !z.string().uuid().safeParse(vehicleId).success) return [];
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_vehicle_unavailable_dates", { p_vehicle: vehicleId });
  return (data ?? []) as DateRange[];
}

/** Owner: the vehicle, its blocks and confirmed bookings from today on. */
export async function getVehicleAvailability(vehicleId: string): Promise<{
  vehicle: { id: string; make: string; model: string } | null;
  blocks: VehicleBlock[];
  bookings: UpcomingBooking[];
}> {
  const empty = { vehicle: null, blocks: [], bookings: [] };
  if (!isSupabaseConfigured() || !z.string().uuid().safeParse(vehicleId).success) return empty;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return empty;

  const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  const [vehicle, blocks, bookings] = await Promise.all([
    supabase.from("vehicles").select("id, make, model").eq("id", vehicleId).eq("owner_id", user.id).maybeSingle(),
    supabase
      .from("vehicle_blocks")
      .select("id, start_date, end_date, reason, note")
      .eq("vehicle_id", vehicleId)
      .gte("end_date", today)
      .order("start_date"),
    supabase
      .from("bookings")
      .select("id, pickup_date, return_date, status")
      .eq("vehicle_id", vehicleId)
      .in("status", ["accepted_awaiting_payment", "paid_confirmed"])
      .gt("return_date", today)
      .order("pickup_date"),
  ]);
  if (!vehicle.data) return empty;
  return {
    vehicle: vehicle.data,
    blocks: (blocks.data ?? []) as VehicleBlock[],
    bookings: (bookings.data ?? []) as UpcomingBooking[],
  };
}

const blockSchema = z
  .object({
    vehicleId: z.string().uuid(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the first day"),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the last day"),
    reason: z.enum(["personal", "maintenance", "walk_in", "other"]),
    note: z.string().trim().max(200).optional(),
  })
  .refine((v) => v.endDate >= v.startDate, { message: "The last day can't be before the first", path: ["endDate"] });

export async function blockDates(input: z.input<typeof blockSchema>): Promise<{ error?: string }> {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const parsed = blockSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { error } = await supabase.from("vehicle_blocks").insert({
    vehicle_id: v.vehicleId,
    owner_id: user.id,
    start_date: v.startDate,
    end_date: v.endDate,
    reason: v.reason,
    note: v.note || null,
  });
  return error ? { error: error.message } : {};
}

export async function removeBlock(blockId: string): Promise<{ error?: string }> {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  if (!z.string().uuid().safeParse(blockId).success) return { error: "Not found" };
  const supabase = await createClient();
  const { error } = await supabase.from("vehicle_blocks").delete().eq("id", blockId);
  return error ? { error: error.message } : {};
}
