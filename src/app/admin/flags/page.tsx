import { TopBar, Card, Badge, EmptyState, SectionTitle } from "@/components/ui";
import { IconShield } from "@/components/icons";
import { getBookingFlags, type BookingFlag, type FlagKind } from "@/lib/data/admin-flags";
import { ResolveFlagButton } from "./resolve";

const KIND: Record<FlagKind, { label: string; tone: "red" | "amber" | "blue" }> = {
  owner_no_show: { label: "Owner no-show", tone: "red" },
  renter_no_show: { label: "Renter no-show", tone: "amber" },
  pickup_not_recorded: { label: "Payment not recorded", tone: "amber" },
  returned_late: { label: "Returned late", tone: "amber" },
  rebooked_shorter: { label: "Rebooked shorter", tone: "blue" },
  cancelled_at_pickup: { label: "Cancelled at pickup", tone: "blue" },
};

const day = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-PH", { month: "short", day: "numeric" });

function FlagCard({ flag }: { flag: BookingFlag }) {
  const kind = KIND[flag.kind];
  const b = flag.booking;
  return (
    <Card>
      <div className="flex items-start justify-between gap-3 mb-2">
        <Badge tone={kind.tone}>{kind.label}</Badge>
        <span className="text-xs text-muted">
          {new Date(flag.created_at).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
        </span>
      </div>
      <p className="text-sm text-ink mb-2">{flag.details}</p>
      {b && (
        <dl className="text-xs space-y-1 mb-3">
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Booking</dt>
            <dd className="text-ink text-right">
              #{b.id.slice(0, 8)} · {b.vehicle?.make} {b.vehicle?.model} · {day(b.pickup_date)}–{day(b.return_date)} · ₱
              {Number(b.total_amount).toLocaleString()}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Owner</dt>
            <dd className="text-ink text-right">
              {flag.owner?.full_name}
              {flag.owner?.phone && ` · ${flag.owner.phone}`}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Renter</dt>
            <dd className="text-ink text-right">
              {flag.renter?.full_name}
              {flag.renter?.phone && ` · ${flag.renter.phone}`}
            </dd>
          </div>
        </dl>
      )}
      {flag.resolved_at ? (
        <p className="text-xs text-muted border-t border-brown/5 pt-2">Resolved: {flag.resolution_note}</p>
      ) : (
        <ResolveFlagButton flagId={flag.id} />
      )}
    </Card>
  );
}

export default async function AdminFlagsPage() {
  const { open, resolved, overdue } = await getBookingFlags();

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Flags" back />
      <div className="px-4 py-4 space-y-4">
        <p className="text-xs text-muted">
          No-shows, and signs that a rental happened outside the app. Contact the people involved, then resolve the
          flag with what you found. An owner with two no-shows in 90 days has their listings paused until you
          re-approve them in Vehicle Approvals.
        </p>

        <div>
          <SectionTitle title={`Open (${open.length})`} />
          <div className="space-y-3">
            {open.length === 0 ? (
              <EmptyState icon={<IconShield size={40} />} title="Nothing to review" description="New flags appear here." />
            ) : (
              open.map((f) => <FlagCard key={f.id} flag={f} />)
            )}
          </div>
        </div>

        {overdue.length > 0 && (
          <div>
            <SectionTitle title={`Overdue: no payment recorded (${overdue.length})`} />
            <p className="text-xs text-muted mb-2">
              Confirmed bookings whose return date has passed, but the owner never recorded a payment and nobody
              reported a no-show. Ask the owner what happened.
            </p>
            <div className="space-y-3">
              {overdue.map((b) => (
                <Card key={b.id}>
                  <p className="text-sm text-ink">
                    {b.vehicle?.make} {b.vehicle?.model} · {day(b.pickup_date)}–{day(b.return_date)} · ₱
                    {Number(b.total_amount).toLocaleString()}
                  </p>
                  <p className="text-xs text-muted mt-1">
                    Owner {b.owner?.full_name} · Renter {b.renter?.full_name}
                    {b.renter_pickup_confirmed_at && " · renter confirmed pickup"}
                  </p>
                </Card>
              ))}
            </div>
          </div>
        )}

        {resolved.length > 0 && (
          <div>
            <SectionTitle title="Recently resolved" />
            <div className="space-y-3">
              {resolved.map((f) => (
                <FlagCard key={f.id} flag={f} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
