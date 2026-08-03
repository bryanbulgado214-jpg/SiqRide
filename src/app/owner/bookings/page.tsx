import Link from "next/link";
import { TopBar, Card, StatusBadge, EmptyState } from "@/components/ui";
import { IconCalendar } from "@/components/icons";
import { getOwnerBookings } from "@/lib/data/owner";

export default async function OwnerBookingsPage() {
  const bookings = await getOwnerBookings();

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="My Bookings" back />
      <div className="px-4 py-4 space-y-3">
        {bookings.length === 0 ? (
          <EmptyState
            icon={<IconCalendar size={40} />}
            title="No bookings yet"
            description="Accepted booking requests will appear here."
          />
        ) : (
          bookings.map((b) => (
            <Link key={b.id} href={`/owner/bookings/${b.id}`}>
              <Card className="mb-3">
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <h3 className="font-semibold text-ink text-sm">
                      {b.renter?.full_name}
                    </h3>
                    <p className="text-xs text-muted mt-0.5">
                      {b.vehicle?.make} {b.vehicle?.model}
                    </p>
                  </div>
                  <StatusBadge status={b.status} />
                </div>
                <div className="flex items-center gap-4 text-xs text-muted">
                  <span>
                    {new Date(b.pickup_date).toLocaleDateString("en-PH", {
                      month: "short",
                      day: "numeric",
                    })}{" "}
                    –{" "}
                    {new Date(b.return_date).toLocaleDateString("en-PH", {
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                  <span>{b.duration_days}d</span>
                </div>
                <div className="mt-2">
                  <span className="font-bold text-teal text-sm">
                    ₱{b.total_amount.toLocaleString()}
                  </span>
                </div>
              </Card>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
