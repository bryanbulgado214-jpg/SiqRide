import Link from "next/link";
import { Card, Badge, VehicleImg } from "@/components/ui";
import { IconMapPin, IconStar } from "@/components/icons";
import { vehiclePlace } from "@/lib/siquijor";
import type { VehicleWithOwner } from "@/lib/data/vehicles";

interface Props {
  v: VehicleWithOwner;
  /** Days in the searched stay, for the total */
  days: number | null;
  /** "pickup=…&return=…", passed on to the vehicle page */
  dateParams: string;
}

/** A vehicle in the search results (list and map views). */
export function ResultCard({ v, days, dateParams }: Props) {
  return (
    <Link href={`/renter/vehicles/${v.id}${dateParams ? `?${dateParams}` : ""}`} className="block">
      <Card padding={false} className="overflow-hidden mb-3">
        <div className="h-40">
          <VehicleImg src={v.photos[0]?.photo_url ?? null} alt={`${v.make} ${v.model}`} />
        </div>
        <div className="p-4 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="font-semibold text-ink">
                {v.make} {v.model}
              </h3>
              <div className="flex items-center gap-1 text-xs text-muted mt-0.5">
                <IconMapPin size={12} className="shrink-0" />
                <span className="truncate">{vehiclePlace(v)}</span>
              </div>
              {v.owner?.business_name && <p className="text-xs text-muted mt-0.5">{v.owner.business_name}</p>}
            </div>
            <Badge tone="green">{days ? "Free on your dates" : "Available"}</Badge>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              {v.avg_vehicle_rating !== null ? (
                <>
                  <IconStar size={14} className="text-gold fill-gold" />
                  <span className="text-sm font-medium">{v.avg_vehicle_rating}</span>
                  <span className="text-xs text-muted">({v.review_count})</span>
                </>
              ) : (
                <span className="text-xs text-muted">No reviews</span>
              )}
            </div>
            <div className="text-right">
              <p className="text-teal font-bold">
                ₱{v.daily_rate.toLocaleString()}
                <span className="text-xs font-normal text-muted">/day</span>
              </p>
              {days && (
                <p className="text-xs text-muted">
                  ₱{(v.daily_rate * days).toLocaleString()} for {days} day{days === 1 ? "" : "s"}
                </p>
              )}
            </div>
          </div>
        </div>
      </Card>
    </Link>
  );
}
