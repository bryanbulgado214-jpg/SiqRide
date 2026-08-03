import {
  TopBar,
  Card,
  EmptyState,
  Avatar,
  Countdown,
  Badge,
} from "@/components/ui";
import { IconTuktuk, IconClock, IconMapPin } from "@/components/icons";
import { getDriverTuktukRequests } from "@/lib/data/tuktuk";
import { TuktukActions } from "./actions";

export default async function TuktukRequestsPage() {
  const requests = await getDriverTuktukRequests();

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Tuktuk Requests" back />
      <div className="px-4 py-4 space-y-3">
        {requests.length === 0 ? (
          <EmptyState
            icon={<IconTuktuk size={40} />}
            title="No tuktuk requests"
            description="Incoming ride requests will appear here."
          />
        ) : (
          requests.map((r) => (
            <Card key={r.id}>
              <div className="flex items-start gap-3 mb-3">
                <Avatar
                  name={r.renter?.full_name ?? "Renter"}
                  src={r.renter?.avatar_url}
                  size="sm"
                />
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-ink">
                      {r.renter?.full_name}
                    </p>
                    <Badge tone="amber">New</Badge>
                  </div>
                  <p className="text-xs text-muted mt-0.5">
                    {r.passengers} passenger{r.passengers !== 1 ? "s" : ""}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5 mb-3">
                <div className="flex items-center gap-2 text-sm">
                  <IconMapPin size={14} className="text-teal shrink-0" />
                  <span className="text-ink">{r.pickup_location}</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <IconMapPin size={14} className="text-muted shrink-0" />
                  <span className="text-muted">{r.dropoff_location}</span>
                </div>
              </div>

              <div className="flex items-center gap-4 text-xs text-muted mb-3">
                <span>
                  {new Date(r.ride_date).toLocaleDateString("en-PH", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </span>
                <span>{r.ride_time}</span>
              </div>

              <div className="flex items-center gap-2 text-xs text-amber-600 mb-3">
                <IconClock size={14} />
                <span>Respond within</span>
                <Countdown
                  expiresAt={r.request_expires_at}
                  className="text-xs"
                />
              </div>

              <TuktukActions requestId={r.id} />
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
