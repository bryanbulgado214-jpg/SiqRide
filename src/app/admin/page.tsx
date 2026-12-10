import Link from "next/link";
import { Card, SectionTitle, StatCard } from "@/components/ui";
import {
  IconUser,
  IconCar,
  IconShield,
  IconCalendar,
  IconDollar,
} from "@/components/icons";
import { getAdminDashboardStats } from "@/lib/data/admin";
import { getCommissionBalances } from "@/lib/data/admin-commissions";
import { getOpenFlagCount } from "@/lib/data/admin-flags";

export default async function AdminDashboardPage() {
  const [stats, commissions, openFlags] = await Promise.all([
    getAdminDashboardStats(),
    getCommissionBalances(),
    getOpenFlagCount(),
  ]);

  const quickActions = [
    {
      label: "Renter Verifications",
      href: "/admin/renter-verifications",
      count: stats.pendingVerifications,
      icon: IconUser,
    },
    {
      label: "Owner Approvals",
      href: "/admin/owner-driver-approvals",
      count: stats.pendingOwnerApps,
      icon: IconShield,
    },
    {
      label: "Vehicle Approvals",
      href: "/admin/vehicle-approvals",
      count: stats.pendingVehicles,
      icon: IconCar,
    },
    {
      label: "All Bookings",
      href: "/admin/bookings",
      count: stats.totalBookings,
      icon: IconCalendar,
    },
    {
      label: "Payments",
      href: "/admin/payments",
      count: stats.totalPayments,
      icon: IconDollar,
    },
    {
      label: "Flags",
      href: "/admin/flags",
      count: openFlags, // no-shows and signs of off-app rentals
      icon: IconShield,
    },
    {
      label: "Commissions",
      href: "/admin/commissions",
      count: commissions.filter((c) => c.balance > 0).length, // owners with a balance due
      icon: IconDollar,
    },
  ];

  const totalPending =
    stats.pendingVerifications +
    stats.pendingOwnerApps +
    stats.pendingVehicles;

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <div className="bg-gradient-to-br from-brown to-brown-dark px-6 pt-12 pb-8 rounded-b-3xl">
        <p className="text-white/70 text-sm">Admin Dashboard</p>
        <h1 className="text-white text-xl font-bold mt-1">SiqRide Admin</h1>
      </div>

      <div className="px-4 -mt-4 space-y-6">
        <div className="grid grid-cols-3 gap-2">
          <StatCard label="Pending" value={String(totalPending)} />
          <StatCard
            label="Bookings"
            value={String(stats.totalBookings)}
          />
          <StatCard
            label="Payments"
            value={String(stats.totalPayments)}
          />
        </div>

        <div>
          <SectionTitle title="Manage" />
          <div className="space-y-2">
            {quickActions.map((action) => (
              <Link key={action.href} href={action.href}>
                <Card className="flex items-center justify-between hover:border-teal/20 transition-colors mb-2">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-teal/10 rounded-xl flex items-center justify-center">
                      <action.icon size={20} className="text-teal" />
                    </div>
                    <span className="text-sm font-medium text-ink">
                      {action.label}
                    </span>
                  </div>
                  {action.count > 0 && (
                    <span className="w-6 h-6 bg-amber-500 text-white text-xs font-bold rounded-full flex items-center justify-center">
                      {action.count}
                    </span>
                  )}
                </Card>
              </Link>
            ))}

            <Link href="/admin/tuktuk-requests">
              <Card className="flex items-center justify-between hover:border-teal/20 transition-colors mb-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-teal/10 rounded-xl flex items-center justify-center">
                    <IconCar size={20} className="text-teal" />
                  </div>
                  <span className="text-sm font-medium text-ink">
                    Tuktuk Requests
                  </span>
                </div>
              </Card>
            </Link>

            <Link href="/admin/audit-logs">
              <Card className="flex items-center justify-between hover:border-teal/20 transition-colors mb-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-teal/10 rounded-xl flex items-center justify-center">
                    <IconShield size={20} className="text-teal" />
                  </div>
                  <span className="text-sm font-medium text-ink">
                    Audit Logs
                  </span>
                </div>
              </Card>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
