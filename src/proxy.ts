import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { isGuestBrowsable, safeNext } from "@/lib/safe-next";

const PUBLIC_PATHS = ["/", "/login", "/register", "/forgot-password", "/reset-password", "/help", "/offline"];
const PUBLIC_PREFIXES = ["/register/", "/auth/"];

function isPublic(pathname: string) {
  if (PUBLIC_PATHS.includes(pathname)) return true;
  return PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
}

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || url === "your-supabase-url-here" || !key) {
    return NextResponse.next();
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;

  if (isPublic(pathname)) {
    if (user && (pathname === "/login" || pathname.startsWith("/register"))) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();

      const role = profile?.role ?? "renter";
      const homes: Record<string, string> = {
        renter: "/renter",
        owner: "/owner",
        driver: "/owner",
        admin: "/admin",
      };
      // A signed-in renter sent to log in on the way to a booking goes on to it.
      const next = safeNext(request.nextUrl.searchParams.get("next"));
      const target =
        role === "renter" && next?.startsWith("/renter") ? next : homes[role] || "/renter";
      return NextResponse.redirect(new URL(target, request.url));
    }
    return supabaseResponse;
  }

  // Tourists browse listings without an account; they sign up at "Book".
  if (!user && isGuestBrowsable(pathname)) {
    return supabaseResponse;
  }

  if (!user) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname + search);
    return NextResponse.redirect(loginUrl);
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  const role = profile?.role;

  if (pathname.startsWith("/admin") && role !== "admin") {
    return NextResponse.redirect(new URL("/renter", request.url));
  }

  if (
    pathname.startsWith("/owner") &&
    role !== "owner" &&
    role !== "driver" &&
    role !== "admin"
  ) {
    return NextResponse.redirect(new URL("/renter", request.url));
  }

  // Owners and drivers use the owner area once an admin approves their
  // application (00016); until then they're sent to /apply.
  if (pathname.startsWith("/owner") && (role === "owner" || role === "driver")) {
    const { data: application } = await supabase
      .from("owner_driver_applications")
      .select("status")
      .eq("applicant_id", user.id)
      .maybeSingle();
    if (application?.status !== "approved") {
      return NextResponse.redirect(new URL("/apply", request.url));
    }
  }

  if (
    pathname.startsWith("/renter") &&
    role !== "renter" &&
    role !== "admin"
  ) {
    const homes: Record<string, string> = {
      owner: "/owner",
      driver: "/owner",
      admin: "/admin",
    };
    return NextResponse.redirect(
      new URL(homes[role!] || "/login", request.url)
    );
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    // The app manifest, service worker and icons are public files: no session needed
    "/((?!_next/static|_next/image|favicon.ico|icon.png|sw\\.js|manifest\\.webmanifest|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
