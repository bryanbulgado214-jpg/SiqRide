"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconHome, IconSearch, IconCalendar, IconUser, IconCar, IconMessage, IconBell, IconShield } from "@/components/icons";
import type { UserRole } from "@/lib/types";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

const renterNav: NavItem[] = [
  { label: "Home", href: "/renter", icon: IconHome },
  { label: "Search", href: "/renter/search", icon: IconSearch },
  { label: "Bookings", href: "/renter/bookings", icon: IconCalendar },
  { label: "Profile", href: "/renter/profile", icon: IconUser },
];

const ownerNav: NavItem[] = [
  { label: "Dashboard", href: "/owner", icon: IconHome },
  { label: "Vehicles", href: "/owner/vehicles", icon: IconCar },
  { label: "Messages", href: "/owner/messages", icon: IconMessage },
  { label: "Profile", href: "/owner/profile", icon: IconUser },
];

const adminNav: NavItem[] = [
  { label: "Dashboard", href: "/admin", icon: IconHome },
  { label: "Approvals", href: "/admin/renter-verifications", icon: IconShield },
  { label: "Alerts", href: "/admin/notifications", icon: IconBell },
  { label: "Profile", href: "/admin/profile", icon: IconUser },
];

const navMap: Record<UserRole, NavItem[]> = {
  renter: renterNav,
  owner: ownerNav,
  driver: ownerNav,
  admin: adminNav,
};

interface BottomNavProps {
  role: UserRole;
}

export function BottomNav({ role }: BottomNavProps) {
  const pathname = usePathname();
  const items = navMap[role];

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-brown/5">
      <div className="flex items-center justify-around h-16 max-w-[430px] mx-auto">
        {items.map((item) => {
          const active =
            pathname === item.href ||
            (item.href !== `/${role}` && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center gap-0.5 px-3 py-1 text-xs font-medium transition-colors ${
                active ? "text-teal" : "text-muted"
              }`}
            >
              <item.icon size={22} className={active ? "text-teal" : ""} />
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
