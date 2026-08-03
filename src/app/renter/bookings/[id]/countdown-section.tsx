"use client";

import { IconClock } from "@/components/icons";
import { Countdown } from "@/components/ui";

export function BookingCountdown({ expiresAt }: { expiresAt: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-amber-600">
      <IconClock size={16} />
      <span>Owner must respond in</span>
      <Countdown expiresAt={expiresAt} />
    </div>
  );
}
