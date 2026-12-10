import { TopBar, Card, Badge, Avatar, EmptyState } from "@/components/ui";
import { IconUser } from "@/components/icons";
import {
  getPendingRenterVerifications,
  approveRenterVerification,
  rejectRenterVerification,
} from "@/lib/data/admin";
import { AdminApproveReject } from "@/components/admin-action";

const dateFmt: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" };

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
                <Avatar name={v.renter?.full_name ?? "User"} src={v.renter?.avatar_url} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-semibold text-ink text-sm">{v.renter?.full_name}</h3>
                      <p className="text-xs text-muted truncate">{v.renter?.email}</p>
                      {v.renter?.phone && <p className="text-xs text-muted">{v.renter.phone}</p>}
                    </div>
                    <Badge tone="amber">Pending</Badge>
                  </div>
                  <p className="text-xs text-muted mt-1">
                    Submitted {new Date(v.submitted_at ?? v.created_at).toLocaleDateString("en-PH", dateFmt)}
                  </p>
                </div>
              </div>

              {/* Check the name and photo match the selfie, and the license is current. */}
              <div className="grid grid-cols-3 gap-2 mt-3">
                <Photo label="License front" url={v.photos.front} />
                <Photo label="License back" url={v.photos.back} />
                <Photo label="Selfie" url={v.photos.selfie} />
              </div>

              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                <dt className="text-muted">License no.</dt>
                <dd className="text-ink font-medium">{v.license_number ?? "Not given"}</dd>
                <dt className="text-muted">Expires</dt>
                <dd className="text-ink font-medium">
                  {v.license_expiry
                    ? new Date(`${v.license_expiry}T00:00:00`).toLocaleDateString("en-PH", dateFmt)
                    : "Not given"}
                </dd>
                <dt className="text-muted">Emergency</dt>
                <dd className="text-ink font-medium">
                  {v.emergency_contact_name
                    ? `${v.emergency_contact_name}${
                        v.emergency_contact_relationship ? ` (${v.emergency_contact_relationship})` : ""
                      }, ${v.emergency_contact_phone ?? ""}`
                    : "Not given"}
                </dd>
              </dl>

              <AdminApproveReject
                itemId={v.id}
                approveAction={approveRenterVerification}
                rejectAction={rejectRenterVerification}
                requireReason
              />
            </Card>
          ))
        )}
      </div>
    </div>
  );
}

function Photo({ label, url }: { label: string; url: string | null }) {
  return (
    <div className="space-y-1">
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="block">
          {/* eslint-disable-next-line @next/next/no-img-element -- signed URL to a private bucket */}
          <img src={url} alt={label} className="w-full h-20 object-cover rounded-lg border border-brown/10" />
        </a>
      ) : (
        <div className="w-full h-20 rounded-lg bg-sand flex items-center justify-center text-[10px] text-muted">
          Missing
        </div>
      )}
      <p className="text-[10px] text-muted text-center">{label}</p>
    </div>
  );
}
