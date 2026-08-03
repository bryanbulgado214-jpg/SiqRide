"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type AuthResult = {
  error?: string;
};

export async function login(formData: FormData): Promise<AuthResult> {
  const supabase = await createClient();

  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  if (!email || !password) {
    return { error: "Email and password are required." };
  }

  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: error.message };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .single();

  const role = profile?.role ?? "renter";
  const roleHome: Record<string, string> = {
    renter: "/renter",
    owner: "/owner",
    driver: "/owner",
    admin: "/admin",
  };

  redirect(roleHome[role] || "/renter");
}

export async function signupRenter(formData: FormData): Promise<AuthResult> {
  const supabase = await createClient();

  const email = formData.get("email") as string;
  const password = formData.get("password") as string;
  const fullName = formData.get("full_name") as string;
  const phone = formData.get("phone") as string;

  if (!email || !password || !fullName) {
    return { error: "All fields are required." };
  }

  const { data: authData, error: authError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName, role: "renter" },
    },
  });

  if (authError) {
    return { error: authError.message };
  }

  const userId = authData.user?.id;
  if (!userId) {
    return { error: "Signup failed. Please try again." };
  }

  const { error: profileError } = await supabase.from("profiles").insert({
    id: userId,
    role: "renter",
    full_name: fullName,
    email,
    phone: phone || null,
  });

  if (profileError) {
    return { error: profileError.message };
  }

  return {};
}

export async function signupOwnerDriver(formData: FormData): Promise<AuthResult> {
  const supabase = await createClient();

  const email = formData.get("email") as string;
  const password = formData.get("password") as string;
  const fullName = formData.get("full_name") as string;
  const phone = formData.get("phone") as string;
  const ownerRole = (formData.get("owner_role") as string) || "owner";

  if (!email || !password || !fullName) {
    return { error: "All fields are required." };
  }

  const role = ownerRole === "driver" ? "driver" : "owner";

  const { data: authData, error: authError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName, role },
    },
  });

  if (authError) {
    return { error: authError.message };
  }

  const userId = authData.user?.id;
  if (!userId) {
    return { error: "Signup failed. Please try again." };
  }

  const { error: profileError } = await supabase.from("profiles").insert({
    id: userId,
    role,
    full_name: fullName,
    email,
    phone: phone || null,
  });

  if (profileError) {
    return { error: profileError.message };
  }

  return {};
}

export async function uploadVerificationDocs(
  userId: string,
  licenseFile: File | null,
  selfieFile: File | null
): Promise<AuthResult> {
  const supabase = await createClient();

  let licenseUrl: string | null = null;
  let selfieUrl: string | null = null;

  if (licenseFile) {
    const path = `${userId}/license-${Date.now()}.${licenseFile.name.split(".").pop()}`;
    const { error } = await supabase.storage
      .from("licenses")
      .upload(path, licenseFile);
    if (error) return { error: `License upload failed: ${error.message}` };
    licenseUrl = path;
  }

  if (selfieFile) {
    const path = `${userId}/selfie-${Date.now()}.${selfieFile.name.split(".").pop()}`;
    const { error } = await supabase.storage
      .from("selfies")
      .upload(path, selfieFile);
    if (error) return { error: `Selfie upload failed: ${error.message}` };
    selfieUrl = path;
  }

  const { error } = await supabase.from("renter_verifications").upsert(
    {
      renter_id: userId,
      license_url: licenseUrl,
      selfie_url: selfieUrl,
      status: "pending",
    },
    { onConflict: "renter_id" }
  );

  if (error) {
    return { error: error.message };
  }

  return {};
}

export async function uploadOwnerDocs(
  userId: string,
  ownerRole: string,
  idFile: File | null,
  selfieFile: File | null
): Promise<AuthResult> {
  const supabase = await createClient();

  let idUrl: string | null = null;
  let selfieUrl: string | null = null;

  if (idFile) {
    const path = `${userId}/id-${Date.now()}.${idFile.name.split(".").pop()}`;
    const { error } = await supabase.storage.from("ids").upload(path, idFile);
    if (error) return { error: `ID upload failed: ${error.message}` };
    idUrl = path;
  }

  if (selfieFile) {
    const path = `${userId}/selfie-${Date.now()}.${selfieFile.name.split(".").pop()}`;
    const { error } = await supabase.storage
      .from("selfies")
      .upload(path, selfieFile);
    if (error) return { error: `Selfie upload failed: ${error.message}` };
    selfieUrl = path;
  }

  const { error } = await supabase.from("owner_driver_applications").upsert(
    {
      applicant_id: userId,
      owner_role: ownerRole,
      id_url: idUrl,
      selfie_url: selfieUrl,
      status: "pending",
    },
    { onConflict: "applicant_id" }
  );

  if (error) {
    return { error: error.message };
  }

  return {};
}

export async function logout(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function forgotPassword(formData: FormData): Promise<AuthResult> {
  const supabase = await createClient();
  const email = formData.get("email") as string;

  if (!email) {
    return { error: "Email is required." };
  }

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/login`,
  });

  if (error) {
    return { error: error.message };
  }

  return {};
}
