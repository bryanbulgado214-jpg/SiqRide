import Link from "next/link";
import { TopBar, Card, StatusBadge, EmptyState } from "@/components/ui";
import { IconDollar } from "@/components/icons";
import { getRenterPayments } from "@/lib/data/payments";

export default async function RenterPaymentsPage() {
  const payments = await getRenterPayments();

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Payment History" back />
      <div className="px-4 py-4 space-y-3">
        {payments.length === 0 ? (
          <EmptyState
            icon={<IconDollar size={40} />}
            title="No payments yet"
            description="Your payment history will appear here after your first booking."
          />
        ) : (
          payments.map((p) => (
            <Link key={p.id} href={`/renter/payments/${p.id}`}>
              <Card className="mb-3">
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <h3 className="font-semibold text-ink text-sm">
                      {p.booking?.vehicle?.make} {p.booking?.vehicle?.model}
                    </h3>
                    <p className="text-xs text-muted mt-0.5">
                      {new Date(p.created_at).toLocaleDateString("en-PH", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                  <StatusBadge status={p.status} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted capitalize">
                    {p.method.replace("_", " ")}
                  </span>
                  <span className="font-bold text-teal text-sm">
                    ₱{Number(p.amount).toLocaleString()}
                  </span>
                </div>
              </Card>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
