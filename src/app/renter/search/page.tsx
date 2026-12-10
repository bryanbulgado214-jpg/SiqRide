"use client";

import { Suspense, useState } from "react";
import { TOWNS, isTown } from "@/lib/siquijor";
import { useRouter, useSearchParams } from "next/navigation";
import { TopBar, Input, Select, Button } from "@/components/ui";
import { dayAfter, manilaToday, parseStay } from "@/lib/format-dates";
import { PRICE_CAPS } from "@/lib/search-options";

// useSearchParams() needs a Suspense boundary so the page can be prerendered.
export default function RenterSearchPage() {
  return (
    <Suspense>
      <SearchForm />
    </Suspense>
  );
}

/** "Change search" from the results comes back here with the same values. */
function SearchForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const [town, setTown] = useState(isTown(sp.get("town")) ? sp.get("town")! : "");
  const [vehicleType, setVehicleType] = useState(sp.get("type") ?? "");
  const [pickupDate, setPickupDate] = useState(sp.get("pickup") ?? "");
  const [returnDate, setReturnDate] = useState(sp.get("return") ?? "");
  const [maxPrice, setMaxPrice] = useState(sp.get("max") ?? "");
  const [error, setError] = useState("");
  const today = manilaToday();

  function changePickup(value: string) {
    setPickupDate(value);
    // Keep the return day after pickup
    if (value && (!returnDate || returnDate <= value)) setReturnDate(dayAfter(value));
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (pickupDate || returnDate) {
      if (!pickupDate || !returnDate) return setError("Choose both a pick-up and a return date, or neither.");
      if (!parseStay(pickupDate, returnDate)) {
        return setError("Pick-up must be today or later, and the return date after it (up to 90 days).");
      }
    }
    const params = new URLSearchParams();
    if (town) params.set("town", town);
    if (vehicleType) params.set("type", vehicleType);
    if (pickupDate) params.set("pickup", pickupDate);
    if (returnDate) params.set("return", returnDate);
    if (maxPrice) params.set("max", maxPrice);
    for (const k of ["sort", "view"]) {
      const v = sp.get(k);
      if (v) params.set(k, v);
    }
    router.push(`/renter/search/results?${params.toString()}`);
  }

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Find a Ride" />
      <div className="px-4 py-6">
        <form className="space-y-4" onSubmit={handleSearch}>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Pick-up Date"
              type="date"
              min={today}
              value={pickupDate}
              onChange={(e) => changePickup(e.target.value)}
            />
            <Input
              label="Return Date"
              type="date"
              min={pickupDate ? dayAfter(pickupDate) : dayAfter(today)}
              value={returnDate}
              onChange={(e) => setReturnDate(e.target.value)}
            />
          </div>
          <p className="text-xs text-muted -mt-2">
            With dates, we only show vehicles that are free for your whole stay.
          </p>
          <Select label="Town" value={town} onChange={(e) => setTown(e.target.value)}>
            <option value="">Anywhere on the island</option>
            {TOWNS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
          <Select label="Vehicle Type" value={vehicleType} onChange={(e) => setVehicleType(e.target.value)}>
            <option value="">All types</option>
            <option value="scooter">Scooter</option>
            <option value="motorcycle">Motorcycle</option>
            <option value="car">Car</option>
          </Select>
          <Select label="Price per day" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)}>
            <option value="">Any price</option>
            {PRICE_CAPS.map((p) => (
              <option key={p} value={p}>
                Up to ₱{p.toLocaleString()}
              </option>
            ))}
          </Select>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">{error}</div>
          )}

          <Button fullWidth type="submit">
            Search Vehicles
          </Button>
        </form>
      </div>
    </div>
  );
}
