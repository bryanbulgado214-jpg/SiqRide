"use client";

import { useState, useEffect } from "react";
import {
  TopBar,
  Input,
  Button,
  Card,
  StatusBadge,
  Countdown,
  EmptyState,
  ConfirmSheet,
  Textarea,
  useToast,
} from "@/components/ui";
import { IconTuktuk, IconClock, IconMapPin } from "@/components/icons";
import {
  cancelTuktukRequest,
  createTuktukRequest,
  getRenterTuktukRequests,
  getRidePaymentDetails,
  RidePaymentDetails,
  TuktukRequest,
} from "@/lib/data/tuktuk";
import { manilaToday } from "@/lib/format-dates";
import { RIDE_LABELS, rideWhen } from "@/lib/ride-status";

/** How the driver takes payment, shown once a driver accepts. */
function PayTheDriver({ ride }: { ride: TuktukRequest }) {
  const [details, setDetails] = useState<RidePaymentDetails | null>(null);
  useEffect(() => {
    getRidePaymentDetails(ride.id).then(setDetails);
  }, [ride.id]);

  const ways = details
    ? [
        details.accepts_cash && "cash",
        details.gcash_number && `GCash ${details.gcash_number}${details.gcash_name ? ` (${details.gcash_name})` : ""}`,
        details.maya_number && `Maya ${details.maya_number}${details.maya_name ? ` (${details.maya_name})` : ""}`,
      ].filter(Boolean)
    : ["cash"];

  return (
    <div className="bg-teal/5 border border-teal/15 rounded-xl px-3 py-2.5 mt-3 text-sm">
      <p className="text-ink">
        Pay <strong>₱{Number(ride.total_amount).toLocaleString()}</strong> to your driver at the end of the ride.
      </p>
      <p className="text-xs text-muted mt-1">They take {ways.join(", or ")}. Don&apos;t pay before the ride.</p>
      {ride.driver?.phone && (
        <a href={`tel:${ride.driver.phone}`} className="block text-xs text-teal font-semibold mt-2">
          Call {ride.driver.full_name.split(" ")[0]}: {ride.driver.phone}
        </a>
      )}
    </div>
  );
}

export default function TuktukRequestPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [requests, setRequests] = useState<TuktukRequest[]>([]);
  const [showForm, setShowForm] = useState(true);
  const [cancelling, setCancelling] = useState<TuktukRequest | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getRenterTuktukRequests().then((rs) => {
      setRequests(rs);
      // Open on "My Rides" when a ride is waiting or confirmed
      if (rs.some((r) => ["pending_driver_response", "accepted_awaiting_payment"].includes(r.status))) {
        setShowForm(false);
      }
    });
  }, []);

  async function confirmCancel() {
    if (!cancelling) return;
    setBusy(true);
    const result = await cancelTuktukRequest(cancelling.id, reason);
    setBusy(false);
    if (result.error) {
      toast(result.error, "error");
      return;
    }
    toast("Ride cancelled", "success");
    setCancelling(null);
    setReason("");
    getRenterTuktukRequests().then(setRequests);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const formData = new FormData(e.currentTarget);
    const result = await createTuktukRequest(formData);

    if (result.error) {
      setError(result.error);
      setLoading(false);
      return;
    }

    toast("Request sent. Drivers have an hour to accept.", "success");
    setLoading(false);
    setShowForm(false);
    getRenterTuktukRequests().then(setRequests);
  }

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Tuktuk Rides" />

      <div className="px-4 pt-2 flex gap-2 mb-4">
        <button
          onClick={() => setShowForm(true)}
          className={`px-3 py-1.5 text-xs font-medium rounded-full transition-colors ${
            showForm
              ? "bg-teal text-white"
              : "bg-white text-muted border border-brown/10"
          }`}
        >
          New Request
        </button>
        <button
          onClick={() => setShowForm(false)}
          className={`px-3 py-1.5 text-xs font-medium rounded-full transition-colors ${
            !showForm
              ? "bg-teal text-white"
              : "bg-white text-muted border border-brown/10"
          }`}
        >
          My Rides ({requests.length})
        </button>
      </div>

      <div className="px-4 space-y-4">
        {showForm ? (
          <form className="space-y-4" onSubmit={handleSubmit}>
            <Input
              label="Pick-up Location"
              name="pickup_location"
              placeholder="Where are you?"
              required
            />
            <Input
              label="Drop-off Location"
              name="dropoff_location"
              placeholder="Where are you going?"
              required
            />
            <Input label="Date" name="ride_date" type="date" min={manilaToday()} defaultValue={manilaToday()} required />
            <Input label="Time" name="ride_time" type="time" required />
            <Input
              label="Number of Passengers"
              name="passengers"
              type="number"
              min={1}
              max={6}
              defaultValue={1}
            />

            {error && (
              <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">
                {error}
              </div>
            )}

            <p className="text-xs text-muted text-center">
              Drivers have an hour to accept and set the fare. You pay the
              driver at the end of the ride, in cash or by GCash or Maya.
            </p>

            <Button fullWidth type="submit" disabled={loading}>
              {loading ? "Submitting..." : "Submit Tuktuk Request"}
            </Button>
          </form>
        ) : requests.length === 0 ? (
          <EmptyState
            icon={<IconTuktuk size={40} />}
            title="No tuktuk rides yet"
            description="Submit a request to book a tuktuk ride."
          />
        ) : (
          requests.map((r) => (
            <Card key={r.id} className="mb-3">
              <div className="flex items-start justify-between mb-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1 text-sm">
                    <IconMapPin size={14} className="text-teal shrink-0" />
                    <span className="text-ink font-medium truncate">
                      {r.pickup_location}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 text-sm mt-1">
                    <IconMapPin size={14} className="text-muted shrink-0" />
                    <span className="text-muted truncate">
                      {r.dropoff_location}
                    </span>
                  </div>
                </div>
                <StatusBadge status={r.status} label={RIDE_LABELS[r.status]} />
              </div>
              <div className="flex items-center gap-4 text-xs text-muted">
                <span>{rideWhen(r.ride_date, r.ride_time)}</span>
                <span>
                  {r.passengers} passenger{r.passengers !== 1 ? "s" : ""}
                </span>
              </div>
              <div className="flex items-center justify-between mt-2">
                {r.total_amount ? (
                  <span className="font-bold text-teal text-sm">
                    ₱{Number(r.total_amount).toLocaleString()}
                  </span>
                ) : (
                  <span className="text-xs text-muted">The driver sets the fare</span>
                )}
                {r.status === "pending_driver_response" && (
                  <div className="flex items-center gap-1 text-xs text-muted">
                    <IconClock size={12} />
                    <Countdown expiresAt={r.request_expires_at} />
                  </div>
                )}
              </div>
              {r.driver && r.status !== "declined" && (
                <p className="text-xs text-muted mt-1">
                  Driver: {r.driver.full_name}
                </p>
              )}
              {r.status === "accepted_awaiting_payment" && <PayTheDriver ride={r} />}
              {r.status === "declined" && r.decline_reason && (
                <p className="text-xs text-muted mt-1">Reason: {r.decline_reason}</p>
              )}
              {r.status === "cancelled" && r.cancelled_by === "driver" && r.cancel_reason && (
                <p className="text-xs text-muted mt-1">The driver cancelled: {r.cancel_reason}</p>
              )}
              {["pending_driver_response", "accepted_awaiting_payment"].includes(r.status) && (
                <button
                  type="button"
                  onClick={() => setCancelling(r)}
                  className="w-full text-center text-sm text-red-600 font-medium mt-3 py-1"
                >
                  Cancel ride
                </button>
              )}
            </Card>
          ))
        )}
      </div>

      <ConfirmSheet
        open={!!cancelling}
        onClose={() => setCancelling(null)}
        onConfirm={confirmCancel}
        title="Cancel this ride?"
        description={
          cancelling?.status === "accepted_awaiting_payment"
            ? "Your driver is told right away."
            : "Your request is withdrawn and drivers won't see it any more."
        }
        confirmLabel="Cancel ride"
        confirmVariant="danger"
        loading={busy}
      >
        {cancelling?.status === "accepted_awaiting_payment" && (
          <Textarea
            placeholder="Tell the driver why (optional)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={300}
          />
        )}
      </ConfirmSheet>
    </div>
  );
}
