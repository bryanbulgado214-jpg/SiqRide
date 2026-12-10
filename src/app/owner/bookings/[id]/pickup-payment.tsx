"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, ConfirmSheet, Input, Textarea, useToast } from "@/components/ui";
import { recordPickupPayment, reportNoShow } from "@/lib/data/pickup";

type Method = "cash" | "gcash" | "maya";
const METHODS: { id: Method; label: string }[] = [
  { id: "cash", label: "Cash" },
  { id: "gcash", label: "GCash" },
  { id: "maya", label: "Maya" },
];

interface Props {
  bookingId: string;
  amount: number;
  licenseChecked: boolean;
  /** From the pickup date the owner can say the renter didn't turn up. */
  canReportNoShow: boolean;
}

/** At pickup, after the license check: record how the renter paid. */
export function PickupPayment({ bookingId, amount, licenseChecked, canReportNoShow }: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [method, setMethod] = useState<Method>("cash");
  const [reference, setReference] = useState("");
  const [open, setOpen] = useState<"pay" | "noshow" | null>(null);
  const [note, setNote] = useState("");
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
    <Card>
      <h4 className="text-sm font-semibold text-ink mb-1">Payment at pickup</h4>
      {licenseChecked ? (
        <>
          <p className="text-sm text-muted mb-3">
            Collect <strong className="text-ink">₱{amount.toLocaleString()}</strong>, then record how the renter paid.
          </p>
          <div className="flex gap-2 mb-3" role="radiogroup" aria-label="How the renter paid">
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
                placeholder="From the renter's receipt"
                maxLength={40}
              />
            </div>
          )}
          <Button fullWidth onClick={() => setOpen("pay")} disabled={loading}>
            Payment received
          </Button>
        </>
      ) : (
        <p className="text-sm text-muted">Check the renter&apos;s license above first, then record the payment here.</p>
      )}

      {canReportNoShow && (
        <button
          type="button"
          onClick={() => setOpen("noshow")}
          className="w-full text-center text-sm text-red-600 font-medium mt-3 py-1"
        >
          Renter didn&apos;t show up
        </button>
      )}

      <ConfirmSheet
        open={open === "pay"}
        onClose={() => setOpen(null)}
        onConfirm={() => run(() => recordPickupPayment(bookingId, method, reference), "Payment recorded. The rental has started.")}
        title={`Received ₱${amount.toLocaleString()} by ${label}?`}
        description="The rental starts and the renter gets a receipt in the app. SiqRide's commission on this booking becomes due."
        confirmLabel="Yes, record it"
        loading={loading}
      />
      <ConfirmSheet
        open={open === "noshow"}
        onClose={() => setOpen(null)}
        onConfirm={() => run(() => reportNoShow(bookingId, note), "Reported. The booking is cancelled.")}
        title="The renter didn't show up?"
        description="This cancels the booking and tells the renter and SiqRide. Only report it if you couldn't reach the renter at the pickup time."
        confirmLabel="Report no-show"
        confirmVariant="danger"
        loading={loading}
      >
        <Textarea
          placeholder="What happened? (optional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={300}
        />
      </ConfirmSheet>
    </Card>
  );
}
