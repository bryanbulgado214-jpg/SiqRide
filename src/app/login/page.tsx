"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input } from "@/components/ui";
import { useToast } from "@/components/ui";
import { login } from "@/lib/auth/actions";

export default function LoginPage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { toast } = useToast();
  const router = useRouter();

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
          <Link href="/register" className="text-teal font-semibold">
            Create Account
          </Link>
        </p>
      </div>
    </div>
  );
}
