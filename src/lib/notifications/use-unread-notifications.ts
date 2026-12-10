"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/toast";

interface NotificationRow {
  id: string;
  user_id: string;
  title: string;
  read: boolean;
  link: string | null;
}

export interface UnreadCounts {
  /** All unread notifications. */
  total: number;
  /** Unread chat notifications, i.e. chats with unread messages. */
  messages: number;
}

const NONE: UnreadCounts = { total: 0, messages: 0 };

const CHANGED_EVENT = "siqride:notifications-changed";

/**
 * Call after marking notifications read: the badges recount at once instead of
 * waiting for Realtime, which can take several seconds.
 */
export function notificationsChanged() {
  window.dispatchEvent(new Event(CHANGED_EVENT));
}

/**
 * Live unread-notification counts for the signed-in user, with a toast when a
 * new notification arrives (or a chat notification is bumped by a new message).
 * Pass null for guests: nothing is fetched.
 */
export function useUnreadNotifications(userId: string | null): UnreadCounts {
  const [counts, setCounts] = useState<UnreadCounts>(NONE);
  const { toast } = useToast();
  const pathname = usePathname();

  // Read the latest values inside the realtime callback without resubscribing.
  const pathnameRef = useRef(pathname);
  const toastRef = useRef(toast);
  const refreshRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    pathnameRef.current = pathname;
    toastRef.current = toast;
  });

  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    let cancelled = false;

    async function refresh() {
      // Filter by user_id: admins can read everyone's notifications.
      const unread = () =>
        supabase
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .eq("read", false);
      // Chat notifications: one per chat with unread messages (see 00009).
      const [all, chats] = await Promise.all([
        unread(),
        unread().like("link", "%/messages/%"),
      ]);
      if (!cancelled) setCounts({ total: all.count ?? 0, messages: chats.count ?? 0 });
    }

    refresh();

    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        (payload) => {
          refresh();
          const n = payload.new as NotificationRow | undefined;
          const isNew = payload.eventType === "INSERT" || payload.eventType === "UPDATE";
          // No toast for marking read, or for a chat you're already looking at.
          if (isNew && n && !n.read && n.link !== pathnameRef.current) {
            toastRef.current(n.title, "info");
          }
        }
      )
      .subscribe();

    // Realtime misses events while a phone sleeps or the tab is in the
    // background (and never sends deletes here), so recount when the app is
    // looked at again.
    function onVisible() {
      if (document.visibilityState === "visible") refresh();
    }
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener(CHANGED_EVENT, refresh);
    refreshRef.current = refresh;

    return () => {
      cancelled = true;
      refreshRef.current = null;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener(CHANGED_EVENT, refresh);
      supabase.removeChannel(channel);
    };
  }, [userId]);

  // Recount on every page change too (cheap: a HEAD count query).
  useEffect(() => {
    refreshRef.current?.();
  }, [pathname]);

  return userId ? counts : NONE;
}
