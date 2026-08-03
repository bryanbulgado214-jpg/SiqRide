"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { ConfirmSheet } from "@/components/ui";

export function VerifyGate() {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  return (
    <>
      <Button onClick={() => setOpen(true)}>Verify to Book</Button>
      <ConfirmSheet
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={() => router.push("/register/renter")}
        title="Verification Required"
        description="You need to verify your identity (driver's license + selfie) before you can book a vehicle. This is a one-time process."
        confirmLabel="Verify Now"
      />
    </>
  );
}
