import { TopBar, Card, Badge, Avatar, EmptyState } from "@/components/ui";
import { IconShield } from "@/components/icons";
import {
  getPendingOwnerApplications,
  approveOwnerApplication,
  rejectOwnerApplication,
} from "@/lib/data/admin";
import { AdminApproveReject } from "@/components/admin-action";
import { DocPhoto } from "@/components/doc-photo";

const dateFmt: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" };

const ROLE: Record<string, string> = { owner: "Scooter owner", driver: "Tuktuk driver", both: "Owner and driver" };
const ID_TYPE: Record<string, string> = {
  drivers_license: "Driver's license",
  philsys: "National ID (PhilSys)",
  passport: "Passport",
  umid: "UMID",
  postal: "Postal ID",
  voters: "Voter's ID",
  prc: "PRC ID",
  other: "Other government ID",
};
const REG: Record<string, string> = { dti: "DTI", sec: "SEC", cda: "CDA" };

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
                <Avatar name={app.applicant?.full_name ?? "User"} src={app.applicant?.avatar_url} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-semibold text-ink text-sm">{app.applicant?.full_name}</h3>
                      <p className="text-xs text-muted truncate">{app.applicant?.email}</p>
                      {app.applicant?.phone && <p className="text-xs text-muted">{app.applicant.phone}</p>}
                      <p className="text-xs text-teal font-medium">
                        {app.account_type === "business" ? "Rental business · " : ""}
                        {ROLE[app.owner_role] ?? app.owner_role}
                      </p>
                    </div>
                    <Badge tone="amber">Pending</Badge>
                  </div>
                  <p className="text-xs text-muted mt-1">
                    Submitted {new Date(app.submitted_at ?? app.created_at).toLocaleDateString("en-PH", dateFmt)}
                  </p>
                </div>
              </div>

              {app.admin_notes && (
                <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2 mt-3">
                  Resubmitted. Last time: &ldquo;{app.admin_notes}&rdquo;
                </p>
              )}

              {/* Check the name matches the ID, the photo matches the selfie, and the ID looks genuine. */}
              <div className="grid grid-cols-3 gap-2 mt-3">
                <DocPhoto label="ID front" url={app.photos.front} />
                <DocPhoto label="ID back" url={app.photos.back} />
                <DocPhoto label="Selfie" url={app.photos.selfie} />
              </div>

              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                <dt className="text-muted">ID</dt>
                <dd className="text-ink font-medium">{app.id_type ? ID_TYPE[app.id_type] ?? app.id_type : "Not given"}</dd>
                <dt className="text-muted">Based in</dt>
                <dd className="text-ink font-medium">
                  {[app.address, app.municipality].filter(Boolean).join(", ") || "Not given"}
                </dd>
              </dl>

              {app.account_type === "business" && (
                <div className="mt-3 rounded-xl border border-teal/20 bg-teal/5 p-3">
                  {/* Check the permit is this year's and in the business name, and the registration number matches. */}
                  <p className="text-sm font-semibold text-ink">{app.business_name}</p>
                  <p className="text-xs text-muted">
                    {app.business_reg_type ? REG[app.business_reg_type] : "Registration"} {app.business_reg_number}
                    {app.fleet_size ? ` · says ${app.fleet_size} vehicle${app.fleet_size === 1 ? "" : "s"}` : ""}
                  </p>
                  <div className="grid grid-cols-3 gap-2 mt-2">
                    <DocPhoto label="Business permit" url={app.photos.permit} />
                  </div>
                </div>
              )}

              <AdminApproveReject
                itemId={app.id}
                approveAction={approveOwnerApplication}
                rejectAction={rejectOwnerApplication}
                requireReason
              />
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
