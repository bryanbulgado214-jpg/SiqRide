"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  TopBar,
  Input,
  Select,
  Textarea,
  Button,
  UploadTile,
  useToast,
} from "@/components/ui";
import { createVehicle } from "@/lib/data/owner";

export default function NewVehiclePage() {
  const router = useRouter();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [photos, setPhotos] = useState<(File | null)[]>([null, null]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const form = e.currentTarget;
    const formData = new FormData(form);

    // Remove default photo entries, add our managed ones
    formData.delete("photos");
    photos.forEach((p) => {
      if (p) formData.append("photos", p);
    });

    const result = await createVehicle(formData);

    if (result.error) {
      setError(result.error);
      setLoading(false);
      return;
    }

    toast("Vehicle submitted for approval!", "success");
    router.push("/owner/vehicles");
  }

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Add Vehicle" back />
      <div className="px-4 py-6">
        <form className="space-y-5" onSubmit={handleSubmit}>
          <Select label="Vehicle Type" name="type" required>
            <option value="scooter">Scooter</option>
            <option value="motorcycle">Motorcycle</option>
            <option value="car">Car</option>
          </Select>
          <Input label="Make / Brand" name="make" placeholder="e.g. Honda" required />
          <Input label="Model" name="model" placeholder="e.g. Click 125i" required />
          <Input
            label="Year"
            name="year"
            type="number"
            placeholder="e.g. 2023"
            required
          />
          <Input
            label="Plate Number"
            name="plate_number"
            placeholder="ABC 1234"
            required
          />
          <Input
            label="Daily Rate (₱)"
            name="daily_rate"
            type="number"
            placeholder="500"
            required
          />
          <Input
            label="Location"
            name="location"
            placeholder="San Juan, Siquijor"
            required
          />
          <Textarea
            label="Description"
            name="description"
            placeholder="Describe your vehicle..."
          />

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-ink">
              Vehicle Photos
            </label>
            <div className="grid grid-cols-2 gap-3">
              <UploadTile
                label="Front view"
                onFile={(f) => setPhotos((p) => [f, p[1]])}
              />
              <UploadTile
                label="Side view"
                onFile={(f) => setPhotos((p) => [p[0], f])}
              />
            </div>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">
              {error}
            </div>
          )}

          <Button fullWidth type="submit" disabled={loading}>
            {loading ? "Submitting..." : "Submit for Approval"}
          </Button>
        </form>
      </div>
    </div>
  );
}
