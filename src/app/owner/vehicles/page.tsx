import Link from "next/link";
import {
  TopBar,
  Card,
  StatusBadge,
  Button,
  EmptyState,
  VehicleImg,
} from "@/components/ui";
import { IconPlus, IconCar } from "@/components/icons";
import { getOwnerVehicles } from "@/lib/data/owner";

export default async function OwnerVehiclesPage() {
  const vehicles = await getOwnerVehicles();

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar
        title="My Vehicles"
        action={
          <Link href="/owner/vehicles/new">
            <button className="p-1 text-teal">
              <IconPlus size={22} />
            </button>
          </Link>
        }
      />
      <div className="px-4 py-4 space-y-3">
        {vehicles.length === 0 ? (
          <EmptyState
            icon={<IconCar size={40} />}
            title="No vehicles yet"
            description="Add your first vehicle to start receiving bookings."
            action={
              <Link href="/owner/vehicles/new">
                <Button>Add Vehicle</Button>
              </Link>
            }
          />
        ) : (
          vehicles.map((v) => (
            <Card key={v.id} padding={false} className="overflow-hidden">
              <div className="h-36">
                <VehicleImg
                  src={v.photos[0]?.photo_url ?? null}
                  alt={`${v.make} ${v.model}`}
                />
              </div>
              <div className="p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-semibold text-ink">
                      {v.make} {v.model}
                    </h3>
                    <p className="text-xs text-muted mt-0.5">{v.location}</p>
                  </div>
                  <StatusBadge status={v.status} />
                </div>
                <div className="flex items-center justify-between mt-3">
                  <p className="text-teal font-bold">
                    ₱{v.daily_rate.toLocaleString()}
                    <span className="text-xs font-normal text-muted">/day</span>
                  </p>
                  <div className="flex gap-1">
                    <Link href={`/owner/vehicles/${v.id}/availability`}>
                      <Button variant="ghost" className="text-xs px-3 py-1.5">
                        Availability
                      </Button>
                    </Link>
                    <Link href={`/owner/vehicles/${v.id}/edit`}>
                      <Button variant="ghost" className="text-xs px-3 py-1.5">
                        Edit
                      </Button>
                    </Link>
                  </div>
                </div>
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
