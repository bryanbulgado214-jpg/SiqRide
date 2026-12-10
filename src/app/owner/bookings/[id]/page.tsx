import { notFound } from "next/navigation";
import { TopBar, Card, StatusBadge, Avatar, Countdown } from "@/components/ui";
import { IconClock } from "@/components/icons";
import { getOwnerBookingDetail, getPickupLicense } from "@/lib/data/owner";
import { OwnerBookingActions } from "./actions";
import { PickupCheck } from "./pickup-check";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function OwnerBookingDetailPage({ params }: Props) {
  const { id } = await params;
  const booking = await getOwnerBookingDetail(id);
  if (!booking) notFound();
  const pickupLicense =
    booking.status === "paid_confirmed" ? await getPickupLicense(id) : null;

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Booking Details" back />
      <div className="px-4 py-4 space-y-4">
        {/* Status */}
        <Card>
          <div className="flex justify-between items-center mb-2">
            <h3 className="font-semibold text-ink text-sm">
              Booking #{id.slice(0, 8)}
            </h3>
            <StatusBadge status={booking.status} />
          </div>
          {booking.status === "pending_owner_response" &&
            booking.request_expires_at && (
              <div className="flex items-center gap-2 text-sm text-amber-600">
                <IconClock size={16} />
                <span>Respond within</span>
                <Countdown expiresAt={booking.request_expires_at} />
              </div>
            )}
          {booking.decline_reason && (
            <p className="text-sm text-red-500 mt-2">
              Decline reason: {booking.decline_reason}
            </p>
          )}
        </Card>

        {/* Renter */}
        {booking.renter && (
          <Card>
            <h4 className="text-sm font-semibold text-ink mb-2">Renter</h4>
            <div className="flex items-center gap-3">
              <Avatar
                name={booking.renter.full_name}
                src={booking.renter.avatar_url}
              />
              <p className="text-sm font-medium text-ink">
                {booking.renter.full_name}
              </p>
            </div>
          </Card>
        )}

        {/* Vehicle */}
        <Card>
          <h4 className="text-sm font-semibold text-ink mb-2">Vehicle</h4>
          <p className="text-sm text-ink">
            {booking.vehicle?.make} {booking.vehicle?.model}
          </p>
          <p className="text-xs text-muted capitalize mt-0.5">
            {booking.vehicle?.type}
          </p>
        </Card>

        {/* Details */}
        <Card>
          <h4 className="text-sm font-semibold text-ink mb-2">Details</h4>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted">Pick-up</span>
              <span className="text-ink">
                {new Date(booking.pickup_date).toLocaleDateString("en-PH", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Return</span>
              <span className="text-ink">
                {new Date(booking.return_date).toLocaleDateString("en-PH", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </span>
            </div>
            {booking.pickup_location && (
              <div className="flex justify-between">
                <span className="text-muted">Pick-up location</span>
                <span className="text-ink">{booking.pickup_location}</span>
              </div>
            )}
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

        {booking.status === "paid_confirmed" && (
          <PickupCheck
            bookingId={id}
            license={pickupLicense}
            checkedAt={booking.license_checked_at}
          />
        )}

        {/* Actions */}
        <OwnerBookingActions
          bookingId={id}
          status={booking.status}
          licenseChecked={Boolean(booking.license_checked_at)}
        />
      </div>
    </div>
  );
}
