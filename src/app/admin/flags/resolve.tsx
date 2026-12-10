"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmSheet, Textarea, useToast } from "@/components/ui";
import { resolveFlag } from "@/lib/data/admin-flags";

export function ResolveFlagButton({ flagId }: { flagId: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit() {
    setLoading(true);
    const result = await resolveFlag(flagId, note);
    setLoading(false);
    if (result.error) {
      toast(result.error, "error");
      return;
    }
    setOpen(false);
    toast("Flag resolved", "success");
    router.refresh();
  }

  return (
    <>
      <Button variant="outline" fullWidth onClick={() => setOpen(true)}>
        Resolve
      </Button>
      <ConfirmSheet
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={submit}
        title="Resolve this flag"
        description="Write down what you found or did (e.g. called both sides, owner warned, commission billed for 5 days)."
        confirmLabel="Resolve"
        loading={loading}
      >
        <Textarea placeholder="What you found or did" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </ConfirmSheet>
    </>
  );
}
