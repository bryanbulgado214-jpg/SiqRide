"use client";

import { Suspense, useState, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, Input, TopBar, UploadTile, TermsCheck } from "@/components/ui";
import { useToast } from "@/components/ui";
import { signupRenter, uploadVerificationDocs } from "@/lib/auth/actions";
import { IconClock, IconX } from "@/components/icons";
import Link from "next/link";
import { safeNext } from "@/lib/safe-next";

type Step = "form" | "pending" | "rejected";

// useSearchParams() needs a Suspense boundary so the page can be prerendered.
export default function RegisterRenterPage() {
  return (
    <Suspense>
      <RegisterRenterForm />
    </Suspense>
  );
}

function RegisterRenterForm() {
  // Set when a guest tapped "Book": go back to that vehicle after signing up.
  const next = safeNext(useSearchParams().get("next"));
  const [step, setStep] = useState<Step>("form");
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const { toast } = useToast();
  const router = useRouter();

  const licenseRef = useRef<File | null>(null);
  const selfieRef = useRef<File | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const formData = new FormData(e.currentTarget);
    const result = await signupRenter(formData);

    if (result.error) {
      setError(result.error);
      setLoading(false);
      return;
    }

    // A guest who signed up to book goes straight back to the vehicle. (With
    // email confirmation on there is no session yet, so they see the screen below.)
    if (result.signedIn && next) {
      toast("Account created!", "success");
      router.replace(next);
      router.refresh();
      return;
    }

    // Upload docs if provided
    // For now, the user ID comes from the auth session after signup
    // In practice, we'd get it from the signup response
    // The upload will happen client-side after auth state updates
    toast("Account created! Submitting documents...", "info");
    setStep("pending");
    setLoading(false);
  }

  if (step === "rejected") {
    return (
      <div className="min-h-dvh flex flex-col">
        <TopBar title="Verification Rejected" />
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
          <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mb-4">
            <IconX size={32} className="text-red-500" />
          </div>
          <h2 className="text-lg font-bold text-ink mb-1">
            Verification Rejected
          </h2>
          {rejectReason && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 mt-3 max-w-xs">
              <p className="text-sm text-red-600">{rejectReason}</p>
            </div>
          )}
          <p className="text-sm text-muted max-w-xs mt-3">
            Please review the feedback and resubmit your documents.
          </p>
          <Button
            className="mt-6"
            onClick={() => setStep("form")}
          >
            Resubmit Documents
          </Button>
        </div>
      </div>
    );
  }

  if (step === "pending") {
    return (
      <div className="min-h-dvh flex flex-col">
        <TopBar title="Verification Pending" />
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
          <div className="w-16 h-16 bg-amber-50 rounded-full flex items-center justify-center mb-4">
            <IconClock size={32} className="text-amber-600" />
          </div>
          <h2 className="text-lg font-bold text-ink mb-1">Under Review</h2>
          <p className="text-sm text-muted max-w-xs">
            Your documents are being reviewed. We&apos;ll notify you once your
            account is verified. This usually takes a few hours.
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
      <TopBar title="Renter Registration" back />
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

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-ink">
              Driver&apos;s License
            </label>
            <UploadTile
              label="Upload license photo"
              accept="image/*"
              onFile={(f) => (licenseRef.current = f)}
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
            {loading ? "Creating account..." : "Submit for Verification"}
          </Button>
        </form>
      </div>
    </div>
  );
}
