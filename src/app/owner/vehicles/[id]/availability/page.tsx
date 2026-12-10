import { notFound } from "next/navigation";
import Link from "next/link";
import { TopBar, Card, SectionTitle, StatusBadge } from "@/components/ui";
import { getVehicleAvailability } from "@/lib/data/availability";
import { dateRange, dayBefore, manilaToday } from "@/lib/format-dates";
import { BlockDatesForm, RemoveBlockButton } from "./block-form";

const REASON: Record<string, string> = {
  personal: "Personal use",
  maintenance: "Maintenance / repairs",
  walk_in: "Walk-in customer",
  other: "Other",
};

interface Props {
  params: Promise<{ id: string }>;
}

export default async function VehicleAvailabilityPage({ params }: Props) {
  const { id } = await params;
  const { vehicle, blocks, bookings } = await getVehicleAvailability(id);
  if (!vehicle) notFound();

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Availability" back />
      <div className="px-4 py-4 space-y-4">
        <p className="text-sm text-muted">
          Block the days your {vehicle.make} {vehicle.model} isn&apos;t available on SiqRide. Renters can&apos;t book
          those days and don&apos;t see why.
        </p>

        <BlockDatesForm vehicleId={vehicle.id} today={manilaToday()} />

        <div>
          <SectionTitle title="Blocked" />
          {blocks.length === 0 ? (
            <p className="text-sm text-muted">No blocked days.</p>
          ) : (
            <div className="space-y-2">
              {blocks.map((b) => (
                <Card key={b.id}>
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-ink">{dateRange(b.start_date, b.end_date)}</p>
                      <p className="text-xs text-muted">
                        {REASON[b.reason]}
                        {b.note && ` · ${b.note}`}
                      </p>
                    </div>
                    <RemoveBlockButton blockId={b.id} />
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>

        <div>
          <SectionTitle title="Booked on SiqRide" />
          {bookings.length === 0 ? (
            <p className="text-sm text-muted">No upcoming bookings.</p>
          ) : (
            <div className="space-y-2">
              {bookings.map((b) => (
                <Link key={b.id} href={`/owner/bookings/${b.id}`} className="block">
                  <Card>
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-semibold text-ink">{dateRange(b.pickup_date, dayBefore(b.return_date))}</p>
                      <StatusBadge status={b.status} />
                    </div>
                    <p className="text-xs text-muted mt-1">Returned on {dateRange(b.return_date, b.return_date)}</p>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </div>

        <p className="text-xs text-muted">
          Renting to someone who found you through SiqRide? Keep it in the app (including extra days) so you&apos;re
          both covered. Blocking the days of a cancelled booking, or the days right after a rental, is reviewed by
          SiqRide.
        </p>
      </div>
    </div>
  );
}
