import Link from "next/link";
import { TopBar, Card, EmptyState } from "@/components/ui";
import { IconBell } from "@/components/icons";
import { getUserNotifications } from "@/lib/data/notifications";
import { MarkNotificationsRead } from "@/components/mark-notifications-read";

export default async function OwnerNotificationsPage() {
  const notifications = await getUserNotifications();

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Notifications" back />
      <MarkNotificationsRead exceptMessages />
      <div className="px-4 py-4 space-y-2">
        {notifications.length === 0 ? (
          <EmptyState
            icon={<IconBell size={40} />}
            title="No notifications"
            description="You'll be notified about new requests, bookings, and payments."
          />
        ) : (
          notifications.map((n) => {
            const content = (
              <Card
                key={n.id}
                className={`mb-2 ${!n.read ? "border-l-4 border-l-teal" : ""}`}
              >
                <h3 className="text-sm font-semibold text-ink">{n.title}</h3>
                <p className="text-xs text-muted mt-0.5">{n.body}</p>
                <p className="text-[10px] text-muted mt-1">
                  {new Date(n.created_at).toLocaleDateString("en-PH", {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </p>
              </Card>
            );
            return n.link ? (
              <Link key={n.id} href={n.link}>
                {content}
              </Link>
            ) : (
              <div key={n.id}>{content}</div>
            );
          })
        )}
      </div>
    </div>
  );
}
