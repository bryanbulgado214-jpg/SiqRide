"use client";

import { useState, useEffect } from "react";
import { useRouter, useParams } from "next/navigation";
import { TopBar, Card, Button, useToast } from "@/components/ui";
import { getBooking, BookingWithDetails } from "@/lib/data/bookings";
import { createPayment } from "@/lib/data/payments";

export default function PaymentPage() {
  const router = useRouter();
  const params = useParams();
  const { toast } = useToast();
  const bookingId = params.id as string;

  const [booking, setBooking] = useState<BookingWithDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getBooking(bookingId).then(setBooking);
  }, [bookingId]);

  async function handlePay() {
    setLoading(true);
    setError("");

    const result = await createPayment(bookingId);

    if (result.error) {
      setError(result.error);
      setLoading(false);
      return;
    }

    toast("Payment successful!", "success");
    router.push(`/renter/bookings/${bookingId}`);
  }

  if (!booking) {
    return (
      <div className="max-w-[430px] mx-auto pb-24">
        <TopBar title="Payment" back />
        <div className="px-4 py-6 text-center text-muted text-sm">
          Loading...
        </div>
      </div>
    );
  }

  if (booking.status !== "accepted_awaiting_payment") {
    return (
      <div className="max-w-[430px] mx-auto pb-24">
        <TopBar title="Payment" back />
        <div className="px-4 py-6 text-center text-muted text-sm">
          This booking is not awaiting payment.
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Payment" back />
      <div className="px-4 py-6 space-y-4">
        <Card>
          <h3 className="text-sm font-semibold text-ink mb-3">
            Booking Summary
          </h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted">Vehicle</span>
              <span className="text-ink">
                {booking.vehicle?.make} {booking.vehicle?.model}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Duration</span>
              <span className="text-ink">
                {booking.duration_days} day
                {booking.duration_days !== 1 ? "s" : ""}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Daily rate</span>
              <span className="text-ink">
                ₱{booking.daily_rate.toLocaleString()}
              </span>
            </div>
            <hr className="border-brown/10" />
            <div className="flex justify-between font-bold">
              <span className="text-ink">Total</span>
              <span className="text-teal">
                ₱{booking.total_amount.toLocaleString()}
              </span>
            </div>
          </div>
        </Card>

        <Card>
          <h3 className="text-sm font-semibold text-ink mb-3">
            Payment Method
          </h3>
          <div className="space-y-3">
            <label className="flex items-center gap-3 p-3 bg-teal/5 border border-teal/20 rounded-xl cursor-pointer">
              <input
                type="radio"
                name="method"
                defaultChecked
                className="text-teal"
              />
              <div>
                <p className="text-sm font-medium text-ink">
                  Mock Payment (Beta)
                </p>
                <p className="text-xs text-muted">For testing purposes</p>
              </div>
            </label>
            <div className="flex items-center gap-3 p-3 bg-sand rounded-xl opacity-50">
              <input
                type="radio"
                name="method"
                disabled
                className="text-muted"
              />
              <div>
                <p className="text-sm font-medium text-ink">
                  Xendit / PayMongo
                </p>
                <p className="text-xs text-muted">Coming soon</p>
              </div>
            </div>
          </div>
        </Card>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">
            {error}
          </div>
        )}

        <Button fullWidth onClick={handlePay} disabled={loading}>
          {loading
            ? "Processing..."
            : `Pay ₱${booking.total_amount.toLocaleString()}`}
        </Button>
      </div>
    </div>
  );
}
