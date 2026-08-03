"use client";

import { useParams } from "next/navigation";
import { MessageThread } from "@/components/message-thread";

export default function RenterMessageThreadPage() {
  const params = useParams();
  return <MessageThread conversationId={params.id as string} />;
}
