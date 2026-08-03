import { notFound } from "next/navigation";
import { TopBar, Card, StatusBadge } from "@/components/ui";
import { getPayment } from "@/lib/data/payments";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function ReceiptPage({ params }: Props) {
  const { id } = await params;
  const payment = await getPayment(id);
  if (!payment) notFound();

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Payment Receipt" back />
      <div className="px-4 py-4 space-y-4">
        <Card>
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-semibold text-ink">
              Receipt #{id.slice(0, 8)}
            </h3>
            <StatusBadge status={payment.status} />
          </div>
          <div className="space-y-2 text-sm">
            {payment.booking && (
              <>
                <div className="flex justify-between">
                  <span className="text-muted">Booking</span>
                  <span className="text-ink">
                    #{payment.booking.id.slice(0, 8)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Vehicle</span>
                  <span className="text-ink">
                    {payment.booking.vehicle?.make}{" "}
                    {payment.booking.vehicle?.model}
                  </span>
                </div>
              </>
            )}
            <div className="flex justify-between">
              <span className="text-muted">Date</span>
              <span className="text-ink">
                {new Date(payment.created_at).toLocaleDateString("en-PH", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Method</span>
              <span className="text-ink capitalize">
                {payment.method.replace("_", " ")}
              </span>
            </div>
            {payment.provider_ref && (
              <div className="flex justify-between">
                <span className="text-muted">Reference</span>
                <span className="text-ink text-xs font-mono">
                  {payment.provider_ref}
                </span>
              </div>
            )}
            <hr className="border-brown/10" />
            <div className="flex justify-between font-bold">
              <span className="text-ink">Amount Paid</span>
              <span className="text-teal">
                ₱{Number(payment.amount).toLocaleString()}
              </span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
