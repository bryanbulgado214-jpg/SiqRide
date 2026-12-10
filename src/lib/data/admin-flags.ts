"use server";

import { z } from "zod";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";

// Booking flags (00013): no-shows, and signs of renting outside the app.
// Raised by the database; admins review and resolve them. RLS: admins only.

export type FlagKind =
  | "owner_no_show"
  | "renter_no_show"
  | "pickup_not_recorded"
  | "returned_late"
  | "rebooked_shorter"
  | "cancelled_at_pickup";

export interface BookingFlag {
  id: string;
  kind: FlagKind;
  details: string;
  created_at: string;
  resolved_at: string | null;
  resolution_note: string | null;
  booking: {
    id: string;
    pickup_date: string;
    return_date: string;
    total_amount: number;
    status: string;
    vehicle: { make: string; model: string } | null;
  } | null;
  owner: { full_name: string; phone: string | null } | null;
  renter: { full_name: string; phone: string | null } | null;
}

/** Confirmed bookings whose return date has passed with no payment recorded. */
export interface OverdueBooking {
  id: string;
  pickup_date: string;
  return_date: string;
  total_amount: number;
  renter_pickup_confirmed_at: string | null;
  vehicle: { make: string; model: string } | null;
  owner: { full_name: string } | null;
  renter: { full_name: string } | null;
}

export async function getBookingFlags(): Promise<{ open: BookingFlag[]; resolved: BookingFlag[]; overdue: OverdueBooking[] }> {
  const empty = { open: [], resolved: [], overdue: [] };
  if (!isSupabaseConfigured()) return empty;
  const supabase = await createClient();

  const select = `
    id, kind, details, created_at, resolved_at, resolution_note,
    booking:bookings(id, pickup_date, return_date, total_amount, status, vehicle:vehicles(make, model)),
    owner:profiles!booking_flags_owner_id_fkey(full_name, phone),
    renter:profiles!booking_flags_renter_id_fkey(full_name, phone)
  `;
  const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

  const [open, resolved, overdue] = await Promise.all([
    supabase.from("booking_flags").select(select).is("resolved_at", null).order("created_at", { ascending: false }),
    supabase.from("booking_flags").select(select).not("resolved_at", "is", null).order("resolved_at", { ascending: false }).limit(20),
    supabase
      .from("bookings")
      .select(
        `id, pickup_date, return_date, total_amount, renter_pickup_confirmed_at,
         vehicle:vehicles(make, model),
         owner:profiles!bookings_owner_id_fkey(full_name),
         renter:profiles!bookings_renter_id_fkey(full_name)`
      )
      .eq("status", "accepted_awaiting_payment")
      .lt("return_date", today)
      .order("return_date"),
  ]);

  return {
    open: (open.data ?? []) as unknown as BookingFlag[],
    resolved: (resolved.data ?? []) as unknown as BookingFlag[],
    overdue: (overdue.data ?? []) as unknown as OverdueBooking[],
  };
}

export async function getOpenFlagCount(): Promise<number> {
  if (!isSupabaseConfigured()) return 0;
  const supabase = await createClient();
  const { count } = await supabase.from("booking_flags").select("id", { count: "exact", head: true }).is("resolved_at", null);
  return count ?? 0;
}

const resolveSchema = z.object({
  id: z.string().uuid(),
  note: z.string().trim().min(3, "Say what you found or did").max(500),
});

export async function resolveFlag(id: string, note: string): Promise<{ error?: string }> {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const parsed = resolveSchema.safeParse({ id, note });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { error } = await supabase
    .from("booking_flags")
    .update({ resolved_at: new Date().toISOString(), resolved_by: user?.id, resolution_note: parsed.data.note })
    .eq("id", parsed.data.id);
  return error ? { error: error.message } : {};
}
