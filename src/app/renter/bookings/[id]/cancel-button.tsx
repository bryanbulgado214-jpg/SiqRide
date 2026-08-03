"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmSheet, useToast } from "@/components/ui";
import { cancelBooking } from "@/lib/data/bookings";

export function CancelButton({ bookingId }: { bookingId: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const { toast } = useToast();

  async function handleCancel() {
    setLoading(true);
    const result = await cancelBooking(bookingId);

    if (result.error) {
      toast(result.error, "error");
      setLoading(false);
      setOpen(false);
      return;
    }

    toast("Booking cancelled", "success");
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button
        variant="outline"
        fullWidth
        onClick={() => setOpen(true)}
      >
        Cancel Request
      </Button>
      <ConfirmSheet
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={handleCancel}
        title="Cancel Booking?"
        description="Are you sure you want to cancel this booking request? This cannot be undone."
        confirmLabel="Yes, Cancel"
        confirmVariant="danger"
        loading={loading}
      />
    </>
  );
}
