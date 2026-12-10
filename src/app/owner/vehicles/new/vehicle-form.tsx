"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Input, Select, Textarea, Button, Field, UploadTile, useToast } from "@/components/ui";
import { createVehicle } from "@/lib/data/owner";
import { uploadPrivatePhoto } from "@/lib/upload-photo";
import { TOWNS } from "@/lib/siquijor";

interface Defaults {
  type: string;
  make: string;
  model: string;
  year: string;
  dailyRate: string;
  town: string;
  location: string;
  description: string;
}

type Files = {
  front: File | null;
  side: File | null;
  cr: File | null;
  or: File | null;
  deed: File | null;
};

export function VehicleForm({ userId, defaults }: { userId: string; defaults: Defaults | null }) {
  const router = useRouter();
  const { toast } = useToast();
  const [files, setFiles] = useState<Files>({ front: null, side: null, cr: null, or: null, deed: null });
  const [notInMyName, setNotInMyName] = useState(false);
  const [stage, setStage] = useState<"idle" | "uploading" | "saving">("idle");
  const [error, setError] = useState("");
  const setFile = (key: keyof Files) => (file: File | null) => setFiles((f) => ({ ...f, [key]: file }));

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const form = new FormData(e.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();

    if (!files.front && !files.side) return setError("Add at least one photo of the vehicle.");
    if (!files.cr || !files.or) return setError("Add photos of the vehicle's CR and latest OR.");
    if (notInMyName && !files.deed) return setError("Add a photo of the deed of sale.");

    try {
      setStage("uploading");
      const photos = [files.front, files.side].filter((f): f is File => !!f);
      const [photoPaths, crPath, orPath, deedPath] = await Promise.all([
        Promise.all(photos.map((f, i) => uploadPrivatePhoto("vehicle-photos", userId, `vehicle-${i}`, f))),
        uploadPrivatePhoto("vehicle-docs", userId, "cr", files.cr),
        uploadPrivatePhoto("vehicle-docs", userId, "or", files.or),
        notInMyName && files.deed ? uploadPrivatePhoto("vehicle-docs", userId, "deed", files.deed) : Promise.resolve(null),
      ]);
      setStage("saving");
      const result = await createVehicle({
        type: text("type"),
        make: text("make"),
        model: text("model"),
        year: text("year"),
        plateNumber: text("plate_number"),
        dailyRate: text("daily_rate"),
        town: text("town"),
        location: text("location"),
        description: text("description"),
        photoPaths,
        crPath,
        orPath,
        deedPath,
      });
      if (result.error) {
        setError(result.error);
        setStage("idle");
        return;
      }
      toast("Sent for review! We'll let you know when it's live.", "success");
      router.push("/owner/vehicles");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setStage("idle");
    }
  }

  const busy = stage !== "idle";

  return (
    <form className="space-y-5" onSubmit={handleSubmit}>
      <Select label="Vehicle Type" name="type" defaultValue={defaults?.type ?? "scooter"} required>
        <option value="scooter">Scooter</option>
        <option value="motorcycle">Motorcycle</option>
        <option value="car">Car</option>
      </Select>
      <Input label="Make / Brand" name="make" defaultValue={defaults?.make} placeholder="e.g. Honda" required />
      <Input label="Model" name="model" defaultValue={defaults?.model} placeholder="e.g. Click 125i" required />
      <Input label="Year" name="year" type="number" defaultValue={defaults?.year} placeholder="e.g. 2023" required />
      <Input
        label="Plate Number"
        name="plate_number"
        placeholder="e.g. 123 ABC"
        autoCapitalize="characters"
        autoFocus={!!defaults}
        required
      />
      <Input
        label="Daily Rate (₱)"
        name="daily_rate"
        type="number"
        defaultValue={defaults?.dailyRate}
        placeholder="500"
        required
      />
      <Select label="Town" name="town" defaultValue={defaults?.town ?? ""} required>
        <option value="" disabled>
          Where renters pick it up
        </option>
        {TOWNS.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </Select>
      <Input
        label="Area or landmark"
        name="location"
        defaultValue={defaults?.location}
        placeholder="e.g. Near the port, Poblacion"
        required
      />
      <Textarea
        label="Description"
        name="description"
        defaultValue={defaults?.description}
        placeholder="Describe your vehicle..."
      />

      <div className="space-y-1.5">
        <label className="block text-sm font-medium text-ink">Vehicle Photos</label>
        <div className="grid grid-cols-2 gap-3">
          <UploadTile label="Front view" onFile={setFile("front")} />
          <UploadTile label="Side view" onFile={setFile("side")} />
        </div>
        <p className="text-xs text-muted">Show the plate number in one of the photos.</p>
      </div>

      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-bold text-ink">Registration papers</h2>
          <p className="text-xs text-muted mt-0.5">
            Only our team sees these. We check every vehicle is registered before it goes live.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="CR (Certificate of Registration)">
            <UploadTile label="Add photo" capture="environment" onFile={setFile("cr")} />
          </Field>
          <Field label="OR (latest Official Receipt)">
            <UploadTile label="Add photo" capture="environment" onFile={setFile("or")} />
          </Field>
        </div>
        <label className="flex items-start gap-2 text-sm text-ink">
          <input
            type="checkbox"
            className="mt-0.5 accent-teal"
            checked={notInMyName}
            onChange={(e) => setNotInMyName(e.target.checked)}
          />
          <span>
            It isn&apos;t registered in my name or my business&apos;s name
            <span className="block text-xs text-muted">For example, bought second-hand and not transferred yet</span>
          </span>
        </label>
        {notInMyName && (
          <Field label="Deed of sale">
            <UploadTile label="Add photo" capture="environment" onFile={setFile("deed")} />
          </Field>
        )}
      </section>

      {error && <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">{error}</div>}

      <Button fullWidth type="submit" disabled={busy}>
        {stage === "uploading" ? "Uploading photos..." : stage === "saving" ? "Saving..." : "Submit for Approval"}
      </Button>
    </form>
  );
}
