"use server";

import { z } from "zod";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { checkLicense } from "@/lib/verification/auto-check";

export interface MyVerification {
  status: "unsubmitted" | "pending" | "approved" | "verified" | "rejected";
  admin_notes: string | null;
  license_number: string | null;
  license_expiry: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  emergency_contact_relationship: string | null;
  submitted_at: string | null;
}

export interface VerificationPageData {
  userId: string;
  fullName: string;
  phone: string;
  /** null when the renter has never started a verification. */
  verification: MyVerification | null;
}

/** The signed-in renter's own verification and profile details, for /renter/verify. */
export async function getMyVerification(): Promise<VerificationPageData | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: profile }, { data: verification }] = await Promise.all([
    supabase.from("profiles").select("full_name, phone").eq("id", user.id).single(),
    supabase
      .from("renter_verifications")
      .select(
        "status, admin_notes, license_number, license_expiry, emergency_contact_name, emergency_contact_phone, emergency_contact_relationship, submitted_at"
      )
      .eq("renter_id", user.id)
      .maybeSingle(),
  ]);

  return {
    userId: user.id,
    fullName: profile?.full_name ?? "",
    phone: profile?.phone ?? "",
    verification: (verification as MyVerification | null) ?? null,
  };
}

const phone = z
  .string()
  .trim()
  .refine((v) => v.replace(/\D/g, "").length >= 7, "Enter a valid phone number");

// Photo paths come from uploads the browser made to the renter's own folders;
// the database checks again that they exist there (guard_renter_verifications).
const submissionSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name as it appears on your license"),
  phone,
  licenseFrontPath: z.string().min(1, "Add a photo of the front of your license"),
  licenseBackPath: z.string().min(1, "Add a photo of the back of your license"),
  selfiePath: z.string().min(1, "Add a selfie"),
  licenseNumber: z.string().trim().min(4, "Enter your license number").max(30),
  licenseExpiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter your license expiry date"),
  emergencyName: z.string().trim().min(2, "Enter an emergency contact name"),
  emergencyPhone: phone,
  emergencyRelationship: z.string().trim().max(40).optional(),
});

export type VerificationSubmission = z.infer<typeof submissionSchema>;

export interface SubmissionResult {
  error?: string;
  /** After the automatic check: approved (book now), rejected (fix and resend) or pending (an admin decides). */
  status?: "approved" | "rejected" | "pending";
}

/**
 * Saves the renter's verification, then checks the license automatically
 * (when AUTO_VERIFICATION_SECRET is set): most renters are verified in seconds.
 */
export async function submitVerification(
  input: VerificationSubmission
): Promise<SubmissionResult> {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const parsed = submissionSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form" };
  const v = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Please log in again." };

  // Name and phone live on the profile, where owners see them once booked.
  const { error: profileError } = await supabase
    .from("profiles")
    .update({ full_name: v.fullName, phone: v.phone })
    .eq("id", user.id);
  if (profileError) return { error: profileError.message };

  const { error } = await supabase.from("renter_verifications").upsert(
    {
      renter_id: user.id,
      license_url: v.licenseFrontPath,
      license_back_url: v.licenseBackPath,
      selfie_url: v.selfiePath,
      license_number: v.licenseNumber,
      license_expiry: v.licenseExpiry,
      emergency_contact_name: v.emergencyName,
      emergency_contact_phone: v.emergencyPhone,
      emergency_contact_relationship: v.emergencyRelationship || null,
      status: "pending",
    },
    { onConflict: "renter_id" }
  );

  // The database's own messages (guard_renter_verifications) are written for renters.
  if (error) {
    if (error.code === "42501" || /row-level security/i.test(error.message)) {
      return { error: "Your verification is already being reviewed." };
    }
    return { error: error.message };
  }

  // Without the secret, automatic checks are off: an admin reviews every submission.
  const secret = process.env.AUTO_VERIFICATION_SECRET;
  if (!secret) return { status: "pending" };

  const result = await checkLicense(supabase, {
    frontPath: v.licenseFrontPath,
    backPath: v.licenseBackPath,
    fullName: v.fullName,
    licenseNumber: v.licenseNumber,
    licenseExpiry: v.licenseExpiry,
  });
  const { data: status, error: recordError } = await supabase.rpc("record_auto_verification", {
    p_secret: secret,
    p_renter_id: user.id,
    p_decision: result.decision,
    p_reason: result.reason,
    p_details: result.details,
  });
  if (recordError) {
    // Still saved as pending; an admin can review it from the dashboard.
    console.error("record_auto_verification failed:", recordError.message);
    return { status: "pending" };
  }
  return { status: status as SubmissionResult["status"] };
}
