"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button, Input } from "@/components/ui";
import { login } from "@/lib/auth/actions";
import { safeNext } from "@/lib/safe-next";

// useSearchParams() needs a Suspense boundary so the page can be prerendered.
export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

// From /auth/callback when an email link doesn't work
const LINK_ERRORS: Record<string, string> = {
  reset_link:
    "That password reset link has expired or was already used. Ask for a new one, and open it on the same phone or browser.",
  link: "That link has expired or was already used. Log in, or ask for a new link.",
};

function LoginForm() {
  const params = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(() => LINK_ERRORS[params.get("error") ?? ""] ?? "");
  // Where to go after logging in, e.g. back to the vehicle a guest wanted to book.
  const next = safeNext(params.get("next"));

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const formData = new FormData(e.currentTarget);
    const result = await login(formData);

    if (result?.error) {
      setError(result.error);
      setLoading(false);
    }
    // On success, login() redirects via server action
  }

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-6">
      <div className="w-full max-w-[380px] space-y-8">
        {/* Wordmark */}
        <div className="text-center">
          <h1 className="font-display text-3xl font-bold">
            <span className="text-teal-dark">Siq</span>
            <span className="text-teal">Ride</span>
          </h1>
          <p className="text-sm text-muted mt-1">Ride Siquijor Your Way</p>
        </div>

        <form className="space-y-4" onSubmit={handleSubmit}>
          {next && <input type="hidden" name="next" value={next} />}
          <Input
            label="Email"
            name="email"
            type="email"
            placeholder="you@example.com"
            required
          />
          <Input
            label="Password"
            name="password"
            type="password"
            placeholder="Enter password"
            required
          />

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">
              {error}
            </div>
          )}

          <div className="text-right">
            <Link
              href="/forgot-password"
              className="text-sm text-teal font-medium"
            >
              Forgot password?
            </Link>
          </div>

          <Button fullWidth type="submit" disabled={loading}>
            {loading ? "Logging in..." : "Log In"}
          </Button>
        </form>

        <p className="text-center text-sm text-muted">
          Don&apos;t have an account?{" "}
          <Link
            href={next ? `/register/renter?next=${encodeURIComponent(next)}` : "/register"}
            className="text-teal font-semibold"
          >
            Create Account
          </Link>
        </p>
      </div>
    </div>
  );
}
