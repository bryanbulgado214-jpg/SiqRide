"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, ConfirmSheet, Input, Textarea, useToast } from "@/components/ui";
import { confirmPickup, confirmReturn, reportNoShow } from "@/lib/data/pickup";

/** From the pickup date: "Did you get your scooter?" Yes, or the owner didn't show up. */
export function PickupConfirm({ bookingId }: { bookingId: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [noShowOpen, setNoShowOpen] = useState(false);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);

  async function run(action: () => Promise<{ error?: string }>, done: string) {
    setLoading(true);
    const result = await action();
    setLoading(false);
    if (result.error) {
      toast(result.error, "error");
      return;
    }
    setNoShowOpen(false);
    toast(done, "success");
    router.refresh();
  }

  return (
    <Card>
      <h4 className="text-sm font-semibold text-ink mb-1">Did you get your scooter?</h4>
      <p className="text-sm text-muted mb-3">Let us know once you&apos;ve picked it up, or if the owner didn&apos;t turn up.</p>
      <div className="flex gap-3">
        <Button variant="outline" fullWidth onClick={() => setNoShowOpen(true)} disabled={loading}>
          Owner didn&apos;t show up
        </Button>
        <Button fullWidth onClick={() => run(() => confirmPickup(bookingId), "Thanks! Enjoy the ride.")} disabled={loading}>
          Yes, I have it
        </Button>
      </div>
      <ConfirmSheet
        open={noShowOpen}
        onClose={() => setNoShowOpen(false)}
        onConfirm={() => run(() => reportNoShow(bookingId, note), "Reported. The booking is cancelled and SiqRide has been told.")}
        title="The owner didn't show up?"
        description="This cancels the booking (you haven't paid anything) and alerts SiqRide. Only report it if you couldn't reach the owner at the pickup time."
        confirmLabel="Report no-show"
        confirmVariant="danger"
        loading={loading}
      >
        <Textarea
          placeholder="What happened? (optional) e.g. Waited 45 minutes at the pier, no reply to messages"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={300}
        />
      </ConfirmSheet>
    </Card>
  );
}

/** After the rental: the day the renter returned the scooter. */
export function ReturnConfirm({ bookingId, returnDate, pickupDate, today }: { bookingId: string; returnDate: string; pickupDate: string; today: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [day, setDay] = useState(returnDate <= today ? returnDate : today);
  const [loading, setLoading] = useState(false);

  async function submit() {
    setLoading(true);
    const result = await confirmReturn(bookingId, day);
    setLoading(false);
    if (result.error) {
      toast(result.error, "error");
      return;
    }
    toast("Thanks for confirming!", "success");
    router.refresh();
  }

  return (
    <Card>
      <h4 className="text-sm font-semibold text-ink mb-1">When did you return the scooter?</h4>
      <p className="text-sm text-muted mb-3">This keeps your rental record accurate if there&apos;s ever a dispute.</p>
      <div className="flex gap-3 items-end">
        <div className="flex-1">
          <Input type="date" aria-label="Return date" value={day} min={pickupDate} max={today} onChange={(e) => setDay(e.target.value)} />
        </div>
        <Button onClick={submit} disabled={loading || !day}>
          {loading ? "..." : "Confirm"}
        </Button>
      </div>
    </Card>
  );
}
