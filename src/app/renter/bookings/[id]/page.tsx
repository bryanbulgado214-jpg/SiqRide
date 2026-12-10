import Link from "next/link";
import { notFound } from "next/navigation";
import { TopBar, Card, StatusBadge, Avatar } from "@/components/ui";
import { IconClock, IconMapPin, IconShield } from "@/components/icons";
import { getBooking } from "@/lib/data/bookings";
import { hasReview } from "@/lib/data/reviews";
import { getPayAtPickup } from "@/lib/data/pickup";
import { BookingCountdown } from "./countdown-section";
import { CancelButton } from "./cancel-button";
import { PickupConfirm, ReturnConfirm } from "./pickup-actions";
import { PickupPointView } from "@/components/map/pickup-point-view";
import { manilaToday } from "@/lib/format-dates";


/** 09171234567 → 0917 123 4567 */
function formatMobile(n: string) {
  return n.replace(/^(\d{4})(\d{3})(\d{4})$/, "$1 $2 $3");
}

interface Props {
  params: Promise<{ id: string }>;
}

export default async function BookingDetailPage({ params }: Props) {
  const { id } = await params;
  const booking = await getBooking(id);
  if (!booking) notFound();

  const today = manilaToday();
  const confirmed = booking.status === "accepted_awaiting_payment";
  const started = booking.status === "paid_confirmed" || booking.status === "completed";
  const payTo = confirmed ? await getPayAtPickup(id) : null;

  // Before pickup the renter can cancel; from the pickup date they confirm or report a no-show instead.
  const canCancel =
    booking.status === "pending_owner_response" || (confirmed && today < booking.pickup_date);
  const askPickup = confirmed && today >= booking.pickup_date && !booking.renter_pickup_confirmed_at;
  const askReturn =
    started && !booking.renter_returned_on && (booking.status === "completed" || today >= booking.return_date);

  const showPlate = confirmed || started;

  // One review per completed booking (the database enforces both).
  const canReview = booking.status === "completed" && !(await hasReview(id));

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Booking Details" back />
      <div className="px-4 py-4 space-y-4">
        {/* Status */}
        <Card>
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-semibold text-ink text-sm">
              Booking #{id.slice(0, 8)}
            </h3>
            <StatusBadge status={booking.status} />
          </div>
          {booking.status === "pending_owner_response" &&
            booking.request_expires_at && (
              <BookingCountdown expiresAt={booking.request_expires_at} />
            )}
          {booking.decline_reason && (
            <p className="text-sm text-red-500 mt-2">
              Reason: {booking.decline_reason}
            </p>
          )}
          {booking.no_show_by && (
            <p className="text-sm text-red-500 mt-2">
              {booking.no_show_by === "owner"
                ? "You reported that the owner didn't show up. SiqRide has been told."
                : "The owner reported that you didn't pick up the scooter. If that's wrong, contact SiqRide support."}
            </p>
          )}
          {confirmed && booking.renter_pickup_confirmed_at && (
            <p className="text-sm text-ink mt-2 flex items-start gap-2">
              <IconClock size={16} className="text-amber-600 shrink-0 mt-0.5" />
              Thanks for confirming. We&apos;ve asked the owner to record your payment.
            </p>
          )}
          {booking.status === "paid_confirmed" && (
            <p className="text-sm text-ink mt-2">
              Enjoy the ride! Return the scooter by{" "}
              {new Date(booking.return_date).toLocaleDateString("en-PH", { month: "short", day: "numeric" })}.
            </p>
          )}
        </Card>

        {confirmed && (
          <Card>
            <h4 className="text-sm font-semibold text-ink mb-1">Pay the owner at pickup</h4>
            <p className="text-2xl font-bold text-teal">₱{booking.total_amount.toLocaleString()}</p>
            <p className="text-sm text-muted mb-3">Nothing to pay now. Pay when you get the scooter.</p>
            <ul className="space-y-2 text-sm">
              {(payTo?.accepts_cash ?? true) && (
                <li className="flex justify-between gap-3">
                  <span className="text-ink font-medium">Cash</span>
                  <span className="text-muted">Philippine pesos</span>
                </li>
              )}
              {payTo?.gcash_number && (
                <li className="flex justify-between gap-3">
                  <span className="text-ink font-medium">GCash</span>
                  <span className="text-muted text-right">
                    <span className="font-mono text-ink">{formatMobile(payTo.gcash_number)}</span> · {payTo.gcash_name}
                  </span>
                </li>
              )}
              {payTo?.maya_number && (
                <li className="flex justify-between gap-3">
                  <span className="text-ink font-medium">Maya</span>
                  <span className="text-muted text-right">
                    <span className="font-mono text-ink">{formatMobile(payTo.maya_number)}</span> · {payTo.maya_name}
                  </span>
                </li>
              )}
            </ul>
            <p className="text-sm text-ink mt-3 flex items-start gap-2">
              <IconShield size={16} className="text-teal shrink-0 mt-0.5" />
              Bring your driver&apos;s license: the owner checks it before handing over the scooter. Only pay once you
              have the scooter. Arrange the time and place in{" "}
              <Link href="/renter/messages" className="font-semibold text-teal">
                Messages
              </Link>
              .
            </p>
          </Card>
        )}

        {booking.pickup_lat != null && booking.pickup_lng != null && (
          <Card>
            <h4 className="text-sm font-semibold text-ink mb-2">Pickup point</h4>
            <PickupPointView point={{ lat: booking.pickup_lat, lng: booking.pickup_lng }} note={booking.pickup_location} />
          </Card>
        )}

        {askPickup && <PickupConfirm bookingId={id} />}
        {askReturn && (
          <ReturnConfirm bookingId={id} returnDate={booking.return_date} pickupDate={booking.pickup_date} today={today} />
        )}

        {/* Vehicle info */}
        <Card>
          <h4 className="text-sm font-semibold text-ink mb-2">Vehicle</h4>
          <div className="flex gap-3 items-center">
            <div className="w-14 h-14 bg-gradient-to-br from-teal to-teal-dark rounded-xl shrink-0" />
            <div>
              <p className="font-medium text-ink text-sm">
                {booking.vehicle?.make} {booking.vehicle?.model}
              </p>
              <div className="flex items-center gap-1 text-xs text-muted">
                <IconMapPin size={12} />
                {booking.vehicle?.location}
              </div>
              {showPlate ? (
                <p className="text-xs text-ink mt-0.5 font-medium">
                  Plate: {booking.vehicle?.plate_number}
                </p>
              ) : (
                <p className="text-xs text-muted mt-0.5 flex items-center gap-1">
                  <IconShield size={12} />
                  Plate shown once the owner confirms
                </p>
              )}
            </div>
          </div>
        </Card>

        {/* Owner */}
        {booking.owner && (
          <Card>
            <h4 className="text-sm font-semibold text-ink mb-2">Owner</h4>
            <div className="flex items-center gap-3">
              <Avatar
                name={booking.owner.full_name}
                src={booking.owner.avatar_url}
              />
              <p className="text-sm font-medium text-ink">
                {booking.owner.full_name}
              </p>
            </div>
          </Card>
        )}

        {/* Booking details */}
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
            {booking.pickup_location && booking.pickup_lat == null && (
              <div className="flex justify-between">
                <span className="text-muted">Pick-up location</span>
                <span className="text-ink">{booking.pickup_location}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-muted">Duration</span>
              <span className="text-ink">
                {booking.duration_days} day{booking.duration_days !== 1 ? "s" : ""}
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

        {/* Actions */}
        {canCancel && <CancelButton bookingId={id} />}

        {canReview && (
          <Link
            href={`/renter/bookings/${id}/review`}
            className="block w-full bg-teal text-white text-center py-3 text-sm font-semibold rounded-xl hover:bg-teal-dark transition-colors"
          >
            Rate &amp; Review Your Ride
          </Link>
        )}
      </div>
    </div>
  );
}
