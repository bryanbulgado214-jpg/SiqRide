"use server";

import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";

// ── Dashboard Stats ──────────────────────────────────────────

export interface AdminStats {
  pendingVerifications: number;
  pendingOwnerApps: number;
  pendingVehicles: number;
  totalBookings: number;
  totalPayments: number;
}

export async function getAdminDashboardStats(): Promise<AdminStats> {
  const empty = {
    pendingVerifications: 0,
    pendingOwnerApps: 0,
    pendingVehicles: 0,
    totalBookings: 0,
    totalPayments: 0,
  };
  if (!isSupabaseConfigured()) return empty;
  const supabase = await createClient();

  const [verifications, ownerApps, vehicles, bookings, payments] =
    await Promise.all([
      supabase
        .from("renter_verifications")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
      supabase
        .from("owner_driver_applications")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
      supabase
        .from("vehicles")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending_approval"),
      supabase
        .from("bookings")
        .select("id", { count: "exact", head: true }),
      supabase
        .from("payments")
        .select("id", { count: "exact", head: true }),
    ]);

  return {
    pendingVerifications: verifications.count ?? 0,
    pendingOwnerApps: ownerApps.count ?? 0,
    pendingVehicles: vehicles.count ?? 0,
    totalBookings: bookings.count ?? 0,
    totalPayments: payments.count ?? 0,
  };
}

// ── Renter Verifications ─────────────────────────────────────

export interface RenterVerification {
  id: string;
  renter_id: string;
  license_url: string | null;
  selfie_url: string | null;
  status: string;
  admin_note: string | null;
  created_at: string;
  renter: { full_name: string; email: string; avatar_url: string | null } | null;
}

export async function getPendingRenterVerifications(): Promise<
  RenterVerification[]
> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("renter_verifications")
    .select(
      `
      *,
      renter:profiles!renter_verifications_renter_id_fkey(full_name, email, avatar_url)
    `
    )
    .eq("status", "pending")
    .order("created_at", { ascending: true });

  if (error || !data) return [];
  return data as unknown as RenterVerification[];
}

export async function approveRenterVerification(verificationId: string) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const { data: v } = await supabase
    .from("renter_verifications")
    .select("id, renter_id")
    .eq("id", verificationId)
    .single();

  if (!v) return { error: "Verification not found." };

  const { error } = await supabase
    .from("renter_verifications")
    .update({ status: "approved" })
    .eq("id", verificationId);

  if (error) return { error: error.message };

  await supabase.from("notifications").insert({
    user_id: v.renter_id,
    title: "Verification approved!",
    body: "Your identity has been verified. You can now book vehicles.",
    link: "/renter/search",
  });

  return {};
}

export async function rejectRenterVerification(
  verificationId: string,
  note: string
) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const { data: v } = await supabase
    .from("renter_verifications")
    .select("id, renter_id")
    .eq("id", verificationId)
    .single();

  if (!v) return { error: "Verification not found." };

  const { error } = await supabase
    .from("renter_verifications")
    .update({ status: "rejected", admin_note: note || null })
    .eq("id", verificationId);

  if (error) return { error: error.message };

  await supabase.from("notifications").insert({
    user_id: v.renter_id,
    title: "Verification rejected",
    body: note
      ? `Your verification was rejected: ${note}`
      : "Your verification was rejected. Please resubmit.",
    link: "/register/renter",
  });

  return {};
}

// ── Owner/Driver Applications ────────────────────────────────

export interface OwnerApplication {
  id: string;
  user_id: string;
  role_type: string;
  id_url: string | null;
  selfie_url: string | null;
  status: string;
  admin_note: string | null;
  created_at: string;
  applicant: {
    full_name: string;
    email: string;
    avatar_url: string | null;
  } | null;
}

export async function getPendingOwnerApplications(): Promise<
  OwnerApplication[]
> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("owner_driver_applications")
    .select(
      `
      *,
      applicant:profiles!owner_driver_applications_user_id_fkey(full_name, email, avatar_url)
    `
    )
    .eq("status", "pending")
    .order("created_at", { ascending: true });

  if (error || !data) return [];
  return data as unknown as OwnerApplication[];
}

export async function approveOwnerApplication(applicationId: string) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const { data: app } = await supabase
    .from("owner_driver_applications")
    .select("id, user_id, role_type")
    .eq("id", applicationId)
    .single();

  if (!app) return { error: "Application not found." };

  const { error } = await supabase
    .from("owner_driver_applications")
    .update({ status: "approved" })
    .eq("id", applicationId);

  if (error) return { error: error.message };

  // Update user role
  await supabase
    .from("profiles")
    .update({ role: app.role_type === "driver" ? "driver" : "owner" })
    .eq("id", app.user_id);

  await supabase.from("notifications").insert({
    user_id: app.user_id,
    title: "Application approved!",
    body: "Your owner/driver application has been approved. You can now list vehicles.",
    link: "/owner",
  });

  return {};
}

export async function rejectOwnerApplication(
  applicationId: string,
  note: string
) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const { data: app } = await supabase
    .from("owner_driver_applications")
    .select("id, user_id")
    .eq("id", applicationId)
    .single();

  if (!app) return { error: "Application not found." };

  const { error } = await supabase
    .from("owner_driver_applications")
    .update({ status: "rejected", admin_note: note || null })
    .eq("id", applicationId);

  if (error) return { error: error.message };

  await supabase.from("notifications").insert({
    user_id: app.user_id,
    title: "Application rejected",
    body: note
      ? `Your application was rejected: ${note}`
      : "Your owner/driver application was rejected.",
  });

  return {};
}

// ── Vehicle Approvals ────────────────────────────────────────

export interface PendingVehicle {
  id: string;
  type: string;
  make: string;
  model: string;
  year: number;
  plate_number: string;
  daily_rate: number;
  location: string;
  status: string;
  created_at: string;
  owner: { full_name: string; email: string } | null;
  photos: { photo_url: string }[];
}

export async function getPendingVehicles(): Promise<PendingVehicle[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("vehicles")
    .select(
      `
      *,
      owner:profiles!vehicles_owner_id_fkey(full_name, email),
      photos:vehicle_photos(photo_url)
    `
    )
    .eq("status", "pending_approval")
    .order("created_at", { ascending: true });

  if (error || !data) return [];
  return data as unknown as PendingVehicle[];
}

export async function approveVehicle(vehicleId: string) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const { data: v } = await supabase
    .from("vehicles")
    .select("id, owner_id, make, model")
    .eq("id", vehicleId)
    .single();

  if (!v) return { error: "Vehicle not found." };

  const { error } = await supabase
    .from("vehicles")
    .update({ status: "approved" })
    .eq("id", vehicleId);

  if (error) return { error: error.message };

  await supabase.from("notifications").insert({
    user_id: v.owner_id,
    title: "Vehicle approved!",
    body: `Your ${v.make} ${v.model} has been approved and is now visible to renters.`,
    link: "/owner/vehicles",
  });

  return {};
}

export async function rejectVehicle(vehicleId: string, note: string) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const { data: v } = await supabase
    .from("vehicles")
    .select("id, owner_id")
    .eq("id", vehicleId)
    .single();

  if (!v) return { error: "Vehicle not found." };

  const { error } = await supabase
    .from("vehicles")
    .update({ status: "rejected" })
    .eq("id", vehicleId);

  if (error) return { error: error.message };

  await supabase.from("notifications").insert({
    user_id: v.owner_id,
    title: "Vehicle rejected",
    body: note
      ? `Your vehicle listing was rejected: ${note}`
      : "Your vehicle listing was rejected.",
    link: "/owner/vehicles",
  });

  return {};
}

// ── Read-only Lists ──────────────────────────────────────────

export async function getAllBookings() {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();

  const { data } = await supabase
    .from("bookings")
    .select(
      `
      *,
      vehicle:vehicles(make, model),
      renter:profiles!bookings_renter_id_fkey(full_name),
      owner:profiles!bookings_owner_id_fkey(full_name)
    `
    )
    .order("created_at", { ascending: false })
    .limit(50);

  return data ?? [];
}

export async function getAllTuktukRequests() {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();

  const { data } = await supabase
    .from("tuktuk_ride_requests")
    .select(
      `
      *,
      renter:profiles!tuktuk_ride_requests_renter_id_fkey(full_name),
      driver:profiles!tuktuk_ride_requests_driver_id_fkey(full_name)
    `
    )
    .order("created_at", { ascending: false })
    .limit(50);

  return data ?? [];
}

export async function getAllPayments() {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();

  const { data } = await supabase
    .from("payments")
    .select(
      `
      *,
      payer:profiles!payments_payer_id_fkey(full_name)
    `
    )
    .order("created_at", { ascending: false })
    .limit(50);

  return data ?? [];
}

export async function getAuditLogs() {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();

  const { data } = await supabase
    .from("admin_audit_logs")
    .select(
      `
      *,
      admin:profiles!admin_audit_logs_admin_id_fkey(full_name)
    `
    )
    .order("created_at", { ascending: false })
    .limit(50);

  return data ?? [];
}
