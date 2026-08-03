"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { Button, Input, Select, TopBar, UploadTile, TermsCheck } from "@/components/ui";
import { useToast } from "@/components/ui";
import { signupOwnerDriver } from "@/lib/auth/actions";
import { IconClock, IconX } from "@/components/icons";

type Step = "form" | "pending" | "rejected";

export default function RegisterOwnerDriverPage() {
  const [step, setStep] = useState<Step>("form");
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const { toast } = useToast();

  const idRef = useRef<File | null>(null);
  const selfieRef = useRef<File | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const formData = new FormData(e.currentTarget);
    const result = await signupOwnerDriver(formData);

    if (result.error) {
      setError(result.error);
      setLoading(false);
      return;
    }

    toast("Application submitted!", "info");
    setStep("pending");
    setLoading(false);
  }

  if (step === "rejected") {
    return (
      <div className="min-h-dvh flex flex-col">
        <TopBar title="Application Rejected" />
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
          <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mb-4">
            <IconX size={32} className="text-red-500" />
          </div>
          <h2 className="text-lg font-bold text-ink mb-1">
            Application Rejected
          </h2>
          {rejectReason && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 mt-3 max-w-xs">
              <p className="text-sm text-red-600">{rejectReason}</p>
            </div>
          )}
          <p className="text-sm text-muted max-w-xs mt-3">
            Please review the feedback and resubmit your application.
          </p>
          <Button className="mt-6" onClick={() => setStep("form")}>
            Resubmit Application
          </Button>
        </div>
      </div>
    );
  }

  if (step === "pending") {
    return (
      <div className="min-h-dvh flex flex-col">
        <TopBar title="Approval Pending" />
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
          <div className="w-16 h-16 bg-amber-50 rounded-full flex items-center justify-center mb-4">
            <IconClock size={32} className="text-amber-600" />
          </div>
          <h2 className="text-lg font-bold text-ink mb-1">Under Review</h2>
          <p className="text-sm text-muted max-w-xs">
            Your application is being reviewed by our admin team. We&apos;ll
            notify you once approved.
          </p>
          <Link href="/login">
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
          <Input
            label="Full Name"
            name="full_name"
            placeholder="Juan Dela Cruz"
            required
          />
          <Input
            label="Email"
            name="email"
            type="email"
            placeholder="you@example.com"
            required
          />
          <Input
            label="Phone Number"
            name="phone"
            type="tel"
            placeholder="+63 9XX XXX XXXX"
            required
          />
          <Input
            label="Password"
            name="password"
            type="password"
            placeholder="Create password (min. 6 characters)"
            required
            minLength={6}
          />

          <Select label="Role" name="owner_role">
            <option value="owner">Vehicle Owner</option>
            <option value="driver">Tuktuk Driver</option>
            <option value="both">Both</option>
          </Select>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-ink">
              Valid ID
            </label>
            <UploadTile
              label="Upload valid ID"
              accept="image/*"
              onFile={(f) => (idRef.current = f)}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-ink">
              Selfie Verification
            </label>
            <UploadTile
              label="Take a selfie"
              accept="image/*"
              onFile={(f) => (selfieRef.current = f)}
            />
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">
              {error}
            </div>
          )}

          <TermsCheck checked={agreed} onChange={setAgreed} />

          <Button fullWidth type="submit" disabled={!agreed || loading}>
            {loading ? "Submitting..." : "Submit Application"}
          </Button>
        </form>
      </div>
    </div>
  );
}
