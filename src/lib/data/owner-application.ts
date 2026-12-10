"use server";

import { z } from "zod";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";

// Owner/driver applications (00016). The photos are uploaded from the browser
// (uploadPrivatePhoto) to the applicant's own folders; this sends the paths and
// details. The database checks the submission and alerts admins.

export interface MyApplication {
  userId: string;
  fullName: string;
  phone: string;
  role: string;
  application: {
    status: "pending" | "pending_approval" | "approved" | "rejected";
    owner_role: "owner" | "driver" | "both";
    id_type: string | null;
    municipality: string | null;
    address: string | null;
    admin_notes: string | null;
    submitted_at: string | null;
    /** Rental businesses (00017) */
    account_type: "individual" | "business";
    business_name: string | null;
    business_reg_type: "dti" | "sec" | "cda" | null;
    business_reg_number: string | null;
    fleet_size: number | null;
  } | null;
}

export async function getMyApplication(): Promise<MyApplication | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [profile, application] = await Promise.all([
    supabase.from("profiles").select("full_name, phone, role").eq("id", user.id).single(),
    supabase
      .from("owner_driver_applications")
      .select(
        "status, owner_role, id_type, municipality, address, admin_notes, submitted_at, account_type, business_name, business_reg_type, business_reg_number, fleet_size"
      )
      .eq("applicant_id", user.id)
      .maybeSingle(),
  ]);
  return {
    userId: user.id,
    fullName: profile.data?.full_name ?? "",
    phone: profile.data?.phone ?? "",
    role: profile.data?.role ?? "owner",
    application: (application.data as MyApplication["application"]) ?? null,
  };
}

const ID_TYPES = ["drivers_license", "philsys", "passport", "umid", "postal", "voters", "prc", "other"] as const;
const TOWNS = ["Siquijor", "Larena", "Enrique Villanueva", "Maria", "Lazi", "San Juan"] as const;

const schema = z
  .object({
    fullName: z.string().trim().min(2, "Enter your full name").max(80),
    phone: z.string().trim().refine((p) => p.replace(/\D/g, "").length >= 10, "Enter your mobile number"),
    ownerRole: z.enum(["owner", "driver", "both"]),
    idType: z.enum(ID_TYPES, { message: "Choose which ID you're sending" }),
    idFrontPath: z.string().min(1),
    idBackPath: z.string().min(1).nullable(),
    selfiePath: z.string().min(1),
    municipality: z.enum(TOWNS, { message: "Choose the town where you're based" }),
    address: z.string().trim().max(200).optional(),
    accountType: z.enum(["individual", "business"]),
    business: z
      .object({
        name: z.string().trim().min(2, "Enter your business name").max(80),
        regType: z.enum(["dti", "sec", "cda"], { message: "Choose where the business is registered" }),
        regNumber: z.string().trim().min(3, "Enter your registration number").max(40),
        permitPath: z.string().min(1, "Add a photo of your mayor's or business permit"),
        fleetSize: z.coerce.number().int().min(1, "How many vehicles do you have?").max(500),
      })
      .nullable(),
  })
  .refine((v) => v.ownerRole === "owner" || v.idType === "drivers_license", {
    message: "Tuktuk drivers need to send their driver's license as their ID",
    path: ["idType"],
  })
  .refine((v) => v.accountType === "individual" || v.business, {
    message: "Fill in your business details",
    path: ["business"],
  })
  .refine((v) => v.accountType === "individual" || v.ownerRole !== "driver", {
    message: 'A rental business rents out vehicles: choose "Rent out scooters" or "Both"',
    path: ["ownerRole"],
  });

/** What the form sends; the schema checks the choices. */
export interface ApplicationInput {
  fullName: string;
  phone: string;
  ownerRole: string;
  idType: string;
  idFrontPath: string;
  idBackPath: string | null;
  selfiePath: string;
  municipality: string;
  address?: string;
  accountType: "individual" | "business";
  business: { name: string; regType: string; regNumber: string; permitPath: string; fleetSize: number } | null;
}

export async function submitOwnerApplication(input: ApplicationInput): Promise<{ error?: string }> {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Please log in again" };

  // Name and phone are what admins check against the ID.
  await supabase.from("profiles").update({ full_name: v.fullName, phone: v.phone }).eq("id", user.id);

  const row = {
    owner_role: v.ownerRole,
    id_type: v.idType,
    id_url: v.idFrontPath,
    id_back_url: v.idBackPath,
    selfie_url: v.selfiePath,
    municipality: v.municipality,
    address: v.address || null,
    account_type: v.accountType,
    business_name: v.business?.name ?? null,
    business_reg_type: v.business?.regType ?? null,
    business_reg_number: v.business?.regNumber ?? null,
    business_permit_url: v.business?.permitPath ?? null,
    fleet_size: v.business?.fleetSize ?? null,
    status: "pending" as const,
  };

  const { data: existing } = await supabase
    .from("owner_driver_applications")
    .select("status")
    .eq("applicant_id", user.id)
    .maybeSingle();

  if (!existing) {
    const { error } = await supabase.from("owner_driver_applications").insert({ applicant_id: user.id, ...row });
    return error ? { error: error.message } : {};
  }
  if (existing.status !== "rejected") {
    return { error: "Your application is already with our team" };
  }
  const { error } = await supabase.from("owner_driver_applications").update(row).eq("applicant_id", user.id);
  return error ? { error: error.message } : {};
}
