import { TopBar, Card, StatCard, EmptyState } from "@/components/ui";
import { IconDollar } from "@/components/icons";
import { getCommissionBalances } from "@/lib/data/admin-commissions";
import { RecordPaymentButton } from "./record-payment";

const peso = (n: number) => `₱${n.toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export default async function AdminCommissionsPage() {
  const owners = await getCommissionBalances();
  const outstanding = owners.reduce((sum, o) => sum + Math.max(0, o.balance), 0);
  const collected = owners.reduce((sum, o) => sum + o.paid, 0);

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Commissions" back />
      <div className="px-4 py-4 space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <StatCard label="Owed to SiqRide" value={peso(outstanding)} />
          <StatCard label="Collected" value={peso(collected)} />
        </div>
        <p className="text-xs text-muted">
          Each booking&apos;s commission is owed once the owner confirms the renter&apos;s payment. When an owner pays
          SiqRide, record it here so their balance goes down.
        </p>

        {owners.length === 0 ? (
          <EmptyState
            icon={<IconDollar size={40} />}
            title="No commissions yet"
            description="Owners appear here after their first confirmed booking payment."
          />
        ) : (
          owners.map((o) => (
            <Card key={o.ownerId}>
              <div className="flex items-start justify-between gap-3 mb-2">
                <div>
                  <h3 className="font-semibold text-ink text-sm">{o.name}</h3>
                  <p className="text-xs text-muted">
                    {o.bookings} paid booking{o.bookings !== 1 ? "s" : ""}
                    {o.lastPaidOn &&
                      ` · last paid ${new Date(o.lastPaidOn + "T00:00:00").toLocaleDateString("en-PH", { month: "short", day: "numeric" })}`}
                  </p>
                </div>
                <div className="text-right">
                  <p className={`font-bold text-sm ${o.balance > 0 ? "text-amber-600" : "text-teal"}`}>{peso(o.balance)}</p>
                  <p className="text-[11px] text-muted">balance</p>
                </div>
              </div>
              <div className="flex justify-between text-xs text-muted mb-3">
                <span>Commission {peso(o.owed)}</span>
                <span>Paid {peso(o.paid)}</span>
              </div>
              <RecordPaymentButton ownerId={o.ownerId} ownerName={o.name} balance={o.balance} />
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
