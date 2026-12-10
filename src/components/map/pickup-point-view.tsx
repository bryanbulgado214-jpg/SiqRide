"use client";

import { PickupMap } from "./pickup-map";
import { googleMapsLink, type LatLng } from "@/lib/siquijor";

/** Booking pages: where the renter pinned the pickup, with a link for directions. */
export function PickupPointView({ point, note }: { point: LatLng; note?: string | null }) {
  return (
    <div className="space-y-2">
      <PickupMap value={point} className="h-44" />
      {note && <p className="text-sm text-ink">{note}</p>}
      <a
        href={googleMapsLink(point)}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-block text-sm font-semibold text-teal"
      >
        Open in Google Maps for directions
      </a>
    </div>
  );
}
