import Link from "next/link";
import { TopBar, Card, Badge, VehicleImg, EmptyState } from "@/components/ui";
import { IconMapPin, IconStar, IconSearch } from "@/components/icons";
import { searchVehicles } from "@/lib/data/vehicles";

interface Props {
  searchParams: Promise<{
    location?: string;
    type?: string;
    pickup?: string;
    return?: string;
  }>;
}

export default async function SearchResultsPage({ searchParams }: Props) {
  const params = await searchParams;

  const vehicles = await searchVehicles({
    location: params.location,
    type: params.type,
    pickupDate: params.pickup,
    returnDate: params.return,
  });

  const queryString = new URLSearchParams();
  if (params.pickup) queryString.set("pickup", params.pickup);
  if (params.return) queryString.set("return", params.return);
  const dateParams = queryString.toString();

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title={`${vehicles.length} Results`} back />
      <div className="px-4 py-4 space-y-3">
        {vehicles.length === 0 ? (
          <EmptyState
            icon={<IconSearch size={40} />}
            title="No vehicles found"
            description="Try adjusting your search filters or location."
          />
        ) : (
          vehicles.map((v) => (
            <Link
              key={v.id}
              href={`/renter/vehicles/${v.id}${dateParams ? `?${dateParams}` : ""}`}
            >
              <Card padding={false} className="overflow-hidden mb-3">
                <div className="h-40">
                  <VehicleImg
                    src={v.photos[0]?.photo_url ?? null}
                    alt={`${v.make} ${v.model}`}
                  />
                </div>
                <div className="p-4 space-y-2">
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-semibold text-ink">
                        {v.make} {v.model}
                      </h3>
                      <div className="flex items-center gap-1 text-xs text-muted mt-0.5">
                        <IconMapPin size={12} />
                        {v.location}
                      </div>
                    </div>
                    <Badge tone="green">Available</Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1">
                      {v.avg_vehicle_rating !== null ? (
                        <>
                          <IconStar
                            size={14}
                            className="text-gold fill-gold"
                          />
                          <span className="text-sm font-medium">
                            {v.avg_vehicle_rating}
                          </span>
                          <span className="text-xs text-muted">
                            ({v.review_count})
                          </span>
                        </>
                      ) : (
                        <span className="text-xs text-muted">No reviews</span>
                      )}
                    </div>
                    <p className="text-teal font-bold">
                      ₱{v.daily_rate.toLocaleString()}
                      <span className="text-xs font-normal text-muted">
                        /day
                      </span>
                    </p>
                  </div>
                </div>
              </Card>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
