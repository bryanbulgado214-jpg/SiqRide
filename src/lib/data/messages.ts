"use server";

import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";

export interface ConversationWithPeer {
  id: string;
  booking_id: string | null;
  tuktuk_request_id: string | null;
  renter_id: string;
  owner_driver_id: string;
  created_at: string;
  peer: { full_name: string; avatar_url: string | null };
  last_message: { body: string; created_at: string } | null;
}

type ConversationRow = Omit<ConversationWithPeer, "peer" | "last_message"> & {
  renter: unknown;
  owner_driver: unknown;
};

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

export async function getConversations(): Promise<ConversationWithPeer[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("conversations")
    .select(
      `
      *,
      renter:profiles!conversations_renter_id_fkey(full_name, avatar_url),
      owner_driver:profiles!conversations_owner_driver_id_fkey(full_name, avatar_url)
    `
    )
    .or(`renter_id.eq.${user.id},owner_driver_id.eq.${user.id}`)
    .order("created_at", { ascending: false });

  if (error || !data) return [];
  // The Supabase client has no generated Database types yet, so rows are untyped.
  const rows = data as ConversationRow[];

  // Fetch last message for each conversation
  const convIds = rows.map((c) => c.id);
  const { data: messages } = await supabase
    .from("messages")
    .select("conversation_id, body, created_at")
    .in("conversation_id", convIds)
    .order("created_at", { ascending: false });

  const lastMessageMap = new Map<string, { body: string; created_at: string }>();
  (messages as Pick<Message, "conversation_id" | "body" | "created_at">[] | null)?.forEach((m) => {
    if (!lastMessageMap.has(m.conversation_id)) {
      lastMessageMap.set(m.conversation_id, {
        body: m.body,
        created_at: m.created_at,
      });
    }
  });

  return rows.map((c) => {
    const isRenter = c.renter_id === user.id;
    const peer = isRenter
      ? (c.owner_driver as ConversationWithPeer["peer"])
      : (c.renter as ConversationWithPeer["peer"]);

    return {
      id: c.id,
      booking_id: c.booking_id,
      tuktuk_request_id: c.tuktuk_request_id,
      renter_id: c.renter_id,
      owner_driver_id: c.owner_driver_id,
      created_at: c.created_at,
      peer,
      last_message: lastMessageMap.get(c.id) ?? null,
    };
  });
}

export async function getMessages(conversationId: string): Promise<{
  messages: Message[];
  peer: { full_name: string; avatar_url: string | null };
  currentUserId: string;
} | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  // Verify user is part of the conversation
  const { data: conv } = await supabase
    .from("conversations")
    .select(
      `
      *,
      renter:profiles!conversations_renter_id_fkey(full_name, avatar_url),
      owner_driver:profiles!conversations_owner_driver_id_fkey(full_name, avatar_url)
    `
    )
    .eq("id", conversationId)
    .single();

  if (!conv) return null;
  if (conv.renter_id !== user.id && conv.owner_driver_id !== user.id) {
    return null;
  }

  const isRenter = conv.renter_id === user.id;
  const peer = isRenter
    ? (conv.owner_driver as ConversationWithPeer["peer"])
    : (conv.renter as ConversationWithPeer["peer"]);

  const { data: msgs } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });

  return {
    messages: (msgs as Message[]) ?? [],
    peer,
    currentUserId: user.id,
  };
}

export async function sendMessage(conversationId: string, body: string) {
  if (!isSupabaseConfigured()) return { error: "Supabase not configured" };
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  // Verify user is part of conversation
  const { data: conv } = await supabase
    .from("conversations")
    .select("id, renter_id, owner_driver_id")
    .eq("id", conversationId)
    .single();

  if (!conv) return { error: "Conversation not found." };
  if (conv.renter_id !== user.id && conv.owner_driver_id !== user.id) {
    return { error: "Not your conversation." };
  }

  const { error } = await supabase.from("messages").insert({
    conversation_id: conversationId,
    sender_id: user.id,
    body,
  });

  if (error) return { error: error.message };
  return {};
}
