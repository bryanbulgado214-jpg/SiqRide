import { TopBar, Card, EmptyState, Avatar, Countdown, Badge, StatusBadge, SectionTitle } from "@/components/ui";
import { IconTuktuk, IconClock, IconMapPin } from "@/components/icons";
import { getDriverTuktukRequests, TuktukRequest } from "@/lib/data/tuktuk";
import { manilaToday } from "@/lib/format-dates";
import { RIDE_LABELS, rideWhen } from "@/lib/ride-status";
import { TuktukActions } from "./actions";
import { RidePayment } from "./ride-payment";

function Route({ r }: { r: TuktukRequest }) {
  return (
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
  );
}

function Passenger({ r, badge }: { r: TuktukRequest; badge: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 mb-3">
      <Avatar name={r.renter?.full_name ?? "Passenger"} src={r.renter?.avatar_url} size="sm" />
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium text-ink truncate">{r.renter?.full_name ?? "Passenger"}</p>
          {badge}
        </div>
        <p className="text-xs text-muted mt-0.5">
          {rideWhen(r.ride_date, r.ride_time)} · {r.passengers} passenger{r.passengers !== 1 ? "s" : ""}
        </p>
      </div>
    </div>
  );
}

export default async function TuktukRequestsPage() {
  const { open, mine } = await getDriverTuktukRequests();
  const today = manilaToday();
  const upcoming = mine.filter((r) => r.status === "accepted_awaiting_payment");
  const past = mine.filter((r) => r.status !== "accepted_awaiting_payment").slice(0, 10);

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Tuktuk Requests" back />
      <div className="px-4 py-4 space-y-3">
        {upcoming.length > 0 && (
          <>
            <SectionTitle title="Your rides" />
            {upcoming.map((r) => (
              <Card key={r.id}>
                <Passenger r={r} badge={<StatusBadge status={r.status} label={RIDE_LABELS[r.status]} />} />
                <Route r={r} />
                {r.renter?.phone && (
                  <a href={`tel:${r.renter.phone}`} className="block text-sm text-teal font-medium mb-3">
                    Call {r.renter.full_name.split(" ")[0]}: {r.renter.phone}
                  </a>
                )}
                <RidePayment rideId={r.id} fare={Number(r.total_amount)} canRecord={r.ride_date <= today} />
              </Card>
            ))}
          </>
        )}

        <SectionTitle title="New requests" />
        {open.length === 0 ? (
          <EmptyState
            icon={<IconTuktuk size={40} />}
            title="No new requests"
            description="We'll alert you when a passenger asks for a ride. The first driver to accept gets it."
          />
        ) : (
          open.map((r) => (
            <Card key={r.id}>
              <Passenger r={r} badge={<Badge tone="amber">New</Badge>} />
              <Route r={r} />
              <div className="flex items-center gap-2 text-xs text-amber-600 mb-3">
                <IconClock size={14} />
                <span>Respond within</span>
                <Countdown expiresAt={r.request_expires_at} className="text-xs" />
              </div>
              <TuktukActions requestId={r.id} />
            </Card>
          ))
        )}

        {past.length > 0 && (
          <>
            <SectionTitle title="Past rides" />
            {past.map((r) => (
              <Card key={r.id}>
                <Passenger r={r} badge={<StatusBadge status={r.status} label={RIDE_LABELS[r.status]} />} />
                <div className="flex items-center justify-between text-xs text-muted">
                  <span className="truncate">
                    {r.pickup_location} → {r.dropoff_location}
                  </span>
                  {r.total_amount && <span className="font-semibold text-ink shrink-0 ml-2">₱{Number(r.total_amount).toLocaleString()}</span>}
                </div>
                {r.status === "cancelled" && r.cancel_reason && (
                  <p className="text-xs text-muted mt-1">
                    {r.cancelled_by === "driver" ? "You cancelled" : "Passenger cancelled"}: {r.cancel_reason}
                  </p>
                )}
              </Card>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
