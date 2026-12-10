"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  TopBar,
  Card,
  StatusBadge,
  EmptyState,
  Countdown,
  CardSkeleton,
} from "@/components/ui";
import { IconCalendar, IconClock } from "@/components/icons";
import { getRenterBookings, BookingWithDetails } from "@/lib/data/bookings";

const tabs = ["Rentals", "Tuktuk"] as const;
const chips = ["All", "Pending", "Upcoming", "Under way", "Past"] as const;

const chipStatusMap: Record<string, string[]> = {
  All: [],
  Pending: ["pending_owner_response"],
  Upcoming: ["accepted_awaiting_payment", "payment_submitted"],
  "Under way": ["paid_confirmed"],
  Past: ["completed", "cancelled", "expired", "declined"],
};

export default function RenterBookingsPage() {
  const [activeTab, setActiveTab] = useState<(typeof tabs)[number]>("Rentals");
  const [activeChip, setActiveChip] = useState<(typeof chips)[number]>("All");
  const [bookings, setBookings] = useState<BookingWithDetails[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getRenterBookings().then((data) => {
      setBookings(data);
      setLoading(false);
    });
  }, []);

  const filtered =
    activeChip === "All"
      ? bookings
      : bookings.filter((b) => chipStatusMap[activeChip]?.includes(b.status));

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="My Bookings" />

      {/* Segmented control */}
      <div className="px-4 pt-2">
        <div className="flex bg-sand-dark rounded-xl p-1">
          {tabs.map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`flex-1 py-2 text-sm font-medium rounded-lg transition-colors ${
                activeTab === tab
                  ? "bg-white text-ink shadow-soft"
                  : "text-muted"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Filter chips */}
      <div className="px-4 pt-3 flex gap-2 overflow-x-auto no-scrollbar">
        {chips.map((chip) => (
          <button
            key={chip}
            onClick={() => setActiveChip(chip)}
            className={`px-3 py-1.5 text-xs font-medium rounded-full whitespace-nowrap transition-colors ${
              activeChip === chip
                ? "bg-teal text-white"
                : "bg-white text-muted border border-brown/10"
            }`}
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="px-4 py-4 space-y-3">
        {activeTab === "Tuktuk" ? (
          <EmptyState
            icon={<IconCalendar size={40} />}
            title="Tuktuk rides"
            description="Your ride requests, fares and drivers are on the Tuktuk page."
            action={
              <Link href="/renter/tuktuk" className="text-sm font-semibold text-teal">
                See my tuktuk rides
              </Link>
            }
          />
        ) : loading ? (
          <>
            <CardSkeleton />
            <CardSkeleton />
          </>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<IconCalendar size={40} />}
            title="No bookings yet"
            description="Your rental bookings will appear here."
          />
        ) : (
          filtered.map((b) => (
            <Link key={b.id} href={`/renter/bookings/${b.id}`}>
              <Card className="mb-3">
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <h3 className="font-semibold text-ink text-sm">
                      {b.vehicle?.make} {b.vehicle?.model}
                    </h3>
                    <p className="text-xs text-muted mt-0.5">
                      {b.vehicle?.location}
                    </p>
                  </div>
                  <StatusBadge status={b.status} />
                </div>
                <div className="flex items-center gap-4 text-xs text-muted">
                  <span>
                    {new Date(b.pickup_date).toLocaleDateString("en-PH", {
                      month: "short",
                      day: "numeric",
                    })}{" "}
                    –{" "}
                    {new Date(b.return_date).toLocaleDateString("en-PH", {
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                  <span>{b.duration_days}d</span>
                </div>
                <div className="flex items-center justify-between mt-2">
                  <span className="font-bold text-teal text-sm">
                    ₱{b.total_amount.toLocaleString()}
                  </span>
                  {b.status === "pending_owner_response" &&
                    b.request_expires_at && (
                      <div className="flex items-center gap-1 text-xs text-muted">
                        <IconClock size={12} />
                        <Countdown expiresAt={b.request_expires_at} />
                      </div>
                    )}
                </div>
              </Card>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
