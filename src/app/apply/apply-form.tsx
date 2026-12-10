"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Select, UploadTile, useToast } from "@/components/ui";
import { submitOwnerApplication } from "@/lib/data/owner-application";
import { uploadPrivatePhoto } from "@/lib/upload-photo";

const ID_TYPES = [
  ["drivers_license", "Driver's license"],
  ["philsys", "National ID (PhilSys)"],
  ["passport", "Passport"],
  ["umid", "UMID"],
  ["postal", "Postal ID"],
  ["voters", "Voter's ID"],
  ["prc", "PRC ID"],
  ["other", "Other government ID"],
] as const;

const TOWNS = ["Siquijor", "Larena", "Enrique Villanueva", "Maria", "Lazi", "San Juan"];

const REG_TYPES = [
  ["dti", "DTI (sole proprietor)"],
  ["sec", "SEC (corporation or partnership)"],
  ["cda", "CDA (cooperative)"],
] as const;

interface Defaults {
  fullName: string;
  phone: string;
  ownerRole: "owner" | "driver" | "both";
  idType: string;
  municipality: string;
  address: string;
  accountType: "individual" | "business";
  businessName: string;
  businessRegType: string;
  businessRegNumber: string;
  fleetSize: string;
}

type Photos = { front: File | null; back: File | null; selfie: File | null; permit: File | null };

export function ApplyForm({ userId, defaults }: { userId: string; defaults: Defaults }) {
  const router = useRouter();
  const { toast } = useToast();
  const [ownerRole, setOwnerRole] = useState(defaults.ownerRole);
  const [accountType, setAccountType] = useState(defaults.accountType);
  const [photos, setPhotos] = useState<Photos>({ front: null, back: null, selfie: null, permit: null });
  const isBusiness = accountType === "business";
  const [stage, setStage] = useState<"idle" | "uploading" | "submitting">("idle");
  const [error, setError] = useState("");
  const drives = ownerRole !== "owner";

  const setPhoto = (key: keyof Photos) => (file: File | null) => setPhotos((p) => ({ ...p, [key]: file }));

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const form = new FormData(e.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();

    if (!photos.front) return setError("Add a photo of the front of your ID.");
    if (!photos.selfie) return setError("Add a selfie so we can match you to your ID.");
    if (isBusiness && !photos.permit) return setError("Add a photo of your mayor's or business permit.");
    if (isBusiness && ownerRole === "driver") {
      return setError('A rental business rents out vehicles: choose "Rent out scooters" or "Both".');
    }

    try {
      setStage("uploading");
      const [idFrontPath, idBackPath, selfiePath, permitPath] = await Promise.all([
        uploadPrivatePhoto("ids", userId, "id-front", photos.front),
        photos.back ? uploadPrivatePhoto("ids", userId, "id-back", photos.back) : Promise.resolve(null),
        uploadPrivatePhoto("selfies", userId, "owner-selfie", photos.selfie),
        isBusiness && photos.permit
          ? uploadPrivatePhoto("ids", userId, "business-permit", photos.permit)
          : Promise.resolve(null),
      ]);
      setStage("submitting");
      const result = await submitOwnerApplication({
        fullName: text("full_name"),
        phone: text("phone"),
        ownerRole,
        idType: text("id_type"),
        idFrontPath,
        idBackPath,
        selfiePath,
        municipality: text("municipality"),
        address: text("address"),
        accountType,
        business:
          isBusiness && permitPath
            ? {
                name: text("business_name"),
                regType: text("business_reg_type"),
                regNumber: text("business_reg_number"),
                permitPath,
                fleetSize: Number(text("fleet_size")),
              }
            : null,
      });
      if (result.error) {
        setError(result.error);
        setStage("idle");
        return;
      }
      toast("Application sent!", "success");
      setStage("idle");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setStage("idle");
    }
  }

  const busy = stage !== "idle";

  return (
    <form className="space-y-6" onSubmit={handleSubmit}>
      <section className="space-y-2">
        <h2 className="text-sm font-bold text-ink">Who&apos;s applying?</h2>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Who's applying">
          {(
            [
              ["individual", "Just me", "I rent out my own scooter or two"],
              ["business", "Rental business", "A shop with a fleet, registered with DTI, SEC or CDA"],
            ] as const
          ).map(([value, title, hint]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={accountType === value}
              onClick={() => {
                setAccountType(value);
                if (value === "business" && ownerRole === "driver") setOwnerRole("owner");
              }}
              className={`text-left rounded-xl border px-3 py-2.5 transition-colors ${
                accountType === value ? "border-teal bg-teal/5" : "border-brown/15 bg-white"
              }`}
            >
              <span className="block text-sm font-semibold text-ink">{title}</span>
              <span className="block text-xs text-muted mt-0.5">{hint}</span>
            </button>
          ))}
        </div>
      </section>

      {isBusiness && (
        <section className="space-y-4">
          <h2 className="text-sm font-bold text-ink">Your business</h2>
          <Input
            label="Business name"
            name="business_name"
            defaultValue={defaults.businessName}
            placeholder="e.g. Lazi Scooter Rentals"
            required
            minLength={2}
            maxLength={80}
          />
          <Select label="Registered with" name="business_reg_type" defaultValue={defaults.businessRegType} required>
            <option value="" disabled>
              Choose one
            </option>
            {REG_TYPES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Input
            label="Registration number"
            name="business_reg_number"
            defaultValue={defaults.businessRegNumber}
            placeholder="As on your certificate"
            autoCapitalize="characters"
            required
            minLength={3}
            maxLength={40}
          />
          <Input
            label="How many vehicles do you rent out?"
            name="fleet_size"
            type="number"
            inputMode="numeric"
            min={1}
            max={500}
            defaultValue={defaults.fleetSize}
            required
          />
          <Field label="Mayor's / business permit (this year's)">
            <UploadTile label="Add photo" capture="environment" onFile={setPhoto("permit")} />
          </Field>
          <p className="text-xs text-muted">
            You&apos;ll add each scooter after you&apos;re approved, with its CR and OR. Our team checks every one.
          </p>
        </section>
      )}

      <section className="space-y-4">
        <h2 className="text-sm font-bold text-ink">{isBusiness ? "About you (the owner)" : "About you"}</h2>
        <Input label="Full name (as on your ID)" name="full_name" defaultValue={defaults.fullName} autoComplete="name" required minLength={2} />
        <Input label="Mobile number" name="phone" type="tel" defaultValue={defaults.phone} placeholder="09XX XXX XXXX" autoComplete="tel" required />
        <Select label="I want to" value={ownerRole} onChange={(e) => setOwnerRole(e.target.value as Defaults["ownerRole"])}>
          <option value="owner">Rent out scooters</option>
          {!isBusiness && <option value="driver">Drive a tuktuk</option>}
          <option value="both">{isBusiness ? "Rent out scooters and drive a tuktuk" : "Both"}</option>
        </Select>
        <Select label="Town" name="municipality" defaultValue={defaults.municipality} required>
          <option value="" disabled>
            Where are you based?
          </option>
          {TOWNS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>
        <Input label="Barangay / street (optional)" name="address" defaultValue={defaults.address} placeholder="e.g. Brgy. Tigbawan" maxLength={200} />
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-bold text-ink">Government ID</h2>
        <Select label="Which ID?" name="id_type" defaultValue={drives ? "drivers_license" : defaults.idType} key={drives ? "drives" : "owns"} required>
          <option value="" disabled>
            Choose your ID
          </option>
          {ID_TYPES.filter(([value]) => !drives || value === "drivers_license").map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        {drives && <p className="text-xs text-muted">Tuktuk drivers carry passengers, so we need your driver&apos;s license.</p>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Front">
            <UploadTile label="Add photo" capture="environment" onFile={setPhoto("front")} />
          </Field>
          <Field label="Back (if any)">
            <UploadTile label="Add photo" capture="environment" onFile={setPhoto("back")} />
          </Field>
        </div>
        <p className="text-xs text-muted">All four corners in the photo, and the text readable.</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-bold text-ink">Selfie</h2>
        <UploadTile label="Take a selfie" capture="user" onFile={setPhoto("selfie")} />
        <p className="text-xs text-muted">Face the camera in good light, without sunglasses or a cap.</p>
      </section>

      {error && <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">{error}</div>}

      <Button fullWidth type="submit" disabled={busy}>
        {stage === "uploading" ? "Uploading photos..." : stage === "submitting" ? "Sending..." : "Send application"}
      </Button>
    </form>
  );
}
