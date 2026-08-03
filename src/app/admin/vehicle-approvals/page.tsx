import { TopBar, Card, Badge, EmptyState, VehicleImg } from "@/components/ui";
import { IconCar } from "@/components/icons";
import {
  getPendingVehicles,
  approveVehicle,
  rejectVehicle,
} from "@/lib/data/admin";
import { AdminApproveReject } from "@/components/admin-action";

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
                <VehicleImg
                  src={v.photos[0]?.photo_url ?? null}
                  alt={`${v.make} ${v.model}`}
                />
              </div>
              <div className="p-4">
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <h3 className="font-semibold text-ink">
                      {v.make} {v.model}
                    </h3>
                    <p className="text-xs text-muted">
                      Owner: {v.owner?.full_name}
                    </p>
                    <p className="text-xs text-muted">
                      {v.location} · ₱{v.daily_rate.toLocaleString()}/day
                    </p>
                  </div>
                  <Badge tone="amber">Pending</Badge>
                </div>
                <AdminApproveReject
                  itemId={v.id}
                  approveAction={approveVehicle}
                  rejectAction={rejectVehicle}
                />
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
