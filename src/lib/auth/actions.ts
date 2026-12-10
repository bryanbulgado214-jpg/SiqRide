"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import { siteUrl } from "@/lib/site-url";

export type AuthResult = {
  error?: string;
  /** Sign-up only: false when the user must confirm their email before a session exists. */
  signedIn?: boolean;
};

export async function login(formData: FormData): Promise<AuthResult> {
  const supabase = await createClient();

  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  if (!email || !password) {
    return { error: "Email and password are required." };
  }

  const { data: authData, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: error.message };
  }

  // Filter by id: admins (and anyone with a booking) can see other profiles too,
  // and .single() fails on more than one row, which sent admins to /renter.
  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", authData.user.id)
    .single();

  const role = profile?.role ?? "renter";
  const roleHome: Record<string, string> = {
    renter: "/renter",
    owner: "/owner",
    driver: "/owner",
    admin: "/admin",
  };

  // A guest who logged in to book goes back to that vehicle.
  const next = safeNext(formData.get("next"));
  if (role === "renter" && next?.startsWith("/renter")) redirect(next);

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

  // The profile row is created by the on_auth_user_created trigger from this
  // metadata (00006_profile_on_signup.sql). Inserting it here would fail when
  // email confirmation is on, because there's no session yet.
  const { data: authData, error: authError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName, role: "renter", phone: phone || null },
      // Used when email confirmation is on: the link signs them in
      emailRedirectTo: `${await siteUrl()}/auth/callback`,
    },
  });

  if (authError) {
    return { error: authError.message };
  }
  if (!authData.user) {
    return { error: "Signup failed. Please try again." };
  }

  return { signedIn: !!authData.session };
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

  // Profile is created by the on_auth_user_created trigger (see signupRenter).
  // Account only: the owner then sends their ID and selfie at /apply, and needs
  // an approved application before listing or driving.
  const { data: authData, error: authError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName, role, phone: phone || null },
      emailRedirectTo: `${await siteUrl()}/auth/callback?next=/apply`,
    },
  });

  if (authError) {
    return { error: authError.message };
  }
  if (!authData.user) {
    return { error: "Signup failed. Please try again." };
  }

  return { signedIn: !!authData.session };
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
    redirectTo: `${await siteUrl()}/auth/callback?next=/reset-password`,
  });

  if (error) {
    return { error: error.message };
  }

  return {};
}

/** After the reset link: the person is signed in and chooses a new password. */
export async function updatePassword(formData: FormData): Promise<AuthResult> {
  const supabase = await createClient();
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (password.length < 6) return { error: "Use at least 6 characters." };
  if (password !== confirm) return { error: "The two passwords don't match." };

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "This reset link has expired. Ask for a new one." };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: error.message };
  return {};
}
