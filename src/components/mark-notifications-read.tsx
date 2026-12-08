"use client";

import { useEffect } from "react";
import { markAllNotificationsRead } from "@/lib/data/notifications";
import { notificationsChanged } from "@/lib/notifications/use-unread-notifications";

/**
 * Put on a notifications page: marks everything read once it has been shown.
 * The page still highlights what was unread on this visit (it was rendered
 * before this runs), and the badge recounts right after.
 * exceptMessages: for roles with a Messages tab, chat notifications stay
 * unread (and keep the Messages badge) until the chat is opened.
 */
export function MarkNotificationsRead({ exceptMessages = false }: { exceptMessages?: boolean }) {
  useEffect(() => {
    markAllNotificationsRead({ exceptMessages }).then(notificationsChanged);
  }, [exceptMessages]);
  return null;
}
