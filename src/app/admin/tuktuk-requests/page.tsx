import { TopBar, Card, StatusBadge, EmptyState } from "@/components/ui";
import { IconTuktuk, IconMapPin } from "@/components/icons";
import { getAllTuktukRequests } from "@/lib/data/admin";
import { RIDE_LABELS } from "@/lib/ride-status";

export default async function AdminTuktukRequestsPage() {
  const requests = await getAllTuktukRequests();

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Tuktuk Requests" back />
      <div className="px-4 py-4 space-y-3">
        {requests.length === 0 ? (
          <EmptyState
            icon={<IconTuktuk size={40} />}
            title="No tuktuk requests"
            description="All platform tuktuk requests will be listed here."
          />
        ) : (
          requests.map((r: any) => (
            <Card key={r.id} className="mb-3">
              <div className="flex items-start justify-between mb-2">
                <div>
                  <p className="text-sm font-medium text-ink">
                    {r.renter?.full_name}
                  </p>
                  {r.driver && (
                    <p className="text-xs text-muted">
                      Driver: {r.driver.full_name}
                    </p>
                  )}
                </div>
                <StatusBadge status={r.status} label={RIDE_LABELS[r.status]} />
              </div>
              <div className="space-y-1 mb-2">
                <div className="flex items-center gap-1 text-xs">
                  <IconMapPin size={12} className="text-teal" />
                  <span className="text-ink">{r.pickup_location}</span>
                </div>
                <div className="flex items-center gap-1 text-xs">
                  <IconMapPin size={12} className="text-muted" />
                  <span className="text-muted">{r.dropoff_location}</span>
                </div>
              </div>
              <div className="flex items-center gap-4 text-xs text-muted">
                <span>
                  {new Date(r.ride_date).toLocaleDateString("en-PH", {
                    month: "short",
                    day: "numeric",
                  })}
                </span>
                <span>{r.ride_time}</span>
                {r.total_amount && (
                  <span className="font-bold text-teal">
                    ₱{Number(r.total_amount).toLocaleString()}
                  </span>
                )}
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
