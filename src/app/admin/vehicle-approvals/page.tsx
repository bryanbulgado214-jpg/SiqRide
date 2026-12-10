import { TopBar, Card, Badge, EmptyState, VehicleImg } from "@/components/ui";
import { IconCar } from "@/components/icons";
import { vehiclePlace } from "@/lib/siquijor";
import { getPendingVehicles, approveVehicle, rejectVehicle } from "@/lib/data/admin";
import { AdminApproveReject } from "@/components/admin-action";
import { DocPhoto } from "@/components/doc-photo";

// Listings are grouped by owner, so a fleet added at once is reviewed together.
// Check: the plate in the photos matches the CR and OR, the OR is current, and
// the CR is in the owner's or business's name (or there's a deed of sale).
export default async function VehicleApprovalsPage() {
  const vehicles = await getPendingVehicles();

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Vehicle Approvals" back />
      <div className="px-4 py-4 space-y-3">
        {vehicles.length === 0 ? (
          <EmptyState
            icon={<IconCar size={40} />}
            title="No pending vehicles"
            description="All vehicle submissions have been processed."
          />
        ) : (
          vehicles.map((v) => (
            <Card key={v.id} padding={false} className="overflow-hidden">
              <div className="h-36">
                <VehicleImg src={v.photos[0]?.photo_url ?? null} alt={`${v.make} ${v.model}`} />
              </div>
              <div className="p-4">
                <div className="flex items-start justify-between mb-2 gap-2">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-ink">
                      {v.make} {v.model} {v.year}
                    </h3>
                    <p className="text-sm font-mono text-ink">{v.plate_number}</p>
                    <p className="text-xs text-muted">
                      {v.business_name ? `${v.business_name} (${v.owner?.full_name})` : `Owner: ${v.owner?.full_name}`}
                      {` · ${v.owner_live_vehicles} live`}
                    </p>
                    <p className="text-xs text-muted">
                      {vehiclePlace(v)} · ₱{v.daily_rate.toLocaleString()}/day
                    </p>
                  </div>
                  <Badge tone="amber">Pending</Badge>
                </div>

                {v.photos.length > 1 && (
                  <div className="flex gap-2 mb-3">
                    {v.photos.slice(1).map((p) => (
                      <div key={p.photo_url} className="w-20 h-14 rounded-lg overflow-hidden">
                        <VehicleImg src={p.photo_url} alt="" />
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <DocPhoto label="CR" url={v.papers.cr} />
                  <DocPhoto label="OR" url={v.papers.or} />
                  {v.papers.deed ? (
                    <DocPhoto label="Deed of sale" url={v.papers.deed} />
                  ) : (
                    <div className="text-[10px] text-muted flex items-center justify-center text-center">
                      No deed of sale (registered to the owner)
                    </div>
                  )}
                </div>

                <AdminApproveReject
                  itemId={v.id}
                  approveAction={approveVehicle}
                  rejectAction={rejectVehicle}
                  requireReason
                />
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
