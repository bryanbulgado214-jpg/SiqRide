"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Input, TopBar, useToast } from "@/components/ui";
import { updatePassword } from "@/lib/auth/actions";

// The password reset email lands here through /auth/callback, signed in.
export default function ResetPasswordPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const result = await updatePassword(new FormData(e.currentTarget));
    setLoading(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    toast("Password changed. You're signed in.", "success");
    router.replace("/"); // the proxy sends each role to its own home
  }

  return (
    <div className="min-h-dvh flex flex-col max-w-[430px] mx-auto">
      <TopBar title="New Password" />
      <form onSubmit={handleSubmit} className="flex-1 px-6 pt-6 space-y-4">
        <p className="text-sm text-muted">Choose a new password for your SiqRide account.</p>
        <Input label="New password" name="password" type="password" autoComplete="new-password" minLength={6} required />
        <Input label="Type it again" name="confirm" type="password" autoComplete="new-password" minLength={6} required />
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">
            {error}
            {error.includes("expired") && (
              <Link href="/forgot-password" className="block font-semibold mt-1 underline">
                Send a new link
              </Link>
            )}
          </div>
        )}
        <Button fullWidth type="submit" disabled={loading}>
          {loading ? "Saving..." : "Save new password"}
        </Button>
      </form>
    </div>
  );
}
