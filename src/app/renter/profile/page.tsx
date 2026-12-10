"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { TopBar, Card, Avatar, StatusBadge } from "@/components/ui";
import { LogoutButton } from "@/components/logout-button";
import { EmailAlertsToggle } from "@/components/email-alerts-toggle";
import { useAuth } from "@/lib/auth/context";
import { checkRenterVerified } from "@/lib/data/bookings";
import { IconCalendar, IconDollar, IconMessage, IconBell, IconHelp, IconShield } from "@/components/icons";

const menuItems = [
  { label: "Verification", href: "/renter/verify", icon: IconShield },
  { label: "My Bookings", href: "/renter/bookings", icon: IconCalendar },
  { label: "Payment History", href: "/renter/payments", icon: IconDollar },
  { label: "Messages", href: "/renter/messages", icon: IconMessage },
  { label: "Notifications", href: "/renter/notifications", icon: IconBell },
  { label: "Help & FAQ", href: "/help", icon: IconHelp },
];

export default function RenterProfilePage() {
  const { profile } = useAuth();
  // Real verification status ("Not submitted" until they verify at "Book").
  const [status, setStatus] = useState<string | null>(null);
  useEffect(() => {
    checkRenterVerified().then((r) => setStatus(r.status));
  }, []);

  const name = profile?.full_name ?? "Renter";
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
              {status && (
                <StatusBadge
                  status={status === "approved" ? "verified" : status}
                  className="mt-1"
                />
              )}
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
