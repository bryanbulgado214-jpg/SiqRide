"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button, useToast } from "@/components/ui";
import { acceptTuktukRequest, declineTuktukRequest } from "@/lib/data/tuktuk";

export function TuktukActions({ requestId }: { requestId: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [mode, setMode] = useState<"idle" | "accept" | "decline">("idle");
  const [fare, setFare] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleAccept() {
    if (!fare || Number(fare) <= 0) {
      toast("Enter a valid fare amount", "error");
      return;
    }
    setLoading(true);
    const result = await acceptTuktukRequest(requestId, Number(fare));
    if (result.error) {
      toast(result.error, "error");
    } else {
      toast("Ride accepted!", "success");
    }
    setLoading(false);
    router.refresh();
  }

  async function handleDecline() {
    setLoading(true);
    const result = await declineTuktukRequest(requestId, reason);
    if (result.error) {
      toast(result.error, "error");
    } else {
      toast("Ride declined", "success");
    }
    setLoading(false);
    router.refresh();
  }

  if (mode === "accept") {
    return (
      <div className="space-y-3">
        <div className="space-y-1.5">
          <label className="block text-sm font-medium text-ink">
            Set Fare (₱)
          </label>
          <input
            type="number"
            className="w-full bg-white rounded-xl border border-brown/15 px-4 py-3 text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-teal/20 focus:border-teal"
            placeholder="e.g. 150"
            value={fare}
            onChange={(e) => setFare(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            fullWidth
            onClick={() => setMode("idle")}
            className="text-sm py-2"
          >
            Back
          </Button>
          <Button
            fullWidth
            onClick={handleAccept}
            disabled={loading}
            className="text-sm py-2"
          >
            {loading ? "..." : "Confirm Accept"}
          </Button>
        </div>
      </div>
    );
  }

  if (mode === "decline") {
    return (
      <div className="space-y-3">
        <div className="space-y-1.5">
          <label className="block text-sm font-medium text-ink">
            Reason (optional)
          </label>
          <textarea
            className="w-full bg-white rounded-xl border border-brown/15 px-4 py-3 text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-teal/20 focus:border-teal min-h-[60px]"
            placeholder="Reason for declining..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            fullWidth
            onClick={() => setMode("idle")}
            className="text-sm py-2"
          >
            Back
          </Button>
          <Button
            variant="danger"
            fullWidth
            onClick={handleDecline}
            disabled={loading}
            className="text-sm py-2"
          >
            {loading ? "..." : "Confirm Decline"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-2">
      <Button
        variant="outline"
        fullWidth
        onClick={() => setMode("decline")}
        className="text-sm py-2"
      >
        Decline
      </Button>
      <Button
        fullWidth
        onClick={() => setMode("accept")}
        className="text-sm py-2"
      >
        Accept
      </Button>
    </div>
  );
}
