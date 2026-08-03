import { TopBar, Card, StatusBadge, EmptyState } from "@/components/ui";
import { IconDollar } from "@/components/icons";
import { getAllPayments } from "@/lib/data/admin";

export default async function AdminPaymentsPage() {
  const payments = await getAllPayments();

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Payments" back />
      <div className="px-4 py-4 space-y-3">
        {payments.length === 0 ? (
          <EmptyState
            icon={<IconDollar size={40} />}
            title="No payments recorded"
            description="All platform payment transactions will be shown here."
          />
        ) : (
          payments.map((p: any) => (
            <Card key={p.id} className="mb-3">
              <div className="flex items-start justify-between mb-2">
                <div>
                  <h3 className="font-semibold text-ink text-sm">
                    {p.payer?.full_name}
                  </h3>
                  <p className="text-xs text-muted capitalize">
                    {p.method.replace("_", " ")}
                  </p>
                </div>
                <StatusBadge status={p.status} />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted">
                  {new Date(p.created_at).toLocaleDateString("en-PH", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </span>
                <span className="font-bold text-teal text-sm">
                  ₱{Number(p.amount).toLocaleString()}
                </span>
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
