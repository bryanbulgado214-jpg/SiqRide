"use client";

import Link from "next/link";
import { TopBar, Card, Avatar, StatusBadge } from "@/components/ui";
import { LogoutButton } from "@/components/logout-button";
import { EmailAlertsToggle } from "@/components/email-alerts-toggle";
import { useAuth } from "@/lib/auth/context";
import { IconCar, IconCalendar, IconDollar, IconMessage, IconBell, IconHelp } from "@/components/icons";

const menuItems = [
  { label: "My Vehicles", href: "/owner/vehicles", icon: IconCar },
  { label: "Booking Requests", href: "/owner/booking-requests", icon: IconCalendar },
  { label: "My Bookings", href: "/owner/bookings", icon: IconCalendar },
  { label: "Earnings", href: "/owner/earnings", icon: IconDollar },
  { label: "How renters pay you", href: "/owner/profile/payment-details", icon: IconDollar },
  { label: "Messages", href: "/owner/messages", icon: IconMessage },
  { label: "Notifications", href: "/owner/notifications", icon: IconBell },
  { label: "Help & FAQ", href: "/help", icon: IconHelp },
];

export default function OwnerProfilePage() {
  const { profile } = useAuth();

  const name = profile?.full_name ?? "Owner";
  const email = profile?.email ?? "";

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Profile" />
      <div className="px-4 py-4 space-y-4">
        <Card>
          <div className="flex items-center gap-4">
            <Avatar name={name} size="lg" src={profile?.avatar_url} />
            <div>
              <h3 className="font-bold text-ink">{name}</h3>
              <p className="text-sm text-muted">{email}</p>
              <StatusBadge status="approved" className="mt-1" />
            </div>
          </div>
        </Card>

        <Card padding={false}>
          {menuItems.map((item, i) => (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-4 py-3.5 hover:bg-sand/50 transition-colors ${
                i < menuItems.length - 1 ? "border-b border-brown/5" : ""
              }`}
            >
              <item.icon size={20} className="text-muted" />
              <span className="text-sm font-medium text-ink flex-1">
                {item.label}
              </span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-muted">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </Link>
          ))}
        </Card>

        <EmailAlertsToggle />

        <LogoutButton />
      </div>
    </div>
  );
}
