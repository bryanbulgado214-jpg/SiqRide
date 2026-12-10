"use client";

import { useEffect, useState } from "react";
import { Card, useToast } from "@/components/ui";
import { getEmailAlerts, setEmailAlerts } from "@/lib/data/notifications";

/** Profile switch for email alerts (every in-app alert is also emailed, 00018). */
export function EmailAlertsToggle() {
  const { toast } = useToast();
  const [state, setState] = useState<{ on: boolean; email: string | null } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getEmailAlerts().then(setState);
  }, []);

  if (!state) return null;

  async function toggle() {
    if (!state) return;
    const on = !state.on;
    setSaving(true);
    setState({ ...state, on });
    const result = await setEmailAlerts(on);
    setSaving(false);
    if (result.error) {
      setState({ ...state, on: !on });
      toast(result.error, "error");
    } else {
      toast(on ? "Email alerts on" : "Email alerts off", "success");
    }
  }

  return (
    <Card>
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-ink">Email alerts</p>
          <p className="text-xs text-muted">
            {state.on
              ? `Booking updates also go to ${state.email ?? "your email"}, so you see them when the app is closed.`
              : "You'll only see alerts in the app."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={state.on}
          aria-label="Email alerts"
          disabled={saving}
          onClick={toggle}
          className={`relative w-11 h-6 rounded-full shrink-0 transition-colors ${state.on ? "bg-teal" : "bg-brown/20"}`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
              state.on ? "translate-x-5" : ""
            }`}
          />
        </button>
      </div>
    </Card>
  );
}
