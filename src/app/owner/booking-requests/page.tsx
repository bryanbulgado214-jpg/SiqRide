import Link from "next/link";
import {
  TopBar,
  Card,
  Badge,
  EmptyState,
  Countdown,
  Avatar,
} from "@/components/ui";
import { IconCalendar, IconClock } from "@/components/icons";
import { getOwnerBookingRequests } from "@/lib/data/owner";

export default async function BookingRequestsPage() {
  const requests = await getOwnerBookingRequests();

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Booking Requests" back />
      <div className="px-4 py-4 space-y-3">
        {requests.length === 0 ? (
          <EmptyState
            icon={<IconCalendar size={40} />}
            title="No pending requests"
            description="New booking requests will appear here."
          />
        ) : (
          requests.map((r) => (
            <Link key={r.id} href={`/owner/bookings/${r.id}`}>
              <Card className="mb-3">
                <div className="flex items-start gap-3 mb-3">
                  <Avatar
                    name={r.renter?.full_name ?? "Renter"}
                    src={r.renter?.avatar_url}
                    size="sm"
                  />
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-ink text-sm">
                        {r.renter?.full_name}
                      </h3>
                      <Badge tone="amber">New Request</Badge>
                    </div>
                    <p className="text-xs text-muted mt-0.5">
                      {r.vehicle?.make} {r.vehicle?.model}
                    </p>
                  </div>
                </div>
                <div className="space-y-1.5 text-sm mb-3">
                  <div className="flex justify-between">
                    <span className="text-muted">Pick-up</span>
                    <span className="text-ink">
                      {new Date(r.pickup_date).toLocaleDateString("en-PH", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Return</span>
                    <span className="text-ink">
                      {new Date(r.return_date).toLocaleDateString("en-PH", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Duration</span>
                    <span className="text-ink">
                      {r.duration_days} day{r.duration_days !== 1 ? "s" : ""}
                    </span>
                  </div>
                  <div className="flex justify-between font-medium">
                    <span className="text-ink">Total</span>
                    <span className="text-teal">
                      ₱{r.total_amount.toLocaleString()}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs text-amber-600">
                  <IconClock size={14} />
                  <span>Respond within</span>
                  <Countdown
                    expiresAt={r.request_expires_at}
                    className="text-xs"
                  />
                </div>
              </Card>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
