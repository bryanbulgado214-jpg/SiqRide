import { TopBar, Card, StatCard, EmptyState } from "@/components/ui";
import { IconDollar } from "@/components/icons";
import { getOwnerEarnings } from "@/lib/data/owner";
import { getMyCommission } from "@/lib/data/owner-payments";

const peso = (n: number) => `₱${n.toLocaleString("en-PH", { maximumFractionDigits: 2 })}`;

export default async function OwnerEarningsPage() {
  const [earnings, commission] = await Promise.all([getOwnerEarnings(), getMyCommission()]);

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Earnings" back />
      <div className="px-4 py-4 space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <StatCard
            label="This Month"
            value={`₱${earnings.thisMonth.toLocaleString()}`}
          />
          <StatCard
            label="Total Earned"
            value={`₱${earnings.total.toLocaleString()}`}
          />
        </div>

        <Card>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-ink">SiqRide commission</h3>
              <p className="text-xs text-muted mt-0.5">
                A share of each booking you confirm as paid. SiqRide sends you a payment request each month.
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className={`font-bold ${commission.balance > 0 ? "text-amber-600" : "text-teal"}`}>
                {peso(commission.balance)}
              </p>
              <p className="text-[11px] text-muted">to pay</p>
            </div>
          </div>
          <div className="flex justify-between text-xs text-muted mt-3 pt-3 border-t border-brown/5">
            <span>
              {peso(commission.owed)} on {commission.bookings} booking{commission.bookings !== 1 ? "s" : ""}
            </span>
            <span>Paid {peso(commission.paid)}</span>
          </div>
        </Card>

        <Card>
          <h3 className="text-sm font-semibold text-ink mb-3">
            Recent Transactions
          </h3>
          {earnings.transactions.length === 0 ? (
            <EmptyState
              icon={<IconDollar size={32} />}
              title="No transactions"
              description="Completed booking payments will appear here."
            />
          ) : (
            <div className="space-y-3">
              {earnings.transactions.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between py-2 border-b border-brown/5 last:border-0"
                >
                  <div>
                    <p className="text-sm font-medium text-ink">
                      {t.booking?.vehicle
                        ? `${t.booking.vehicle.make} ${t.booking.vehicle.model}`
                        : "Vehicle rental"}
                    </p>
                    <p className="text-xs text-muted">
                      {t.payer?.full_name ?? "Renter"} &middot;{" "}
                      {new Date(t.created_at).toLocaleDateString("en-PH", {
                        month: "short",
                        day: "numeric",
                      })}
                    </p>
                  </div>
                  <span className="font-bold text-teal text-sm">
                    ₱{Number(t.amount).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
