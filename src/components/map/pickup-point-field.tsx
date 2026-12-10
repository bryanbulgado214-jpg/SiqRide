"use client";

import { useState } from "react";
import { PickupMap } from "./pickup-map";
import { isOnSiquijor, type LatLng } from "@/lib/siquijor";

/** Booking form: pin the pickup/delivery point on the map, or use the phone's location. */
export function PickupPointField({ value, onChange }: { value: LatLng | null; onChange: (p: LatLng | null) => void }) {
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState("");

  function locateMe() {
    if (!("geolocation" in navigator)) {
      setMessage("Your browser can't share your location. Tap the map instead.");
      return;
    }
    setMessage("");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (!isOnSiquijor(p)) {
          setMessage("You seem to be outside Siquijor. Tap the map where you'll be instead.");
          return;
        }
        onChange(p);
      },
      () => {
        setLocating(false);
        setMessage("Couldn't get your location. Allow location access, or tap the map instead.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="block text-sm font-medium text-ink">Pin the pickup point</span>
        {value && (
          <button type="button" onClick={() => onChange(null)} className="text-xs font-medium text-red-600">
            Remove pin
          </button>
        )}
      </div>
      <PickupMap value={value} onChange={onChange} />
      <p className="text-xs text-muted">
        {value
          ? "Pinned. Drag the pin to adjust it."
          : "Tap the map where you'd like to meet the owner or have the scooter delivered (your resort, the pier...)."}
      </p>
      <button
        type="button"
        onClick={locateMe}
        disabled={locating}
        className="w-full py-2.5 rounded-xl border border-teal text-teal text-sm font-semibold bg-white disabled:opacity-60"
      >
        {locating ? "Finding you..." : "Use my current location"}
      </button>
      {message && <p className="text-xs text-amber-700">{message}</p>}
    </div>
  );
}
