import { headers } from "next/headers";

/**
 * The address people opened the site on, for links in auth emails (password
 * reset, email confirmation). NEXT_PUBLIC_SITE_URL wins when set (use it for
 * the live domain); otherwise the request's own origin, so Vercel preview
 * links work too. Supabase only follows addresses in its Redirect URLs list.
 */
export async function siteUrl(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
  if (configured) return configured;
  const h = await headers();
  const origin = h.get("origin");
  if (origin) return origin;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return host ? `${proto}://${host}` : "http://localhost:3000";
}
