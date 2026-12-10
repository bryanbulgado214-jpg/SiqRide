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
import { vehiclePlace } from "@/lib/siquijor";
import { getMyApplication } from "@/lib/data/owner-application";

export default async function OwnerVehiclesPage() {
  const [vehicles, me] = await Promise.all([getOwnerVehicles(), getMyApplication()]);
  const business = me?.application?.account_type === "business" ? me.application.business_name : null;
  const papersDue = vehicles.filter((v) => v.papers_due_at && v.status !== "rejected");
  const count = (...statuses: string[]) => vehicles.filter((v) => statuses.includes(v.status)).length;
  const fleet = [
    { label: "Live", value: count("approved") },
    { label: "In review", value: count("pending_approval") },
    { label: "To fix", value: count("rejected", "draft") },
    { label: "Paused", value: count("inactive", "unavailable") },
  ];

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar
        title={business ? "My Fleet" : "My Vehicles"}
        action={
          <Link href="/owner/vehicles/new">
            <button className="p-1 text-teal">
              <IconPlus size={22} />
            </button>
          </Link>
        }
      />
      <div className="px-4 py-4 space-y-3">
        {vehicles.length > 0 && (
          <Card>
            {business && <p className="text-sm font-semibold text-ink mb-2">{business}</p>}
            <div className="grid grid-cols-4 text-center">
              {fleet.map((f) => (
                <div key={f.label}>
                  <p className="text-lg font-bold text-ink">{f.value}</p>
                  <p className="text-[11px] text-muted">{f.label}</p>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted mt-3">
              Each vehicle is checked on its own, with its CR and OR. Adding several of the same model? Use
              &ldquo;Add another&rdquo; to copy the details.
            </p>
          </Card>
        )}
        {papersDue.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
            <p className="text-sm font-semibold text-amber-800">
              Add the CR and OR for {papersDue.length === 1 ? "1 listing" : `${papersDue.length} listings`}
            </p>
            <p className="text-sm text-amber-700 mt-0.5">
              SiqRide now checks the papers of every vehicle. Add photos of the CR and latest OR on each
              listing&rsquo;s Edit page by {dueDate(papersDue.map((v) => v.papers_due_at!).sort()[0])}, or it will be
              hidden from search until you do. We check them before it goes live again.
            </p>
          </div>
        )}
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
                    <p className="text-xs text-muted mt-0.5">{vehiclePlace(v)}</p>
                  </div>
                  <StatusBadge status={v.status} />
                </div>
                <p className="text-xs text-muted mt-1">Plate {v.plate_number}</p>
                {v.papers_due_at && v.status !== "rejected" && (
                  <p className="text-xs text-amber-800 bg-amber-50 rounded-lg px-3 py-2 mt-2">
                    Add the CR and OR by {dueDate(v.papers_due_at)} to stay in search.
                  </p>
                )}
                {v.status === "rejected" && v.admin_notes && (
                  <p className="text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2 mt-2">
                    To fix: {v.admin_notes}
                  </p>
                )}
                <div className="flex items-center justify-between mt-3">
                  <p className="text-teal font-bold">
                    ₱{v.daily_rate.toLocaleString()}
                    <span className="text-xs font-normal text-muted">/day</span>
                  </p>
                  <div className="flex gap-1">
                    <Link href={`/owner/vehicles/new?copy=${v.id}`}>
                      <Button variant="ghost" className="text-xs px-3 py-1.5">
                        Add another
                      </Button>
                    </Link>
                    <Link href={`/owner/vehicles/${v.id}/availability`}>
                      <Button variant="ghost" className="text-xs px-3 py-1.5">
                        Availability
                      </Button>
                    </Link>
                    <Link href={`/owner/vehicles/${v.id}/edit`}>
                      <Button variant="ghost" className="text-xs px-3 py-1.5">
                        {v.status === "rejected" ? "Fix" : "Edit"}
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

function dueDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" });
}
