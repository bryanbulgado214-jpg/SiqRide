"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Field, UploadTile, useToast } from "@/components/ui";
import { submitVerification } from "@/lib/data/verification";
import { uploadVerificationPhoto } from "@/lib/verification/upload-photo";

interface Defaults {
  fullName: string;
  phone: string;
  licenseNumber: string;
  licenseExpiry: string;
  emergencyName: string;
  emergencyPhone: string;
  emergencyRelationship: string;
}

interface Props {
  userId: string;
  /** Where to go once verified: the vehicle and dates they picked. */
  next: string | null;
  /** Automatic checks are on: the answer comes back right away. */
  instant: boolean;
  defaults: Defaults;
}

type Photos = { front: File | null; back: File | null; selfie: File | null };

/** Tomorrow in Siquijor (UTC+8), the earliest expiry date we accept. */
function tomorrowInManila() {
  const d = new Date(Date.now() + 8 * 3600_000);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function VerifyForm({ userId, next, instant, defaults }: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [photos, setPhotos] = useState<Photos>({ front: null, back: null, selfie: null });
  const [stage, setStage] = useState<"idle" | "uploading" | "submitting">("idle");
  const [error, setError] = useState("");

  const setPhoto = (key: keyof Photos) => (file: File | null) =>
    setPhotos((p) => ({ ...p, [key]: file }));

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const form = new FormData(e.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();

    if (!photos.front || !photos.back) {
      setError("Add photos of the front and back of your driver's license.");
      return;
    }
    if (!photos.selfie) {
      setError("Add a selfie so the admin can match you to your license.");
      return;
    }

    try {
      setStage("uploading");
      const [licenseFrontPath, licenseBackPath, selfiePath] = await Promise.all([
        uploadVerificationPhoto("licenses", userId, "license-front", photos.front),
        uploadVerificationPhoto("licenses", userId, "license-back", photos.back),
        uploadVerificationPhoto("selfies", userId, "selfie", photos.selfie),
      ]);

      setStage("submitting");
      const result = await submitVerification({
        fullName: text("full_name"),
        phone: text("phone"),
        licenseFrontPath,
        licenseBackPath,
        selfiePath,
        licenseNumber: text("license_number"),
        licenseExpiry: text("license_expiry"),
        emergencyName: text("emergency_name"),
        emergencyPhone: text("emergency_phone"),
        emergencyRelationship: text("emergency_relationship"),
      });
      if (result.error) {
        setError(result.error);
        setStage("idle");
        return;
      }
      if (result.status === "approved") {
        toast("You're verified! You can book now.", "success");
        if (next) {
          router.replace(next); // back to the scooter and dates they picked
          return;
        }
      } else if (result.status === "rejected") {
        toast("Please fix the details and send again", "error");
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        toast("Sent for review", "success");
      }
      // The form stays mounted across the refresh (e.g. to fix a typo and send
      // again), so it must not stay busy.
      setStage("idle");
      router.refresh(); // the page shows the new status (or the fix-it note and form)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setStage("idle");
    }
  }

  const busy = stage !== "idle";

  return (
    <form className="space-y-6" onSubmit={handleSubmit}>
      <section className="space-y-4">
        <h2 className="text-sm font-bold text-ink">Your details</h2>
        <Input
          label="Full name (as on your license)"
          name="full_name"
          defaultValue={defaults.fullName}
          autoComplete="name"
          required
          minLength={2}
        />
        <Input
          label="Mobile number"
          name="phone"
          type="tel"
          defaultValue={defaults.phone}
          placeholder="+63 9XX XXX XXXX"
          autoComplete="tel"
          required
        />
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-bold text-ink">Driver&apos;s license</h2>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Front">
            <UploadTile label="Add photo" onFile={setPhoto("front")} />
          </Field>
          <Field label="Back">
            <UploadTile label="Add photo" onFile={setPhoto("back")} />
          </Field>
        </div>
        <Input
          label="License number"
          name="license_number"
          defaultValue={defaults.licenseNumber}
          placeholder="e.g. N01-23-456789"
          autoCapitalize="characters"
          required
          minLength={4}
          maxLength={30}
        />
        <Input
          label="Expiry date"
          name="license_expiry"
          type="date"
          defaultValue={defaults.licenseExpiry}
          min={tomorrowInManila()}
          required
        />
        <p className="text-xs text-muted">
          A license from any country is fine. Make sure all four corners are in the photo and the text is readable.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-bold text-ink">Selfie</h2>
        <UploadTile label="Take a selfie" capture="user" onFile={setPhoto("selfie")} />
        <p className="text-xs text-muted">Face the camera in good light, without sunglasses or a cap.</p>
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-bold text-ink">Emergency contact</h2>
        <Input
          label="Name"
          name="emergency_name"
          defaultValue={defaults.emergencyName}
          required
          minLength={2}
        />
        <Input
          label="Phone number"
          name="emergency_phone"
          type="tel"
          defaultValue={defaults.emergencyPhone}
          placeholder="Include the country code if not Philippine"
          required
        />
        <Input
          label="Relationship (optional)"
          name="emergency_relationship"
          defaultValue={defaults.emergencyRelationship}
          placeholder="e.g. Partner, parent, friend"
          maxLength={40}
        />
      </section>

      <p className="text-xs text-muted">
        Your license and selfie are stored privately and only used to verify you.
        {instant && " Your license photos are checked automatically by an AI service (Anthropic's Claude)."}
        {" "}The owner sees your license photo when you pick up the scooter.
      </p>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">{error}</div>
      )}

      <Button fullWidth type="submit" disabled={busy}>
        {stage === "uploading"
          ? "Uploading photos..."
          : stage === "submitting"
            ? instant
              ? "Checking your license..."
              : "Sending..."
            : instant
              ? "Verify my license"
              : "Submit for review"}
      </Button>
    </form>
  );
}
