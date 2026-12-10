"use server";

import { z } from "zod";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import type { PayTo } from "@/lib/data/pickup";

// ── How the owner takes payment at pickup (owner_payment_details, 00012/00013) ──

export async function getMyPaymentDetails(): Promise<PayTo | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from("owner_payment_details")
    .select("accepts_cash, gcash_number, gcash_name, maya_number, maya_name")
    .eq("owner_id", user.id)
    .maybeSingle();
  return data ?? null;
}

/** "+63 917 123 4567", "0917-123-4567", "9171234567" → "09171234567" (or "" if blank). */
function normalizeMobile(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("63")) return "0" + digits.slice(2);
  if (digits.startsWith("9") && digits.length === 10) return "0" + digits;
  return digits;
}

const mobile = z
  .string()
  .transform(normalizeMobile)
  .refine((n) => n === "" || /^09\d{9}$/.test(n), "Enter a Philippine mobile number, like 0917 123 4567");

const detailsSchema = z
  .object({
    acceptsCash: z.boolean(),
    gcashNumber: mobile,
    gcashName: z.string().trim().max(80),
    mayaNumber: mobile,
    mayaName: z.string().trim().max(80),
  })
  .superRefine((v, ctx) => {
    for (const [num, nameKey, label] of [
      [v.gcashNumber, "gcashName", "GCash"],
      [v.mayaNumber, "mayaName", "Maya"],
    ] as const) {
      if (num && v[nameKey].length < 2) {
        ctx.addIssue({ code: "custom", path: [nameKey], message: `Enter the name on your ${label} account` });
      }
    }
    if (!v.acceptsCash && !v.gcashNumber && !v.mayaNumber) {
      ctx.addIssue({ code: "custom", path: ["acceptsCash"], message: "Choose at least one way to get paid" });
    }
  });

export async function savePaymentDetails(input: z.input<typeof detailsSchema>): Promise<{ error?: string }> {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const parsed = detailsSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in" };

  const { error } = await supabase.from("owner_payment_details").upsert({
    owner_id: user.id,
    accepts_cash: v.acceptsCash,
    gcash_number: v.gcashNumber || null,
    gcash_name: v.gcashNumber ? v.gcashName : null,
    maya_number: v.mayaNumber || null,
    maya_name: v.mayaNumber ? v.mayaName : null,
  });
  if (error) return { error: error.message };
  return {};
}

// ── SiqRide's commission ──

export interface CommissionSummary {
  /** Commission on bookings whose payment the owner confirmed. */
  owed: number;
  /** What the owner has paid SiqRide so far. */
  paid: number;
  balance: number;
  bookings: number;
}

const COMMISSIONABLE = ["paid_confirmed", "completed"];

export async function getMyCommission(): Promise<CommissionSummary> {
  const empty = { owed: 0, paid: 0, balance: 0, bookings: 0 };
  if (!isSupabaseConfigured()) return empty;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return empty;

  const [{ data: bookings }, { data: payments }] = await Promise.all([
    supabase.from("bookings").select("commission_amount").eq("owner_id", user.id).in("status", COMMISSIONABLE),
    supabase.from("commission_payments").select("amount").eq("owner_id", user.id),
  ]);
  const total = (rows: { [k: string]: unknown }[] | null, key: string) =>
    (rows ?? []).reduce((sum: number, r) => sum + Number(r[key]), 0);
  const owed = total(bookings, "commission_amount");
  const paid = total(payments, "amount");
  return { owed, paid, balance: Math.round((owed - paid) * 100) / 100, bookings: bookings?.length ?? 0 };
}
