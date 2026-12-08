"use client";

import { useState, useEffect, useRef } from "react";
import { TopBar, Avatar } from "@/components/ui";
import { getMessages, sendMessage, Message } from "@/lib/data/messages";
import { markConversationNotificationsRead } from "@/lib/data/notifications";
import { notificationsChanged } from "@/lib/notifications/use-unread-notifications";
import { createClient } from "@/lib/supabase/client";

interface Props {
  conversationId: string;
}

export function MessageThread({ conversationId }: Props) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [peer, setPeer] = useState<{
    full_name: string;
    avatar_url: string | null;
  } | null>(null);
  const [currentUserId, setCurrentUserId] = useState("");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getMessages(conversationId).then((data) => {
      if (data) {
        setMessages(data.messages);
        setPeer(data.peer);
        setCurrentUserId(data.currentUserId);
      }
    });
  }, [conversationId]);

  // Opening the chat clears its "New message" notification.
  useEffect(() => {
    markConversationNotificationsRead(conversationId).then(notificationsChanged);
  }, [conversationId]);

  // Live: show new messages without reloading (Realtime applies the messages RLS).
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`messages:${conversationId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` },
        (payload) => {
          const m = payload.new as Message;
          setMessages((prev) => (prev.some((p) => p.id === m.id) ? prev : [...prev, m]));
          // Seen here, so it should not stay unread in Alerts.
          markConversationNotificationsRead(conversationId).then(notificationsChanged);
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim()) return;

    setSending(true);
    const result = await sendMessage(conversationId, input.trim());

    if (!result.error) {
      setInput("");
      // Refresh messages
      const data = await getMessages(conversationId);
      if (data) setMessages(data.messages);
    }
    setSending(false);
  }

  return (
    <div className="max-w-[430px] mx-auto flex flex-col h-dvh">
      <TopBar title={peer?.full_name ?? "Messages"} back />

      <div className="flex-1 px-4 py-4 space-y-3 overflow-y-auto">
        {messages.length === 0 && (
          <p className="text-center text-sm text-muted py-8">
            No messages yet. Start the conversation!
          </p>
        )}
        {messages.map((m) => {
          const isMine = m.sender_id === currentUserId;
          return isMine ? (
            <div key={m.id} className="flex justify-end">
              <div className="bg-teal text-white rounded-2xl rounded-tr-sm p-3 max-w-[75%]">
                <p className="text-sm">{m.body}</p>
                <p className="text-[10px] text-white/60 mt-1">
                  {new Date(m.created_at).toLocaleTimeString("en-PH", {
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </p>
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex gap-2">
              <Avatar
                name={peer?.full_name ?? "User"}
                src={peer?.avatar_url}
                size="sm"
              />
              <div className="bg-white rounded-2xl rounded-tl-sm p-3 shadow-soft max-w-[75%]">
                <p className="text-sm text-ink">{m.body}</p>
                <p className="text-[10px] text-muted mt-1">
                  {new Date(m.created_at).toLocaleTimeString("en-PH", {
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-brown/5 px-4 py-3 bg-white">
        <form onSubmit={handleSend} className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type a message..."
            className="flex-1 bg-sand rounded-xl px-4 py-2.5 text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-teal/20"
            disabled={sending}
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="bg-teal text-white px-4 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-40"
          >
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
