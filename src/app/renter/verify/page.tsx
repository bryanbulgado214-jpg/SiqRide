import Link from "next/link";
import { redirect } from "next/navigation";
import { TopBar, Button, Card } from "@/components/ui";
import { IconClock, IconShield } from "@/components/icons";
import { getMyVerification } from "@/lib/data/verification";
import { safeNext } from "@/lib/safe-next";
import { VerifyForm } from "./verify-form";

interface Props {
  // next: where to go once verified, usually the vehicle and dates they picked.
  searchParams: Promise<{ next?: string }>;
}

export default async function VerifyPage({ searchParams }: Props) {
  const next = safeNext((await searchParams).next ?? null);
  const data = await getMyVerification();
  if (!data) {
    redirect(`/login?next=${encodeURIComponent(`/renter/verify${next ? `?next=${encodeURIComponent(next)}` : ""}`)}`);
  }

  const status = data.verification?.status ?? "unsubmitted";
  // With automatic checks on (00011), most licenses are verified in seconds.
  const instant = Boolean(process.env.AUTO_VERIFICATION_SECRET);
  const backHref = next ?? "/renter/search";
  const backLabel = next ? "Back to the scooter" : "Browse scooters";

  if (status === "approved" || status === "verified") {
    return (
      <StatusScreen
        icon={<IconShield size={32} className="text-emerald-600" />}
        tone="bg-emerald-50"
        title="You're verified"
        text="You can book any scooter on SiqRide. Bring your driver's license: the owner checks it when you pick up the scooter."
      >
        <Link href={backHref}>
          <Button className="mt-6">{next ? "Continue booking" : "Find a ride"}</Button>
        </Link>
      </StatusScreen>
    );
  }

  if (status === "pending") {
    return (
      <StatusScreen
        icon={<IconClock size={32} className="text-amber-600" />}
        tone="bg-amber-50"
        title="Verification under review"
        text={
          instant
            ? "Our team needs a quick look at your license before you can book. We'll notify you in Alerts as soon as it's done."
            : "An admin is checking your license and selfie. This usually takes a few hours. We'll notify you in Alerts as soon as it's done, then you can book."
        }
      >
        <Link href={backHref}>
          <Button variant="outline" className="mt-6">
            {backLabel}
          </Button>
        </Link>
      </StatusScreen>
    );
  }

  const v = data.verification;
  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Verify to Book" back />
      <div className="px-4 py-4 space-y-4">
        {status === "rejected" ? (
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3">
            <p className="text-sm font-semibold text-red-700">Please fix this and send it again</p>
            <p className="text-sm text-red-600 mt-0.5">
              {v?.admin_notes || "Please check your photos and details, then send it again."}
            </p>
          </div>
        ) : (
          <Card>
            <div className="flex gap-3">
              <IconShield size={22} className="text-teal shrink-0 mt-0.5" />
              <p className="text-sm text-muted">
                To keep rentals safe for you and local owners, we check every renter&apos;s driver&apos;s
                license once. It takes about 2 minutes
                {instant
                  ? ", and most licenses are checked automatically in under a minute."
                  : ", and an admin usually reviews it within a few hours."}
              </p>
            </div>
          </Card>
        )}

        <VerifyForm
          userId={data.userId}
          next={next}
          instant={instant}
          defaults={{
            fullName: data.fullName,
            phone: data.phone,
            licenseNumber: v?.license_number ?? "",
            licenseExpiry: v?.license_expiry ?? "",
            emergencyName: v?.emergency_contact_name ?? "",
            emergencyPhone: v?.emergency_contact_phone ?? "",
            emergencyRelationship: v?.emergency_contact_relationship ?? "",
          }}
        />
      </div>
    </div>
  );
}

function StatusScreen({
  icon,
  tone,
  title,
  text,
  children,
}: {
  icon: React.ReactNode;
  tone: string;
  title: string;
  text: string;
  children: React.ReactNode;
}) {
  return (
    <div className="max-w-[430px] mx-auto pb-24 min-h-dvh flex flex-col">
      <TopBar title="Verification" back />
      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
        <div className={`w-16 h-16 ${tone} rounded-full flex items-center justify-center mb-4`}>{icon}</div>
        <h2 className="text-lg font-bold text-ink mb-1">{title}</h2>
        <p className="text-sm text-muted max-w-xs">{text}</p>
        {children}
      </div>
    </div>
  );
}
