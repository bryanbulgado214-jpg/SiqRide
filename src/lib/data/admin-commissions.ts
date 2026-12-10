"use server";

import { z } from "zod";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";

// SiqRide's commission (00012): each booking records its commission when it's
// created; it's owed once the owner confirms the renter's payment. Owners pay
// SiqRide (e.g. monthly) and an admin records it here. RLS: admins only.

export interface OwnerCommission {
  ownerId: string;
  name: string;
  owed: number;
  paid: number;
  balance: number;
  bookings: number;
  lastPaidOn: string | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export async function getCommissionBalances(): Promise<OwnerCommission[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();

  const [{ data: bookings }, { data: payments }] = await Promise.all([
    supabase
      .from("bookings")
      .select("owner_id, commission_amount, owner:profiles!bookings_owner_id_fkey(full_name)")
      .in("status", ["paid_confirmed", "completed"]),
    supabase
      .from("commission_payments")
      .select("owner_id, amount, received_on, owner:profiles!commission_payments_owner_id_fkey(full_name)"),
  ]);

  type Row = { owner_id: string; owner: { full_name: string } | null };
  const byOwner = new Map<string, OwnerCommission>();
  const entry = (r: Row) => {
    let e = byOwner.get(r.owner_id);
    if (!e) {
      e = { ownerId: r.owner_id, name: r.owner?.full_name ?? "Owner", owed: 0, paid: 0, balance: 0, bookings: 0, lastPaidOn: null };
      byOwner.set(r.owner_id, e);
    }
    return e;
  };

  for (const b of (bookings ?? []) as unknown as (Row & { commission_amount: number })[]) {
    const e = entry(b);
    e.owed += Number(b.commission_amount);
    e.bookings += 1;
  }
  for (const p of (payments ?? []) as unknown as (Row & { amount: number; received_on: string })[]) {
    const e = entry(p);
    e.paid += Number(p.amount);
    if (!e.lastPaidOn || p.received_on > e.lastPaidOn) e.lastPaidOn = p.received_on;
  }

  return [...byOwner.values()]
    .map((e) => ({ ...e, owed: round2(e.owed), paid: round2(e.paid), balance: round2(e.owed - e.paid) }))
    .sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name));
}

const paymentSchema = z.object({
  ownerId: z.string().uuid(),
  amount: z.coerce.number().positive("Enter the amount received").max(1_000_000),
  method: z.string().trim().max(40),
  reference: z.string().trim().max(60),
  note: z.string().trim().max(300),
});

export async function recordCommissionPayment(input: z.input<typeof paymentSchema>): Promise<{ error?: string }> {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.from("commission_payments").insert({
    owner_id: v.ownerId,
    amount: round2(v.amount),
    method: v.method || null,
    reference: v.reference || null,
    note: v.note || null,
  });
  if (error) return { error: error.message };
  return {};
}
