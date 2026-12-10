"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button, Input, Select, TopBar, TermsCheck, useToast } from "@/components/ui";
import { IconMessage } from "@/components/icons";
import { signupOwnerDriver } from "@/lib/auth/actions";

/**
 * Account only. Owners and drivers then send their ID and selfie at /apply
 * (photos upload from the browser, which needs a signed-in session).
 */
export default function RegisterOwnerDriverPage() {
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [checkEmail, setCheckEmail] = useState(false);
  const { toast } = useToast();
  const router = useRouter();

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const result = await signupOwnerDriver(new FormData(e.currentTarget));
    if (result.error) {
      setError(result.error);
      setLoading(false);
      return;
    }
    // With email confirmation on there is no session until they confirm.
    if (!result.signedIn) {
      setCheckEmail(true);
      setLoading(false);
      return;
    }
    toast("Account created! Now send your ID.", "success");
    router.replace("/apply");
    router.refresh();
  }

  if (checkEmail) {
    return (
      <div className="min-h-dvh flex flex-col">
        <TopBar title="Check your email" />
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
          <div className="w-16 h-16 bg-teal/10 rounded-full flex items-center justify-center mb-4">
            <IconMessage size={32} className="text-teal" />
          </div>
          <h2 className="text-lg font-bold text-ink mb-1">Confirm your email</h2>
          <p className="text-sm text-muted max-w-xs">
            We sent you a link. Open it to activate your account, then log in to send your ID and finish your
            application.
          </p>
          <Link href="/login?next=/apply">
            <Button variant="outline" className="mt-6">
              Go to Login
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex flex-col">
      <TopBar title="Owner / Driver Registration" back />
      <div className="flex-1 px-6 py-6 max-w-[430px] mx-auto w-full">
        <form className="space-y-5" onSubmit={handleSubmit}>
          <Input label="Full Name" name="full_name" placeholder="Juan Dela Cruz" autoComplete="name" required />
          <Input label="Email" name="email" type="email" placeholder="you@example.com" autoComplete="email" required />
          <Input label="Phone Number" name="phone" type="tel" placeholder="09XX XXX XXXX" autoComplete="tel" required />
          <Input
            label="Password"
            name="password"
            type="password"
            placeholder="Create password (min. 6 characters)"
            autoComplete="new-password"
            required
            minLength={6}
          />
          <Select label="I want to" name="owner_role">
            <option value="owner">Rent out scooters</option>
            <option value="driver">Drive a tuktuk</option>
            <option value="both">Both</option>
          </Select>

          <p className="text-xs text-muted">
            Next, you&apos;ll send a photo of a government ID and a selfie. Our team approves new owners and
            drivers, usually within a day.
          </p>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">{error}</div>
          )}

          <TermsCheck checked={agreed} onChange={setAgreed} />

          <Button fullWidth type="submit" disabled={!agreed || loading}>
            {loading ? "Creating account..." : "Create account"}
          </Button>

          <p className="text-center text-sm text-muted">
            Already have an account?{" "}
            <Link href="/login" className="text-teal font-semibold">
              Log in
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
