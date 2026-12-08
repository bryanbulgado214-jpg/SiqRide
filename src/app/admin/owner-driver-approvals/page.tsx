import { TopBar, Card, Badge, Avatar, EmptyState } from "@/components/ui";
import { IconShield } from "@/components/icons";
import {
  getPendingOwnerApplications,
  approveOwnerApplication,
  rejectOwnerApplication,
} from "@/lib/data/admin";
import { AdminApproveReject } from "@/components/admin-action";

export default async function OwnerDriverApprovalsPage() {
  const applications = await getPendingOwnerApplications();

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Owner / Driver Approvals" back />
      <div className="px-4 py-4 space-y-3">
        {applications.length === 0 ? (
          <EmptyState
            icon={<IconShield size={40} />}
            title="No pending applications"
            description="All owner/driver applications have been processed."
          />
        ) : (
          applications.map((app) => (
            <Card key={app.id}>
              <div className="flex items-start gap-3">
                <Avatar
                  name={app.applicant?.full_name ?? "User"}
                  src={app.applicant?.avatar_url}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-semibold text-ink text-sm">
                        {app.applicant?.full_name}
                      </h3>
                      <p className="text-xs text-muted">
                        {app.applicant?.email}
                      </p>
                      <p className="text-xs text-teal font-medium capitalize">
                        {app.owner_role}
                      </p>
                    </div>
                    <Badge tone="amber">Pending</Badge>
                  </div>
                  <p className="text-xs text-muted mt-1">
                    Submitted{" "}
                    {new Date(app.created_at).toLocaleDateString("en-PH", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </p>
                  <AdminApproveReject
                    itemId={app.id}
                    approveAction={approveOwnerApplication}
                    rejectAction={rejectOwnerApplication}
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
