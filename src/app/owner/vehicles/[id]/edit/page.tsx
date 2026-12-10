"use client";

import { useState, useEffect } from "react";
import { TOWNS } from "@/lib/siquijor";
import { useRouter, useParams } from "next/navigation";
import {
  TopBar,
  Input,
  Select,
  Textarea,
  Button,
  Field,
  UploadTile,
  useToast,
} from "@/components/ui";
import { getOwnerVehicle, updateVehicle } from "@/lib/data/owner";
import { uploadPrivatePhoto } from "@/lib/upload-photo";

type Papers = { cr: File | null; or: File | null; deed: File | null };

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
    town: "",
    location: "",
    description: "",
  });
  // Review state and papers (00017)
  const [status, setStatus] = useState("");
  const [adminNotes, setAdminNotes] = useState<string | null>(null);
  const [hasPapers, setHasPapers] = useState(false);
  const [papersDue, setPapersDue] = useState<string | null>(null);
  const [originalPlate, setOriginalPlate] = useState("");
  const [userId, setUserId] = useState("");
  const [papers, setPapers] = useState<Papers>({ cr: null, or: null, deed: null });
  const setPaper = (key: keyof Papers) => (file: File | null) => setPapers((p) => ({ ...p, [key]: file }));

  useEffect(() => {
    getOwnerVehicle(vehicleId).then((v) => {
      if (v) {
        setStatus(v.status);
        setAdminNotes(v.admin_notes);
        setHasPapers(!!(v.cr_url && v.or_url));
        setPapersDue(v.papers_due_at);
        setOriginalPlate(v.plate_number);
        setUserId(v.owner_id); // papers go in the owner's own folder
        setForm({
          type: v.type,
          make: v.make,
          model: v.model,
          year: String(v.year),
          plate_number: v.plate_number,
          daily_rate: String(v.daily_rate),
          town: v.town ?? "",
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

    const needsReview = status === "rejected" || status === "draft";
    if (needsReview && !hasPapers && !(papers.cr && papers.or)) {
      setError("Add photos of the vehicle's CR and latest OR.");
      setLoading(false);
      return;
    }
    let result: { error?: string };
    try {
      const upload = (file: File | null, name: string) =>
        file ? uploadPrivatePhoto("vehicle-docs", userId, name, file) : Promise.resolve(null);
      const [cr, or, deed] = await Promise.all([
        upload(papers.cr, "cr"),
        upload(papers.or, "or"),
        upload(papers.deed, "deed"),
      ]);
      if (cr) formData.set("cr_path", cr);
      if (or) formData.set("or_path", or);
      if (deed) formData.set("deed_path", deed);
      if (needsReview) formData.set("resubmit", "1");
      result = await updateVehicle(vehicleId, formData);
    } catch (err) {
      result = { error: err instanceof Error ? err.message : "Couldn't upload the papers. Please try again." };
    }

    if (result.error) {
      setError(result.error);
      setLoading(false);
      return;
    }

    const sentBack =
      ["approved", "inactive", "unavailable"].includes(status) &&
      (papers.cr || papers.or || papers.deed || form.plate_number.trim().toUpperCase() !== originalPlate.toUpperCase());
    toast(
      needsReview || sentBack ? "Sent for review! We'll let you know when it's live." : "Vehicle updated!",
      "success"
    );
    router.push("/owner/vehicles");
    router.refresh();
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
        {status === "rejected" && (
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 mb-5">
            <p className="text-sm font-semibold text-red-700">Please fix this and send it again</p>
            <p className="text-sm text-red-600 mt-0.5">{adminNotes || "Check the details and papers."}</p>
          </div>
        )}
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
          <Select label="Town" value={form.town} onChange={(e) => update("town", e.target.value)} required>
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
            value={form.location}
            onChange={(e) => update("location", e.target.value)}
            placeholder="e.g. Near the port, Poblacion"
            required
          />
          <Textarea
            label="Description"
            value={form.description}
            onChange={(e) => update("description", e.target.value)}
          />

          <section className="space-y-3">
            <div>
              <h2 className="text-sm font-bold text-ink">Registration papers</h2>
              <p className="text-xs text-muted mt-0.5">
                {hasPapers ? "Your CR and OR are on file. " : "Add the vehicle's CR and latest OR. "}
                {["approved", "inactive", "unavailable"].includes(status)
                  ? "New papers or a new plate number send the listing back for review, and it's hidden until we check it."
                  : "Only our team sees them."}
              </p>
              {papersDue && status !== "rejected" && (
                <p className="text-xs text-amber-800 bg-amber-50 rounded-lg px-3 py-2 mt-2">
                  Needed by{" "}
                  {new Date(papersDue).toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" })}
                  , or this listing is hidden from search until you add them.
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={hasPapers ? "New CR" : "CR (Certificate of Registration)"}>
                <UploadTile label="Add photo" capture="environment" onFile={setPaper("cr")} />
              </Field>
              <Field label={hasPapers ? "New OR" : "OR (latest Official Receipt)"}>
                <UploadTile label="Add photo" capture="environment" onFile={setPaper("or")} />
              </Field>
            </div>
            <Field label="Deed of sale (if it isn't registered in your name)">
              <UploadTile label="Add photo" capture="environment" onFile={setPaper("deed")} />
            </Field>
          </section>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">
              {error}
            </div>
          )}

          <Button fullWidth type="submit" disabled={loading}>
            {loading
              ? "Saving..."
              : status === "rejected" || status === "draft"
                ? "Save and send for review"
                : "Save Changes"}
          </Button>
        </form>
      </div>
    </div>
  );
}
