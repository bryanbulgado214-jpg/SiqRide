"use client";

import { Suspense, useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { TopBar, Card, Input, Button, CardSkeleton } from "@/components/ui";
import { useToast } from "@/components/ui";
import { createBooking, computeBookingTotal } from "@/lib/data/bookings";
import { getVehicle } from "@/lib/data/vehicles";
import { getUnavailableDates, type DateRange } from "@/lib/data/availability";
import { dateRange } from "@/lib/format-dates";
import { PickupPointField } from "@/components/map/pickup-point-field";
import type { LatLng } from "@/lib/siquijor";

// useSearchParams() needs a Suspense boundary so the page can be prerendered
// (see node_modules/next/dist/docs/01-app/03-api-reference/04-functions/use-search-params.md).
export default function NewBookingPage() {
  return (
    <Suspense
      fallback={
        <div>
          <TopBar title="Request Booking" back />
          <div className="p-4">
            <CardSkeleton />
          </div>
        </div>
      }
    >
      <NewBookingForm />
    </Suspense>
  );
}

function NewBookingForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const vehicleId = searchParams.get("vehicle_id") ?? "";
  const initialPickup = searchParams.get("pickup") ?? "";
  const initialReturn = searchParams.get("return") ?? "";

  const [vehicle, setVehicle] = useState<any>(null);
  const [pickupDate, setPickupDate] = useState(initialPickup);
  const [returnDate, setReturnDate] = useState(initialReturn);
  const [pickupLocation, setPickupLocation] = useState("");
  const [pickupPoint, setPickupPoint] = useState<LatLng | null>(null);
  const [summary, setSummary] = useState<{
    dailyRate: number;
    durationDays: number;
    totalAmount: number;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [unavailable, setUnavailable] = useState<DateRange[]>([]);

  useEffect(() => {
    if (vehicleId) {
      getVehicle(vehicleId).then(setVehicle);
      getUnavailableDates(vehicleId).then(setUnavailable);
    }
  }, [vehicleId]);

  // The rental covers pickup .. the day before return; the return day stays free.
  const clash =
    pickupDate && returnDate && returnDate > pickupDate
      ? unavailable.find((r) => r.start_date < returnDate && r.end_date >= pickupDate)
      : undefined;

  useEffect(() => {
    if (vehicleId && pickupDate && returnDate) {
      computeBookingTotal(vehicleId, pickupDate, returnDate).then(setSummary);
    } else {
      setSummary(null);
    }
  }, [vehicleId, pickupDate, returnDate]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const formData = new FormData();
    formData.set("vehicle_id", vehicleId);
    formData.set("pickup_date", pickupDate);
    formData.set("return_date", returnDate);
    formData.set("pickup_location", pickupLocation);
    if (pickupPoint) {
      formData.set("pickup_lat", String(pickupPoint.lat));
      formData.set("pickup_lng", String(pickupPoint.lng));
    }

    const result = await createBooking(formData);

    if (result.error === "UNVERIFIED") {
      // Verify, then come back to this vehicle with the same dates.
      const back = new URLSearchParams();
      if (pickupDate) back.set("pickup", pickupDate);
      if (returnDate) back.set("return", returnDate);
      const returnTo = `/renter/vehicles/${vehicleId}${back.size ? `?${back}` : ""}`;
      router.push(`/renter/verify?next=${encodeURIComponent(returnTo)}`);
      return;
    }

    if (result.error) {
      setError(result.error);
      setLoading(false);
      return;
    }

    toast("Booking request submitted!", "success");
    router.push(`/renter/bookings/${result.bookingId}`);
  }

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Request Booking" back />
      <div className="px-4 py-6 space-y-4">
        {vehicle && (
          <Card>
            <div className="flex gap-3 items-center">
              <div className="w-16 h-16 bg-teal/10 rounded-xl overflow-hidden shrink-0">
                <div className="w-full h-full bg-gradient-to-br from-teal to-teal-dark" />
              </div>
              <div>
                <h3 className="font-semibold text-ink">
                  {vehicle.make} {vehicle.model}
                </h3>
                <p className="text-xs text-muted">{vehicle.location}</p>
                <p className="text-sm font-bold text-teal mt-0.5">
                  ₱{vehicle.daily_rate.toLocaleString()}/day
                </p>
              </div>
            </div>
          </Card>
        )}

        <form className="space-y-4" onSubmit={handleSubmit}>
          <Input
            label="Pick-up Date"
            type="date"
            value={pickupDate}
            onChange={(e) => setPickupDate(e.target.value)}
            required
          />
          <Input
            label="Return Date"
            type="date"
            value={returnDate}
            onChange={(e) => setReturnDate(e.target.value)}
            required
          />
          <PickupPointField value={pickupPoint} onChange={setPickupPoint} />
          <Input
            label={pickupPoint ? "Landmark or directions (optional)" : "Pick-up location"}
            placeholder={pickupPoint ? "e.g. Resort lobby, blue gate next to the sari-sari store" : "Where should we meet? e.g. Siquijor pier"}
            value={pickupLocation}
            onChange={(e) => setPickupLocation(e.target.value)}
            maxLength={200}
          />

          {unavailable.length > 0 && (
            <p className="text-xs text-muted">
              Not available: {unavailable.map((r) => dateRange(r.start_date, r.end_date)).join(", ")}
            </p>
          )}
          {clash && (
            <div className="bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-xl px-4 py-3">
              This scooter isn&apos;t available {dateRange(clash.start_date, clash.end_date)}. Choose other dates.
            </div>
          )}

          {summary && (
            <Card className="bg-sand border-0">
              <h4 className="text-sm font-semibold text-ink mb-2">
                Booking Summary
              </h4>
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted">Daily rate</span>
                  <span className="text-ink">
                    ₱{summary.dailyRate.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Duration</span>
                  <span className="text-ink">
                    {summary.durationDays} day
                    {summary.durationDays !== 1 ? "s" : ""}
                  </span>
                </div>
                <hr className="border-brown/10" />
                <div className="flex justify-between font-bold">
                  <span className="text-ink">Total</span>
                  <span className="text-teal">
                    ₱{summary.totalAmount.toLocaleString()}
                  </span>
                </div>
              </div>
            </Card>
          )}

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">
              {error}
            </div>
          )}

          <p className="text-xs text-muted text-center">
            The owner has 1 hour to respond. If no response, the request expires
            automatically.
          </p>

          <Button
            fullWidth
            type="submit"
            disabled={loading || !summary || Boolean(clash)}
          >
            {loading ? "Submitting..." : "Submit Request"}
          </Button>
        </form>
      </div>
    </div>
  );
}
