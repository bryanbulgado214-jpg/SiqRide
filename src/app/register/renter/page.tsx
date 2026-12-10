"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button, Input, TopBar, TermsCheck, useToast } from "@/components/ui";
import { IconMessage } from "@/components/icons";
import { signupRenter } from "@/lib/auth/actions";
import { safeNext } from "@/lib/safe-next";

// useSearchParams() needs a Suspense boundary so the page can be prerendered.
export default function RegisterRenterPage() {
  return (
    <Suspense>
      <RegisterRenterForm />
    </Suspense>
  );
}

/**
 * Account only. Renters verify their license later, when they first tap
 * "Book" (/renter/verify), so browsing and signing up stay quick.
 */
function RegisterRenterForm() {
  // Set when a guest tapped "Book": go back to that vehicle after signing up.
  const next = safeNext(useSearchParams().get("next"));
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

    const result = await signupRenter(new FormData(e.currentTarget));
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

    toast("Account created!", "success");
    router.replace(next ?? "/renter");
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
            We sent you a link. Open it to activate your account, then log in.
          </p>
          <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"}>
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
      <TopBar title="Create Account" back />
      <div className="flex-1 px-6 py-6 max-w-[430px] mx-auto w-full">
        <form className="space-y-5" onSubmit={handleSubmit}>
          <Input label="Full Name" name="full_name" placeholder="Juan Dela Cruz" autoComplete="name" required />
          <Input label="Email" name="email" type="email" placeholder="you@example.com" autoComplete="email" required />
          <Input
            label="Phone Number"
            name="phone"
            type="tel"
            placeholder="+63 9XX XXX XXXX"
            autoComplete="tel"
            required
          />
          <Input
            label="Password"
            name="password"
            type="password"
            placeholder="Create password (min. 6 characters)"
            autoComplete="new-password"
            required
            minLength={6}
          />

          <p className="text-xs text-muted">
            You&apos;ll verify your driver&apos;s license once, when you book your first ride.
          </p>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">
              {error}
            </div>
          )}

          <TermsCheck checked={agreed} onChange={setAgreed} />

          <Button fullWidth type="submit" disabled={!agreed || loading}>
            {loading ? "Creating account..." : "Create Account"}
          </Button>

          <p className="text-center text-sm text-muted">
            Already have an account?{" "}
            <Link
              href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"}
              className="text-teal font-semibold"
            >
              Log in
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
