"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { ConfirmSheet } from "@/components/ui";

interface Props {
  /** This vehicle page with the chosen dates: where the renter comes back to. */
  returnTo: string;
  /** "rejected" asks them to fix and resend their verification. */
  status: string | null;
  /** Automatic checks are on: most renters are verified in seconds. */
  instant: boolean;
}

export function VerifyGate({ returnTo, status, instant }: Props) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const rejected = status === "rejected";

  return (
    <>
      <Button onClick={() => setOpen(true)}>Verify to Book</Button>
      <ConfirmSheet
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={() => router.push(`/renter/verify?next=${encodeURIComponent(returnTo)}`)}
        title={rejected ? "Verification needs another look" : "Verify once to book"}
        description={
          rejected
            ? "Your last verification needs a fix. See what to change, then send your license and selfie again."
            : instant
              ? "Before your first booking, we check your driver's license and a selfie. It takes about 2 minutes, and most renters are verified right away."
              : "Before your first booking, we check your driver's license and a selfie. It takes about 2 minutes, and an admin usually reviews it within a few hours."
        }
        confirmLabel={rejected ? "See what to fix" : "Verify Now"}
      />
    </>
  );
}
