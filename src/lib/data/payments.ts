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
