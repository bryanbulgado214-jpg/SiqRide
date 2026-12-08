"use server";

import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";

export interface Notification {
  id: string;
  user_id: string;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  created_at: string;
}

export async function getUserNotifications(): Promise<Notification[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("notifications")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(30);

  if (error || !data) return [];
  return data as Notification[];
}

/**
 * Called when the notifications page is opened. With exceptMessages (roles
 * with a Messages tab), chat notifications stay unread until the chat is opened.
 */
export async function markAllNotificationsRead(options?: { exceptMessages?: boolean }) {
  if (!isSupabaseConfigured()) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  // Filter by user_id: admins can see (and the policy lets them read) everyone's.
  let query = supabase
    .from("notifications")
    .update({ read: true })
    .eq("user_id", user.id)
    .eq("read", false);
  if (options?.exceptMessages) {
    // NOT LIKE alone would also skip notifications without a link.
    query = query.or("link.is.null,link.not.like.*/messages/*");
  }
  await query;
}

/** Called when a chat is opened or a message arrives in the open chat. */
export async function markConversationNotificationsRead(conversationId: string) {
  if (!isSupabaseConfigured()) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase
    .from("notifications")
    .update({ read: true })
    .eq("user_id", user.id)
    .eq("read", false)
    .like("link", `%/messages/${conversationId}`);
}

export async function markNotificationRead(notificationId: string) {
  if (!isSupabaseConfigured()) return;
  const supabase = await createClient();

  await supabase
    .from("notifications")
    .update({ read: true })
    .eq("id", notificationId);
}
