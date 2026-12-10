import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";

// Where links in Supabase's emails land (password reset, email confirmation).
// Turns the one-time code into a session cookie, then goes on to ?next=.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNext(params.get("next")) ?? "/";
  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;

  const supabase = await createClient();
  let ok = false;
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && type) {
    ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;
  }

  const target = new URL(ok ? next : "/login", request.nextUrl.origin);
  if (!ok) {
    // Expired, already used, or opened in a different browser from the one that asked
    target.searchParams.set("error", next === "/reset-password" ? "reset_link" : "link");
  }
  return NextResponse.redirect(target);
}
