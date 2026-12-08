import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface NewNotification {
  user_id: string;
  title: string;
  body: string;
  /** Path inside SiqRide, e.g. "/renter/bookings/123". External links are refused. */
  link?: string | null;
}

/**
 * Send an in-app notification. Goes through the `notify_user` database function,
 * which only lets you notify yourself, people you share a booking or ride with,
 * or anyone if you're an admin. A failed notification never fails the action.
 */
export async function notify(supabase: Supabase, n: NewNotification) {
  const { error } = await supabase.rpc("notify_user", {
    p_user_id: n.user_id,
    p_title: n.title,
    p_body: n.body,
    p_link: n.link ?? null,
  });
  if (error) console.error("notify_user failed:", error.message);
}
