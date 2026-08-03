import { TopBar, Card, StatusBadge, EmptyState } from "@/components/ui";
import { IconCalendar } from "@/components/icons";
import { getAllBookings } from "@/lib/data/admin";

export default async function AdminBookingsPage() {
  const bookings = await getAllBookings();

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="All Bookings" back />
      <div className="px-4 py-4 space-y-3">
        {bookings.length === 0 ? (
          <EmptyState
            icon={<IconCalendar size={40} />}
            title="No bookings to display"
            description="All platform bookings will be listed here."
          />
        ) : (
          bookings.map((b: any) => (
            <Card key={b.id} className="mb-3">
              <div className="flex items-start justify-between mb-2">
                <div>
                  <h3 className="font-semibold text-ink text-sm">
                    {b.vehicle?.make} {b.vehicle?.model}
                  </h3>
                  <p className="text-xs text-muted">
                    Renter: {b.renter?.full_name} · Owner:{" "}
                    {b.owner?.full_name}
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
                <span className="font-bold text-teal">
                  ₱{Number(b.total_amount).toLocaleString()}
                </span>
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
