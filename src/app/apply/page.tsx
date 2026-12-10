import { redirect } from "next/navigation";
import { TopBar, Button, Card } from "@/components/ui";
import { IconClock, IconShield } from "@/components/icons";
import { getMyApplication } from "@/lib/data/owner-application";
import { logout } from "@/lib/auth/actions";
import { ApplyForm } from "./apply-form";

// Owners and drivers send their ID and selfie here after signing up (00016).
// The proxy sends them here until an admin approves the application.
export default async function ApplyPage() {
  const data = await getMyApplication();
  if (!data) redirect("/login?next=/apply");
  if (data.role === "renter") redirect("/renter");
  if (data.role === "admin") redirect("/admin");

  const app = data.application;
  if (app?.status === "approved") redirect("/owner");

  if (app && app.status !== "rejected") {
    return (
      <div className="max-w-[430px] mx-auto min-h-dvh flex flex-col">
        <TopBar title="Application" />
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
          <div className="w-16 h-16 bg-amber-50 rounded-full flex items-center justify-center mb-4">
            <IconClock size={32} className="text-amber-600" />
          </div>
          <h2 className="text-lg font-bold text-ink mb-1">Application under review</h2>
          <p className="text-sm text-muted max-w-xs">
            Our team is checking your ID. This usually takes a day. We&apos;ll let you know here as soon as
            you&apos;re approved, then you can list your scooters.
          </p>
          <form action={logout}>
            <Button variant="outline" className="mt-6" type="submit">
              Log out
            </Button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[430px] mx-auto pb-12">
      <TopBar title="Apply to rent out on SiqRide" />
      <div className="px-4 py-4 space-y-4">
        {app?.status === "rejected" ? (
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3">
            <p className="text-sm font-semibold text-red-700">Please fix this and send it again</p>
            <p className="text-sm text-red-600 mt-0.5">{app.admin_notes || "Please check your photos and details."}</p>
          </div>
        ) : (
          <Card>
            <div className="flex gap-3">
              <IconShield size={22} className="text-teal shrink-0 mt-0.5" />
              <p className="text-sm text-muted">
                To keep tourists safe, SiqRide checks every owner and driver once. Send a government ID and a
                selfie. Only our team sees them.
              </p>
            </div>
          </Card>
        )}
        <ApplyForm
          userId={data.userId}
          defaults={{
            fullName: data.fullName,
            phone: data.phone,
            ownerRole: app?.owner_role ?? (data.role === "driver" ? "driver" : "owner"),
            idType: app?.id_type ?? "",
            municipality: app?.municipality ?? "",
            address: app?.address ?? "",
            accountType: app?.account_type ?? "individual",
            businessName: app?.business_name ?? "",
            businessRegType: app?.business_reg_type ?? "",
            businessRegNumber: app?.business_reg_number ?? "",
            fleetSize: app?.fleet_size ? String(app.fleet_size) : "",
          }}
        />
      </div>
    </div>
  );
}
