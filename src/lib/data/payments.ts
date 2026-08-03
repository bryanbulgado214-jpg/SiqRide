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

  // Create mock payment
  const mockRef = `MOCK-${Date.now()}`;

  const { data: payment, error: pErr } = await supabase
    .from("payments")
    .insert({
      booking_id: bookingId,
      payer_id: user.id,
      payee_id: booking.owner_id,
      amount: booking.total_amount,
      method: "mock",
      status: "paid",
      provider_ref: mockRef,
    })
    .select("id")
    .single();

  if (pErr) return { error: pErr.message };

  // Update booking to paid_confirmed
  await supabase
    .from("bookings")
    .update({ status: "paid_confirmed" })
    .eq("id", bookingId);

  // Create conversation (messaging unlocks after payment)
  await supabase.from("conversations").insert({
    booking_id: bookingId,
    renter_id: user.id,
    owner_driver_id: booking.owner_id,
  });

  // Notify owner
  await supabase.from("notifications").insert({
    user_id: booking.owner_id,
    title: "Payment received!",
    body: "The renter has completed payment. You can now message each other.",
    link: `/owner/bookings/${bookingId}`,
  });

  return { paymentId: payment!.id };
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
