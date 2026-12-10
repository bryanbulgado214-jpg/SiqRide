"use server";

import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { notify } from "@/lib/notify";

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
  license_back_url: string | null;
  selfie_url: string | null;
  license_number: string | null;
  license_expiry: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  emergency_contact_relationship: string | null;
  status: string;
  admin_notes: string | null;
  submitted_at: string | null;
  created_at: string;
  renter: { full_name: string; email: string; phone: string | null; avatar_url: string | null } | null;
  /** Short-lived links to the private photos, for the admin to look at. */
  photos: { front: string | null; back: string | null; selfie: string | null };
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
      renter:profiles!renter_verifications_renter_id_fkey(full_name, email, phone, avatar_url)
    `
    )
    .eq("status", "pending")
    .order("submitted_at", { ascending: true, nullsFirst: true });

  if (error || !data) return [];

  // The document buckets are private; storage policies let admins read them.
  const sign = async (bucket: "licenses" | "selfies", path: string | null) => {
    if (!path) return null;
    const { data: signed } = await supabase.storage.from(bucket).createSignedUrl(path, 60 * 60);
    return signed?.signedUrl ?? null;
  };

  const rows = data as unknown as Omit<RenterVerification, "photos">[];
  return Promise.all(
    rows.map(async (v) => ({
      ...v,
      photos: {
        front: await sign("licenses", v.license_url),
        back: await sign("licenses", v.license_back_url),
        selfie: await sign("selfies", v.selfie_url),
      },
    }))
  );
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

  await notify(supabase, {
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
    .update({ status: "rejected", admin_notes: note || null })
    .eq("id", verificationId);

  if (error) return { error: error.message };

  await notify(supabase, {
    user_id: v.renter_id,
    title: "Verification rejected",
    body: note
      ? `Your verification was rejected: ${note}`
      : "Your verification was rejected. Please resubmit.",
    link: "/renter/verify",
  });

  return {};
}

// ── Owner/Driver Applications ────────────────────────────────

export interface OwnerApplication {
  id: string;
  applicant_id: string;
  owner_role: string;
  id_type: string | null;
  id_url: string | null;
  id_back_url: string | null;
  selfie_url: string | null;
  municipality: string | null;
  address: string | null;
  status: string;
  /** The last rejection reason, if this is a resubmission. */
  admin_notes: string | null;
  submitted_at: string | null;
  created_at: string;
  /** Rental businesses (00017) */
  account_type: "individual" | "business";
  business_name: string | null;
  business_reg_type: string | null;
  business_reg_number: string | null;
  business_permit_url: string | null;
  fleet_size: number | null;
  applicant: {
    full_name: string;
    email: string;
    phone: string | null;
    avatar_url: string | null;
  } | null;
  /** Short-lived links to the private photos. */
  photos: { front: string | null; back: string | null; selfie: string | null; permit: string | null };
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
      applicant:profiles!owner_driver_applications_applicant_id_fkey(full_name, email, phone, avatar_url)
    `
    )
    .eq("status", "pending")
    .order("submitted_at", { ascending: true, nullsFirst: true });

  if (error || !data) return [];

  // The ids and selfies buckets are private; storage policies let admins read them.
  const sign = async (bucket: "ids" | "selfies", path: string | null) => {
    if (!path) return null;
    const { data: signed } = await supabase.storage.from(bucket).createSignedUrl(path, 60 * 60);
    return signed?.signedUrl ?? null;
  };
  const rows = data as unknown as Omit<OwnerApplication, "photos">[];
  return Promise.all(
    rows.map(async (a) => ({
      ...a,
      photos: {
        front: await sign("ids", a.id_url),
        back: await sign("ids", a.id_back_url),
        selfie: await sign("selfies", a.selfie_url),
        permit: await sign("ids", a.business_permit_url),
      },
    }))
  );
}

export async function approveOwnerApplication(applicationId: string) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const { data: app } = await supabase
    .from("owner_driver_applications")
    .select("id, applicant_id, owner_role")
    .eq("id", applicationId)
    .single();

  if (!app) return { error: "Application not found." };

  const { error } = await supabase
    .from("owner_driver_applications")
    .update({ status: "approved" })
    .eq("id", applicationId);

  if (error) return { error: error.message };

  // The database sets the owner/driver role when an application is approved
  // (guard_owner_applications in 00005_security_hardening.sql).

  await notify(supabase, {
    user_id: app.applicant_id,
    title: "Application approved!",
    body:
      app.owner_role === "driver"
        ? "Welcome to SiqRide! You can now accept tuktuk ride requests."
        : "Welcome to SiqRide! Add your first scooter: listings go live once our team checks them.",
    link: app.owner_role === "driver" ? "/owner/tuktuk-requests" : "/owner/vehicles/new",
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
    .select("id, applicant_id")
    .eq("id", applicationId)
    .single();

  if (!app) return { error: "Application not found." };

  const { error } = await supabase
    .from("owner_driver_applications")
    .update({ status: "rejected", admin_notes: note || null })
    .eq("id", applicationId);

  if (error) return { error: error.message };

  await notify(supabase, {
    user_id: app.applicant_id,
    title: "Application rejected",
    body: note
      ? `Please fix this and send your application again: ${note}`
      : "Please check your application and send it again.",
    link: "/apply",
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
  town: string | null;
  status: string;
  created_at: string;
  description: string | null;
  submitted_at: string | null;
  owner_id: string;
  owner: { full_name: string; email: string; phone: string | null } | null;
  photos: { photo_url: string; sort_order: number }[];
  /** Short-lived links to the private papers (00017) */
  papers: { cr: string | null; or: string | null; deed: string | null };
  /** The owner's rental business, if any, and how many vehicles they have live */
  business_name: string | null;
  owner_live_vehicles: number;
}

export async function getPendingVehicles(): Promise<PendingVehicle[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("vehicles")
    .select(
      `
      *,
      owner:profiles!vehicles_owner_id_fkey(full_name, email, phone),
      photos:vehicle_photos(photo_url, sort_order)
    `
    )
    .eq("status", "pending_approval")
    .order("owner_id")
    .order("submitted_at", { ascending: true, nullsFirst: true });

  if (error || !data) return [];
  type Row = Omit<PendingVehicle, "papers" | "business_name" | "owner_live_vehicles"> & {
    cr_url: string | null;
    or_url: string | null;
    deed_url: string | null;
  };
  const rows = data as unknown as Row[];
  const ownerIds = [...new Set(rows.map((r) => r.owner_id))];
  const [businesses, live] = await Promise.all([
    supabase
      .from("owner_driver_applications")
      .select("applicant_id, business_name")
      .in("applicant_id", ownerIds)
      .eq("account_type", "business"),
    supabase.from("vehicles").select("owner_id").in("owner_id", ownerIds).eq("status", "approved"),
  ]);
  const businessOf = new Map<string, string | null>(
    ((businesses.data ?? []) as { applicant_id: string; business_name: string | null }[]).map((b) => [
      b.applicant_id,
      b.business_name,
    ])
  );
  const sign = async (path: string | null) => {
    if (!path) return null;
    const { data: signed } = await supabase.storage.from("vehicle-docs").createSignedUrl(path, 60 * 60);
    return signed?.signedUrl ?? null;
  };
  return Promise.all(
    rows.map(async (r) => ({
      ...r,
      photos: [...r.photos].sort((a, b) => a.sort_order - b.sort_order),
      papers: { cr: await sign(r.cr_url), or: await sign(r.or_url), deed: await sign(r.deed_url) },
      business_name: businessOf.get(r.owner_id) ?? null,
      owner_live_vehicles: ((live.data ?? []) as { owner_id: string }[]).filter((v) => v.owner_id === r.owner_id).length,
    }))
  );
}

export interface ListingMissingPapers {
  id: string;
  make: string;
  model: string;
  plate_number: string;
  status: string;
  papers_due_at: string;
  owner: { full_name: string } | null;
}

/** Listings approved before the CR/OR check that still have no papers (00022), soonest deadline first. */
export async function getListingsMissingPapers(): Promise<ListingMissingPapers[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("vehicles")
    .select("id, make, model, plate_number, status, papers_due_at, owner:profiles!vehicles_owner_id_fkey(full_name)")
    .not("papers_due_at", "is", null)
    .order("papers_due_at", { ascending: true });
  if (error || !data) return [];
  return data as unknown as ListingMissingPapers[];
}

export async function approveVehicle(vehicleId: string) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const { data: v } = await supabase
    .from("vehicles")
    .select("id, owner_id, make, model, plate_number")
    .eq("id", vehicleId)
    .single();

  if (!v) return { error: "Vehicle not found." };

  const { error } = await supabase
    .from("vehicles")
    .update({ status: "approved" })
    .eq("id", vehicleId);

  if (error) return { error: error.message };

  await notify(supabase, {
    user_id: v.owner_id,
    title: "Vehicle approved!",
    body: `Your ${v.make} ${v.model} (${v.plate_number}) has been approved and is now visible to renters.`,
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
    .update({ status: "rejected", admin_notes: note || null })
    .eq("id", vehicleId);

  if (error) return { error: error.message };

  await notify(supabase, {
    user_id: v.owner_id,
    title: "Vehicle rejected",
    body: note
      ? `Please fix your listing and send it again: ${note}`
      : "Please check your listing and send it again.",
    link: `/owner/vehicles/${vehicleId}/edit`,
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
