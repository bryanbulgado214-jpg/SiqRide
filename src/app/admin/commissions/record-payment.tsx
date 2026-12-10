"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmSheet, Input, Select, useToast } from "@/components/ui";
import { recordCommissionPayment } from "@/lib/data/admin-commissions";

interface Props {
  ownerId: string;
  ownerName: string;
  balance: number;
}

export function RecordPaymentButton({ ownerId, ownerName, balance }: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [amount, setAmount] = useState(balance > 0 ? String(balance) : "");
  const [method, setMethod] = useState("GCash");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");

  async function submit() {
    setLoading(true);
    const result = await recordCommissionPayment({ ownerId, amount, method, reference, note });
    setLoading(false);
    if (result.error) {
      toast(result.error, "error");
      return;
    }
    setOpen(false);
    setReference("");
    setNote("");
    toast(`Recorded ₱${Number(amount).toLocaleString()} from ${ownerName}`, "success");
    router.refresh();
  }

  return (
    <>
      <Button variant="outline" fullWidth onClick={() => setOpen(true)}>
        Record a payment
      </Button>
      <ConfirmSheet
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={submit}
        title={`Payment from ${ownerName}`}
        description="Record commission this owner has paid SiqRide. Check that the money arrived first."
        confirmLabel="Record payment"
        confirmDisabled={!(Number(amount) > 0)}
        loading={loading}
      >
        <div className="space-y-3">
          <Input label="Amount received (₱)" type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <Select label="Paid by" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option>GCash</option>
            <option>Maya</option>
            <option>Bank transfer</option>
            <option>Cash</option>
          </Select>
          <Input label="Reference number (optional)" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={60} />
          <Input label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="e.g. November commission" />
        </div>
      </ConfirmSheet>
    </>
  );
}
