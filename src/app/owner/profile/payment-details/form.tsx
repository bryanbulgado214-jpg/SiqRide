"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Input, useToast } from "@/components/ui";
import { savePaymentDetails } from "@/lib/data/owner-payments";

interface Defaults {
  acceptsCash: boolean;
  gcashNumber: string;
  gcashName: string;
  mayaNumber: string;
  mayaName: string;
}

export function PaymentDetailsForm({ defaults }: { defaults: Defaults }) {
  const router = useRouter();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const form = new FormData(e.currentTarget);
    const text = (k: string) => String(form.get(k) ?? "").trim();
    setSaving(true);
    const result = await savePaymentDetails({
      acceptsCash: form.get("accepts_cash") === "on",
      gcashNumber: text("gcash_number"),
      gcashName: text("gcash_name"),
      mayaNumber: text("maya_number"),
      mayaName: text("maya_name"),
    });
    setSaving(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    toast("Payment details saved", "success");
    router.refresh();
  }

  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      <Card>
        <label className="flex items-start gap-3 cursor-pointer">
          <input type="checkbox" name="accepts_cash" defaultChecked={defaults.acceptsCash} className="mt-1 accent-teal w-4 h-4" />
          <span>
            <span className="block text-sm font-semibold text-ink">I accept cash</span>
            <span className="block text-xs text-muted">Philippine pesos at pickup</span>
          </span>
        </label>
      </Card>
      <Card>
        <h3 className="text-sm font-semibold text-ink mb-3">GCash</h3>
        <div className="space-y-3">
          <Input label="GCash number" name="gcash_number" type="tel" inputMode="tel" placeholder="0917 123 4567" defaultValue={defaults.gcashNumber} />
          <Input label="Account name (as shown in GCash)" name="gcash_name" placeholder="e.g. Juan D." defaultValue={defaults.gcashName} maxLength={80} />
        </div>
      </Card>
      <Card>
        <h3 className="text-sm font-semibold text-ink mb-3">Maya</h3>
        <div className="space-y-3">
          <Input label="Maya number" name="maya_number" type="tel" inputMode="tel" placeholder="0918 123 4567" defaultValue={defaults.mayaNumber} />
          <Input label="Account name (as shown in Maya)" name="maya_name" placeholder="e.g. Juan D." defaultValue={defaults.mayaName} maxLength={80} />
        </div>
      </Card>
      <p className="text-xs text-muted">
        Leave GCash or Maya blank if you don&apos;t use it. Renters only see these after you accept their booking.
      </p>
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">{error}</div>
      )}
      <Button fullWidth type="submit" disabled={saving}>
        {saving ? "Saving..." : "Save"}
      </Button>
    </form>
  );
}
