"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconHome, IconSearch, IconCalendar, IconUser, IconCar, IconMessage, IconBell, IconShield } from "@/components/icons";
import { useAuth } from "@/lib/auth/context";
import { useUnreadNotifications } from "@/lib/notifications/use-unread-notifications";
import type { UserRole } from "@/lib/types";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  /**
   * Live unread count: "all" notifications, "messages" (chats with unread
   * messages) or "other" (everything but messages, when there's a Messages tab).
   */
  badge?: "all" | "messages" | "other";
}

// Renters reach chats from their bookings, so their Alerts count messages too.
const renterNav: NavItem[] = [
  { label: "Home", href: "/renter", icon: IconHome },
  { label: "Search", href: "/renter/search", icon: IconSearch },
  { label: "Bookings", href: "/renter/bookings", icon: IconCalendar },
  { label: "Alerts", href: "/renter/notifications", icon: IconBell, badge: "all" },
  { label: "Profile", href: "/renter/profile", icon: IconUser },
];

// Guests browsing before they sign up: no bookings or profile yet.
const guestRenterNav: NavItem[] = [
  { label: "Home", href: "/renter", icon: IconHome },
  { label: "Search", href: "/renter/search", icon: IconSearch },
  { label: "Log in", href: "/login", icon: IconUser },
];

const ownerNav: NavItem[] = [
  { label: "Dashboard", href: "/owner", icon: IconHome },
  { label: "Vehicles", href: "/owner/vehicles", icon: IconCar },
  { label: "Messages", href: "/owner/messages", icon: IconMessage, badge: "messages" },
  { label: "Alerts", href: "/owner/notifications", icon: IconBell, badge: "other" },
  { label: "Profile", href: "/owner/profile", icon: IconUser },
];

const adminNav: NavItem[] = [
  { label: "Dashboard", href: "/admin", icon: IconHome },
  { label: "Approvals", href: "/admin/renter-verifications", icon: IconShield },
  { label: "Alerts", href: "/admin/notifications", icon: IconBell, badge: "all" },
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
  /** Signed-out visitor on the renter pages. */
  guest?: boolean;
}

export function BottomNav({ role, guest }: BottomNavProps) {
  const pathname = usePathname();
  const isGuest = guest && role === "renter";
  const items = isGuest ? guestRenterNav : navMap[role];

  const { user } = useAuth();
  const unread = useUnreadNotifications(isGuest ? null : user?.id ?? null);

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-brown/5">
      <div className="flex items-center justify-around h-16 max-w-[430px] mx-auto">
        {items.map((item) => {
          const active =
            pathname === item.href ||
            (item.href !== `/${role}` && pathname.startsWith(item.href));
          const count =
            item.badge === "all"
              ? unread.total
              : item.badge === "messages"
                ? unread.messages
                : item.badge === "other"
                  ? unread.total - unread.messages
                  : 0;
          const showBadge = count > 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-label={showBadge ? `${item.label}, ${count} unread` : undefined}
              className={`flex flex-col items-center gap-0.5 px-2 py-1 text-xs font-medium transition-colors ${
                active ? "text-teal" : "text-muted"
              }`}
            >
              <span className="relative">
                <item.icon size={22} className={active ? "text-teal" : ""} />
                {showBadge && (
                  <span className="absolute -top-1.5 -right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-[18px] text-center">
                    {count > 9 ? "9+" : count}
                  </span>
                )}
              </span>
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
