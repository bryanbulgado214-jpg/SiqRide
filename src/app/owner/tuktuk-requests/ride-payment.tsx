"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmSheet, Input, Textarea, useToast } from "@/components/ui";
import { cancelTuktukRequest, recordRidePayment } from "@/lib/data/tuktuk";

type Method = "cash" | "gcash" | "maya";
const METHODS: { id: Method; label: string }[] = [
  { id: "cash", label: "Cash" },
  { id: "gcash", label: "GCash" },
  { id: "maya", label: "Maya" },
];

interface Props {
  rideId: string;
  fare: number;
  /** The fare can be recorded from the day of the ride. */
  canRecord: boolean;
}

/** An accepted ride: record the fare at the end, or call it off with a reason. */
export function RidePayment({ rideId, fare, canRecord }: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [method, setMethod] = useState<Method>("cash");
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const [open, setOpen] = useState<"pay" | "cancel" | null>(null);
  const [loading, setLoading] = useState(false);
  const label = METHODS.find((m) => m.id === method)!.label;

  async function run(action: () => Promise<{ error?: string }>, done: string) {
    setLoading(true);
    const result = await action();
    setLoading(false);
    if (result.error) {
      toast(result.error, "error");
      return;
    }
    setOpen(null);
    toast(done, "success");
    router.refresh();
  }

  return (
    <div className="border-t border-brown/10 pt-3 mt-1">
      {canRecord ? (
        <>
          <p className="text-sm text-muted mb-3">
            At the end of the ride, collect <strong className="text-ink">₱{fare.toLocaleString()}</strong> and record how
            the passenger paid.
          </p>
          <div className="flex gap-2 mb-3" role="radiogroup" aria-label="How the passenger paid">
            {METHODS.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={method === m.id}
                onClick={() => setMethod(m.id)}
                className={`flex-1 py-2 rounded-xl text-sm font-semibold border transition-colors ${
                  method === m.id ? "bg-teal text-white border-teal" : "bg-white text-ink border-brown/15"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          {method !== "cash" && (
            <div className="mb-3">
              <Input
                label={`${label} reference number (optional)`}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="From the passenger's receipt"
                maxLength={40}
              />
            </div>
          )}
          <Button fullWidth onClick={() => setOpen("pay")} disabled={loading}>
            Fare received
          </Button>
        </>
      ) : (
        <p className="text-sm text-muted">
          You&apos;ll record the fare of <strong className="text-ink">₱{fare.toLocaleString()}</strong> here on the day
          of the ride.
        </p>
      )}

      <button
        type="button"
        onClick={() => setOpen("cancel")}
        className="w-full text-center text-sm text-red-600 font-medium mt-3 py-1"
      >
        Can&apos;t do this ride
      </button>

      <ConfirmSheet
        open={open === "pay"}
        onClose={() => setOpen(null)}
        onConfirm={() => run(() => recordRidePayment(rideId, method, reference), "Fare recorded. Ride done.")}
        title={`Received ₱${fare.toLocaleString()} by ${label}?`}
        description="The ride is marked done and the passenger gets a receipt in the app."
        confirmLabel="Yes, record it"
        loading={loading}
      />
      <ConfirmSheet
        open={open === "cancel"}
        onClose={() => setOpen(null)}
        onConfirm={() => run(() => cancelTuktukRequest(rideId, reason), "Ride cancelled. The passenger was told.")}
        title="Cancel this ride?"
        description="The passenger is told right away so they can find another tuktuk. Tell them why."
        confirmLabel="Cancel ride"
        confirmVariant="danger"
        loading={loading}
      >
        <Textarea
          placeholder="e.g. My tuktuk broke down"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={300}
        />
      </ConfirmSheet>
    </div>
  );
}
