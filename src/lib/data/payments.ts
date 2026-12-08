"use server";

import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";

export interface PaymentWithDetails {
  id: string;
  booking_id: string | null;
  tuktuk_request_id: string | null;
  payer_id: string;
  amount: number;
  method: string;
  status: string;
  provider_ref: string | null;
  created_at: string;
  booking: {
    id: string;
    pickup_date: string;
    return_date: string;
    vehicle: { make: string; model: string } | null;
  } | null;
}

export async function createPayment(bookingId: string) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  // Fetch booking to verify it's accepted_awaiting_payment
  const { data: booking } = await supabase
    .from("bookings")
    .select("id, status, renter_id, owner_id, total_amount")
    .eq("id", bookingId)
    .single();

  if (!booking) return { error: "Booking not found." };
  if (booking.renter_id !== user.id) return { error: "Not your booking." };
  if (booking.status !== "accepted_awaiting_payment") {
    return { error: "This booking is not awaiting payment." };
  }

  // TEMPORARY mock payment until the manual GCash/Maya proof flow exists.
  // The database function records the payment, marks the booking paid, opens
  // the conversation and notifies the owner in one transaction. It's disabled
  // unless the database has app.allow_mock_payments = 'on' (see 00005 migration).
  const { data: paymentId, error } = await supabase.rpc("confirm_mock_payment", {
    p_booking_id: bookingId,
  });

  if (error) return { error: error.message };
  return { paymentId: paymentId as string };
}

export async function getRenterPayments(): Promise<PaymentWithDetails[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("payments")
    .select(
      `
      *,
      booking:bookings(id, pickup_date, return_date, vehicle:vehicles(make, model))
    `
    )
    .eq("payer_id", user.id)
    .order("created_at", { ascending: false });

  if (error || !data) return [];
  return data as unknown as PaymentWithDetails[];
}

export async function getPayment(id: string): Promise<PaymentWithDetails | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("payments")
    .select(
      `
      *,
      booking:bookings(id, pickup_date, return_date, vehicle:vehicles(make, model))
    `
    )
    .eq("id", id)
    .single();

  if (error || !data) return null;
  return data as unknown as PaymentWithDetails;
}
