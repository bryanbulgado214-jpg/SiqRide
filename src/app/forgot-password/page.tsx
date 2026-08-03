"use client";

import { useState } from "react";
import { Button, Input, TopBar } from "@/components/ui";
import { forgotPassword } from "@/lib/auth/actions";

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const formData = new FormData(e.currentTarget);
    const result = await forgotPassword(formData);

    if (result.error) {
      setError(result.error);
      setLoading(false);
    } else {
      setEmail(formData.get("email") as string);
      setSent(true);
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <div className="min-h-dvh flex flex-col">
        <TopBar title="Forgot Password" back />
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
          <div className="w-16 h-16 bg-emerald-50 rounded-full flex items-center justify-center mb-4">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>
          <h2 className="text-lg font-bold text-ink mb-1">Check your email</h2>
          <p className="text-sm text-muted max-w-xs">
            We&apos;ve sent a password reset link to <strong>{email}</strong>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex flex-col">
      <TopBar title="Forgot Password" back />
      <div className="flex-1 px-6 pt-8 max-w-[430px] mx-auto w-full">
        <p className="text-sm text-muted mb-6">
          Enter your email address and we&apos;ll send you a link to reset your
          password.
        </p>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <Input
            label="Email"
            name="email"
            type="email"
            placeholder="you@example.com"
            required
          />
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">
              {error}
            </div>
          )}
          <Button fullWidth type="submit" disabled={loading}>
            {loading ? "Sending..." : "Send Reset Link"}
          </Button>
        </form>
      </div>
    </div>
  );
}
