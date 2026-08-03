import Link from "next/link";
import { TopBar, Card, Avatar, EmptyState } from "@/components/ui";
import { IconMessage } from "@/components/icons";
import { getConversations } from "@/lib/data/messages";

export default async function OwnerMessagesPage() {
  const conversations = await getConversations();

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Messages" />
      <div className="px-4 py-4 space-y-2">
        {conversations.length === 0 ? (
          <EmptyState
            icon={<IconMessage size={40} />}
            title="No messages yet"
            description="Conversations with renters will appear here after payment confirmation."
          />
        ) : (
          conversations.map((c) => (
            <Link key={c.id} href={`/owner/messages/${c.id}`}>
              <Card className="mb-2">
                <div className="flex items-center gap-3">
                  <Avatar
                    name={c.peer.full_name}
                    src={c.peer.avatar_url}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-ink">
                      {c.peer.full_name}
                    </p>
                    {c.last_message ? (
                      <p className="text-xs text-muted truncate">
                        {c.last_message.body}
                      </p>
                    ) : (
                      <p className="text-xs text-muted">No messages yet</p>
                    )}
                  </div>
                  {c.last_message && (
                    <span className="text-[10px] text-muted shrink-0">
                      {new Date(c.last_message.created_at).toLocaleDateString(
                        "en-PH",
                        { month: "short", day: "numeric" }
                      )}
                    </span>
                  )}
                </div>
              </Card>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
