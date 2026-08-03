import { TopBar, Card, Badge, Avatar, EmptyState } from "@/components/ui";
import { IconUser } from "@/components/icons";
import {
  getPendingRenterVerifications,
  approveRenterVerification,
  rejectRenterVerification,
} from "@/lib/data/admin";
import { AdminApproveReject } from "@/components/admin-action";

export default async function RenterVerificationsPage() {
  const verifications = await getPendingRenterVerifications();

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Renter Verifications" back />
      <div className="px-4 py-4 space-y-3">
        {verifications.length === 0 ? (
          <EmptyState
            icon={<IconUser size={40} />}
            title="No pending verifications"
            description="All renter verifications have been processed."
          />
        ) : (
          verifications.map((v) => (
            <Card key={v.id}>
              <div className="flex items-start gap-3">
                <Avatar
                  name={v.renter?.full_name ?? "User"}
                  src={v.renter?.avatar_url}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-semibold text-ink text-sm">
                        {v.renter?.full_name}
                      </h3>
                      <p className="text-xs text-muted">
                        {v.renter?.email}
                      </p>
                    </div>
                    <Badge tone="amber">Pending</Badge>
                  </div>
                  <p className="text-xs text-muted mt-1">
                    Submitted{" "}
                    {new Date(v.created_at).toLocaleDateString("en-PH", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </p>
                  <AdminApproveReject
                    itemId={v.id}
                    approveAction={approveRenterVerification}
                    rejectAction={rejectRenterVerification}
                  />
                </div>
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
