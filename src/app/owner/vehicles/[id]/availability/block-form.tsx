"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Input, Select, useToast } from "@/components/ui";
import { blockDates, removeBlock, type BlockReason } from "@/lib/data/availability";

export function BlockDatesForm({ vehicleId, today }: { vehicleId: string; today: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState<BlockReason>("personal");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);
    const result = await blockDates({ vehicleId, startDate, endDate: endDate || startDate, reason, note });
    setSaving(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setStartDate("");
    setEndDate("");
    setNote("");
    toast("Dates blocked", "success");
    router.refresh();
  }

  return (
    <Card>
      <form className="space-y-3" onSubmit={submit}>
        <h3 className="text-sm font-semibold text-ink">Block dates</h3>
        <div className="grid grid-cols-2 gap-3">
          <Input label="First day" type="date" min={today} value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
          <Input label="Last day" type="date" min={startDate || today} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>
        <Select label="Why?" value={reason} onChange={(e) => setReason(e.target.value as BlockReason)}>
          <option value="personal">Personal use</option>
          <option value="maintenance">Maintenance / repairs</option>
          <option value="walk_in">Walk-in customer (not from SiqRide)</option>
          <option value="other">Other</option>
        </Select>
        <Input label="Note (optional, only you and SiqRide see it)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
        {error && <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">{error}</div>}
        <Button type="submit" fullWidth disabled={saving || !startDate}>
          {saving ? "Saving..." : "Block these days"}
        </Button>
      </form>
    </Card>
  );
}

export function RemoveBlockButton({ blockId }: { blockId: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);

  async function remove() {
    setLoading(true);
    const result = await removeBlock(blockId);
    setLoading(false);
    if (result.error) {
      toast(result.error, "error");
      return;
    }
    toast("Block removed", "success");
    router.refresh();
  }

  return (
    <button type="button" onClick={remove} disabled={loading} className="text-sm font-medium text-red-600 px-2 py-1">
      {loading ? "..." : "Remove"}
    </button>
  );
}
