"use client";

import { useState, useEffect } from "react";
import { useRouter, useParams } from "next/navigation";
import {
  TopBar,
  Input,
  Select,
  Textarea,
  Button,
  useToast,
} from "@/components/ui";
import { getOwnerVehicle, updateVehicle } from "@/lib/data/owner";

export default function EditVehiclePage() {
  const router = useRouter();
  const params = useParams();
  const { toast } = useToast();
  const vehicleId = params.id as string;

  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    type: "",
    make: "",
    model: "",
    year: "",
    plate_number: "",
    daily_rate: "",
    location: "",
    description: "",
  });

  useEffect(() => {
    getOwnerVehicle(vehicleId).then((v) => {
      if (v) {
        setForm({
          type: v.type,
          make: v.make,
          model: v.model,
          year: String(v.year),
          plate_number: v.plate_number,
          daily_rate: String(v.daily_rate),
          location: v.location,
          description: v.description ?? "",
        });
      }
      setFetching(false);
    });
  }, [vehicleId]);

  function update(field: string, value: string) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const formData = new FormData();
    Object.entries(form).forEach(([k, v]) => formData.set(k, v));

    const result = await updateVehicle(vehicleId, formData);

    if (result.error) {
      setError(result.error);
      setLoading(false);
      return;
    }

    toast("Vehicle updated!", "success");
    router.push("/owner/vehicles");
  }

  if (fetching) {
    return (
      <div className="max-w-[430px] mx-auto pb-24">
        <TopBar title="Edit Vehicle" back />
        <div className="px-4 py-6 text-center text-muted text-sm">Loading...</div>
      </div>
    );
  }

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Edit Vehicle" back />
      <div className="px-4 py-6">
        <form className="space-y-5" onSubmit={handleSubmit}>
          <Select
            label="Vehicle Type"
            value={form.type}
            onChange={(e) => update("type", e.target.value)}
          >
            <option value="scooter">Scooter</option>
            <option value="motorcycle">Motorcycle</option>
            <option value="car">Car</option>
          </Select>
          <Input
            label="Make / Brand"
            value={form.make}
            onChange={(e) => update("make", e.target.value)}
            required
          />
          <Input
            label="Model"
            value={form.model}
            onChange={(e) => update("model", e.target.value)}
            required
          />
          <Input
            label="Year"
            type="number"
            value={form.year}
            onChange={(e) => update("year", e.target.value)}
            required
          />
          <Input
            label="Plate Number"
            value={form.plate_number}
            onChange={(e) => update("plate_number", e.target.value)}
            required
          />
          <Input
            label="Daily Rate (₱)"
            type="number"
            value={form.daily_rate}
            onChange={(e) => update("daily_rate", e.target.value)}
            required
          />
          <Input
            label="Location"
            value={form.location}
            onChange={(e) => update("location", e.target.value)}
            required
          />
          <Textarea
            label="Description"
            value={form.description}
            onChange={(e) => update("description", e.target.value)}
          />

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">
              {error}
            </div>
          )}

          <Button fullWidth type="submit" disabled={loading}>
            {loading ? "Saving..." : "Save Changes"}
          </Button>
        </form>
      </div>
    </div>
  );
}
