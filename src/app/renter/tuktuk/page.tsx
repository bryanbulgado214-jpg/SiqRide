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
  useToast,
} from "@/components/ui";
import { IconTuktuk, IconClock, IconMapPin } from "@/components/icons";
import {
  createTuktukRequest,
  getRenterTuktukRequests,
  TuktukRequest,
} from "@/lib/data/tuktuk";

export default function TuktukRequestPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [requests, setRequests] = useState<TuktukRequest[]>([]);
  const [showForm, setShowForm] = useState(true);

  useEffect(() => {
    getRenterTuktukRequests().then(setRequests);
  }, []);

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

    toast("Tuktuk request submitted!", "success");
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
            <Input label="Date" name="ride_date" type="date" required />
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
              A driver has 1 hour to accept your request. If no response, it
              expires automatically.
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
                <StatusBadge status={r.status} />
              </div>
              <div className="flex items-center gap-4 text-xs text-muted">
                <span>
                  {new Date(r.ride_date).toLocaleDateString("en-PH", {
                    month: "short",
                    day: "numeric",
                  })}
                </span>
                <span>{r.ride_time}</span>
                <span>{r.passengers} pax</span>
              </div>
              <div className="flex items-center justify-between mt-2">
                {r.total_amount ? (
                  <span className="font-bold text-teal text-sm">
                    ₱{r.total_amount.toLocaleString()}
                  </span>
                ) : (
                  <span className="text-xs text-muted">Fare TBD</span>
                )}
                {r.status === "pending_driver_response" && (
                  <div className="flex items-center gap-1 text-xs text-muted">
                    <IconClock size={12} />
                    <Countdown expiresAt={r.request_expires_at} />
                  </div>
                )}
              </div>
              {r.driver && (
                <p className="text-xs text-muted mt-1">
                  Driver: {r.driver.full_name}
                </p>
              )}
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
