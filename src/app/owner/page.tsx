import Link from "next/link";
import { Card, SectionTitle, StatCard, Badge, Avatar, Countdown } from "@/components/ui";
import { IconCar, IconCalendar, IconDollar, IconClock } from "@/components/icons";
import {
  getOwnerDashboardStats,
  getOwnerBookingRequests,
} from "@/lib/data/owner";
import { InstallPrompt } from "@/components/install-prompt";

export default async function OwnerDashboardPage() {
  const [stats, requests] = await Promise.all([
    getOwnerDashboardStats(),
    getOwnerBookingRequests(),
  ]);

  const recentRequests = requests.slice(0, 3);

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      {/* Header */}
      <div className="bg-gradient-to-br from-brown to-brown-dark px-6 pt-12 pb-8 rounded-b-3xl">
        <p className="text-white/70 text-sm">Owner Dashboard</p>
        <h1 className="text-white text-xl font-bold mt-1">Welcome back!</h1>
      </div>

      <div className="px-4 -mt-4 space-y-6">
        <InstallPrompt audience="owner" />

        {/* Stats */}
        <div className="grid grid-cols-2 gap-3">
          <StatCard
            label="Active Listings"
            value={String(stats.activeVehicles)}
            icon={<IconCar size={24} />}
          />
          <StatCard
            label="Total Earnings"
            value={`₱${stats.totalEarnings.toLocaleString()}`}
            icon={<IconDollar size={24} />}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <StatCard
            label="Pending Requests"
            value={String(stats.pendingRequests)}
            icon={<IconClock size={24} />}
          />
          <StatCard
            label="Active Bookings"
            value={String(stats.activeBookings)}
            icon={<IconCalendar size={24} />}
          />
        </div>

        {/* Pending requests */}
        <div>
          <SectionTitle
            title="Booking Requests"
            action={
              <Link
                href="/owner/booking-requests"
                className="text-sm text-teal font-medium"
              >
                See all
              </Link>
            }
          />
          {recentRequests.length === 0 ? (
            <Card>
              <p className="text-sm text-muted text-center py-4">
                No pending requests
              </p>
            </Card>
          ) : (
            <div className="space-y-3">
              {recentRequests.map((r) => (
                <Link key={r.id} href={`/owner/bookings/${r.id}`}>
                  <Card className="mb-3">
                    <div className="flex items-start gap-3">
                      <Avatar
                        name={r.renter?.full_name ?? "Renter"}
                        src={r.renter?.avatar_url}
                        size="sm"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-medium text-ink truncate">
                            {r.renter?.full_name}
                          </p>
                          <Badge tone="amber">Pending</Badge>
                        </div>
                        <p className="text-xs text-muted mt-0.5">
                          {r.vehicle?.make} {r.vehicle?.model} · {r.duration_days}d
                        </p>
                        <div className="flex items-center justify-between mt-1.5">
                          <span className="text-sm font-bold text-teal">
                            ₱{r.total_amount.toLocaleString()}
                          </span>
                          <div className="flex items-center gap-1 text-xs text-muted">
                            <IconClock size={12} />
                            <Countdown expiresAt={r.request_expires_at} />
                          </div>
                        </div>
                      </div>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Quick actions */}
        <div>
          <SectionTitle title="Quick Actions" />
          <div className="grid grid-cols-2 gap-3">
            <Link href="/owner/vehicles/new">
              <Card className="text-center hover:border-teal/20 transition-colors">
                <IconCar size={24} className="text-teal mx-auto mb-1" />
                <p className="text-sm font-medium text-ink">Add Vehicle</p>
              </Card>
            </Link>
            <Link href="/owner/bookings">
              <Card className="text-center hover:border-teal/20 transition-colors">
                <IconCalendar size={24} className="text-teal mx-auto mb-1" />
                <p className="text-sm font-medium text-ink">My Bookings</p>
              </Card>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
