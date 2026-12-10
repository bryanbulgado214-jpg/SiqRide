import { TopBar } from "@/components/ui";
import { getMyPaymentDetails } from "@/lib/data/owner-payments";
import { PaymentDetailsForm } from "./form";

export default async function OwnerPaymentDetailsPage() {
  const details = await getMyPaymentDetails();

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Payment details" back />
      <div className="px-4 py-4 space-y-4">
        <p className="text-sm text-muted">
          Renters pay you at pickup, after you&apos;ve checked their license and handed over the scooter. After you
          accept a booking they see how you take payment. Many tourists only have cash, so accepting cash helps.
        </p>
        <PaymentDetailsForm
          defaults={{
            acceptsCash: details?.accepts_cash ?? true,
            gcashNumber: details?.gcash_number ?? "",
            gcashName: details?.gcash_name ?? "",
            mayaNumber: details?.maya_number ?? "",
            mayaName: details?.maya_name ?? "",
          }}
        />
      </div>
    </div>
  );
}
