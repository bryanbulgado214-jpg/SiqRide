"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmSheet, Textarea, useToast } from "@/components/ui";

interface Props {
  itemId: string;
  approveAction: (id: string) => Promise<{ error?: string }>;
  rejectAction: (id: string, note: string) => Promise<{ error?: string }>;
  approveLabel?: string;
  rejectLabel?: string;
  /** Ask the admin why they're rejecting; the reason is sent to the user. */
  requireReason?: boolean;
}

export function AdminApproveReject({
  itemId,
  approveAction,
  rejectAction,
  approveLabel = "Approve",
  rejectLabel = "Reject",
  requireReason = false,
}: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [reason, setReason] = useState("");

  async function handleApprove() {
    setLoading(true);
    const result = await approveAction(itemId);
    if (result.error) {
      toast(result.error, "error");
    } else {
      toast("Approved!", "success");
    }
    setLoading(false);
    setApproveOpen(false);
    router.refresh();
  }

  async function handleReject() {
    setLoading(true);
    const result = await rejectAction(itemId, reason.trim());
    if (result.error) {
      toast(result.error, "error");
    } else {
      toast("Rejected", "success");
    }
    setLoading(false);
    setRejectOpen(false);
    router.refresh();
  }

  return (
    <>
      <div className="flex gap-2 mt-3">
        <Button
          variant="outline"
          className="text-xs px-3 py-1.5 flex-1"
          onClick={() => setRejectOpen(true)}
        >
          {rejectLabel}
        </Button>
        <Button
          className="text-xs px-3 py-1.5 flex-1"
          onClick={() => setApproveOpen(true)}
        >
          {approveLabel}
        </Button>
      </div>

      <ConfirmSheet
        open={approveOpen}
        onClose={() => setApproveOpen(false)}
        onConfirm={handleApprove}
        title={`${approveLabel}?`}
        description="This action will notify the user."
        confirmLabel={approveLabel}
        loading={loading}
      />
      <ConfirmSheet
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        onConfirm={handleReject}
        title={`${rejectLabel}?`}
        description={
          requireReason
            ? "Tell them what to fix. They'll see this note and can send it again."
            : "This action will notify the user."
        }
        confirmLabel={rejectLabel}
        confirmVariant="danger"
        loading={loading}
        confirmDisabled={requireReason && reason.trim().length < 5}
      >
        {requireReason && (
          <Textarea
            aria-label="Reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. The back of the license is blurry. Please retake it in good light."
            maxLength={300}
          />
        )}
      </ConfirmSheet>
    </>
  );
}
