"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { TopBar, Card, Button, StarInput, Textarea } from "@/components/ui";
import { submitReview } from "@/lib/data/reviews";
import { useToast } from "@/components/ui";

export default function ReviewPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { toast } = useToast();
  const [vehicleRating, setVehicleRating] = useState(0);
  const [ownerRating, setOwnerRating] = useState(0);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit() {
    setLoading(true);
    const fd = new FormData();
    fd.set("booking_id", params.id);
    fd.set("vehicle_rating", String(vehicleRating));
    fd.set("owner_rating", String(ownerRating));
    if (comment.trim()) fd.set("comment", comment.trim());

    const result = await submitReview(fd);
    setLoading(false);

    if (result.error) {
      toast(result.error, "error");
      return;
    }

    toast("Review submitted! Thank you.", "success");
    router.push(`/renter/bookings/${params.id}`);
  }

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Leave a Review" back />
      <div className="px-4 py-6 space-y-4">
        <Card>
          <h3 className="text-sm font-semibold text-ink mb-3">
            Rate the Vehicle
          </h3>
          <StarInput value={vehicleRating} onChange={setVehicleRating} />
        </Card>

        <Card>
          <h3 className="text-sm font-semibold text-ink mb-3">
            Rate the Owner
          </h3>
          <StarInput value={ownerRating} onChange={setOwnerRating} />
        </Card>

        <Textarea
          label="Comments (optional)"
          placeholder="Share your experience..."
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />

        <Button
          fullWidth
          disabled={vehicleRating === 0 || ownerRating === 0 || loading}
          onClick={handleSubmit}
        >
          {loading ? "Submitting..." : "Submit Review"}
        </Button>
      </div>
    </div>
  );
}
