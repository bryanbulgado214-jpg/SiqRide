"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmSheet, useToast } from "@/components/ui";
import {
  acceptBooking,
  declineBooking,
  markBookingCompleted,
} from "@/lib/data/owner";

interface Props {
  bookingId: string;
  status: string;
  /** The owner checked the renter's license at pickup (required to complete). */
  licenseChecked?: boolean;
}

export function OwnerBookingActions({ bookingId, status, licenseChecked = false }: Props) {
  const router = useRouter();
  const { toast } = useToast();

  const [acceptOpen, setAcceptOpen] = useState(false);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleAccept() {
    setLoading(true);
    const result = await acceptBooking(bookingId);
    if (result.error) {
      toast(result.error, "error");
    } else {
      toast("Booking accepted!", "success");
    }
    setLoading(false);
    setAcceptOpen(false);
    router.refresh();
  }

  async function handleDecline() {
    setLoading(true);
    const result = await declineBooking(bookingId, declineReason);
    if (result.error) {
      toast(result.error, "error");
    } else {
      toast("Booking declined", "success");
    }
    setLoading(false);
    setDeclineOpen(false);
    setDeclineReason("");
    router.refresh();
  }

  async function handleComplete() {
    setLoading(true);
    const result = await markBookingCompleted(bookingId);
    if (result.error) {
      toast(result.error, "error");
    } else {
      toast("Booking marked as completed!", "success");
    }
    setLoading(false);
    setCompleteOpen(false);
    router.refresh();
  }

  if (status === "pending_owner_response") {
    return (
      <>
        <div className="flex gap-3">
          <Button
            variant="outline"
            fullWidth
            onClick={() => setDeclineOpen(true)}
          >
            Decline
          </Button>
          <Button fullWidth onClick={() => setAcceptOpen(true)}>
            Accept
          </Button>
        </div>

        <ConfirmSheet
          open={acceptOpen}
          onClose={() => setAcceptOpen(false)}
          onConfirm={handleAccept}
          title="Accept Booking?"
          description="The renter is told the booking is confirmed and pays you at pickup. The chat opens so you can arrange it."
          confirmLabel="Accept"
          loading={loading}
        />

        <DeclineSheet
          open={declineOpen}
          onClose={() => {
            setDeclineOpen(false);
            setDeclineReason("");
          }}
          onConfirm={handleDecline}
          reason={declineReason}
          onReasonChange={setDeclineReason}
          loading={loading}
        />
      </>
    );
  }

  if (status === "paid_confirmed") {
    return (
      <>
        <Button
          fullWidth
          onClick={() => setCompleteOpen(true)}
          disabled={!licenseChecked}
        >
          Mark as Completed
        </Button>
        {!licenseChecked && (
          <p className="text-xs text-muted text-center mt-2">
            Check the renter&apos;s license at pickup first.
          </p>
        )}
        <ConfirmSheet
          open={completeOpen}
          onClose={() => setCompleteOpen(false)}
          onConfirm={handleComplete}
          title="Mark as Completed?"
          description="Confirm that the rental has been completed. The renter will be notified."
          confirmLabel="Complete"
          loading={loading}
        />
      </>
    );
  }

  return null;
}

function DeclineSheet({
  open,
  onClose,
  onConfirm,
  reason,
  onReasonChange,
  loading,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  reason: string;
  onReasonChange: (v: string) => void;
  loading: boolean;
}) {
  useEffect(() => {
    if (open) document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div className="absolute inset-0 bg-brown/40" onClick={onClose} />
      <div className="relative w-full max-w-[430px] bg-white rounded-t-3xl p-6 pb-8 animate-[slideUp_0.2s_ease-out]">
        <div className="w-10 h-1 bg-brown/10 rounded-full mx-auto mb-4" />
        <h3 className="text-lg font-bold text-ink mb-1">Decline Booking?</h3>
        <p className="text-sm text-muted mb-4">
          Let the renter know why (optional).
        </p>
        <textarea
          className="w-full bg-white rounded-xl border border-brown/15 px-4 py-3 text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-teal/20 focus:border-teal transition-colors min-h-[80px] mb-4"
          placeholder="Reason for declining..."
          value={reason}
          onChange={(e) => onReasonChange(e.target.value)}
        />
        <div className="flex gap-3">
          <Button variant="outline" fullWidth onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            fullWidth
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? "..." : "Decline"}
          </Button>
        </div>
      </div>
    </div>
  );
}
