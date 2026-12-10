import Link from "next/link";
import { notFound } from "next/navigation";
import { vehiclePlace } from "@/lib/siquijor";
import { TopBar, Card, Badge, Button, Stars, VehicleImg, Avatar } from "@/components/ui";
import { IconMapPin, IconShield } from "@/components/icons";
import { getVehicle, getVehicleReviews } from "@/lib/data/vehicles";
import { checkRenterVerified } from "@/lib/data/bookings";
import { getUnavailableDates } from "@/lib/data/availability";
import { dateRange, dayBefore, parseStay } from "@/lib/format-dates";
import { VerifyGate } from "./verify-gate";
import { GuestBookGate } from "./guest-book-gate";

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ pickup?: string; return?: string }>;
}

export default async function VehicleDetailPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;

  const vehicle = await getVehicle(id);
  if (!vehicle) notFound();

  const [reviews, unavailable] = await Promise.all([getVehicleReviews(id), getUnavailableDates(id)]);
  // status is null when nobody is signed in: guests can browse, and sign up at "Book".
  const { verified, status } = await checkRenterVerified();
  const signedIn = status !== null;

  // Dates from search: is it free for the whole stay? (Return day isn't used.)
  const stay = parseStay(sp.pickup, sp.return);
  const lastDay = stay ? dayBefore(stay.return) : null;
  const clashes =
    stay && lastDay ? unavailable.filter((r) => r.start_date <= lastDay && r.end_date >= stay.pickup) : [];

  const bookingParams = new URLSearchParams();
  bookingParams.set("vehicle_id", id);
  if (sp.pickup) bookingParams.set("pickup", sp.pickup);
  if (sp.return) bookingParams.set("return", sp.return);

  // Where a guest comes back to after signing up or logging in.
  const dateParams = new URLSearchParams();
  if (sp.pickup) dateParams.set("pickup", sp.pickup);
  if (sp.return) dateParams.set("return", sp.return);
  const returnTo = `/renter/vehicles/${id}${dateParams.size ? `?${dateParams}` : ""}`;

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Vehicle Details" back />

      {/* Vehicle image */}
      <div className="h-56">
        <VehicleImg
          src={vehicle.photos[0]?.photo_url ?? null}
          alt={`${vehicle.make} ${vehicle.model}`}
        />
      </div>

      <div className="px-4 py-4 space-y-4">
        <div>
          <div className="flex items-start justify-between">
            <h2 className="text-xl font-bold text-ink">
              {vehicle.make} {vehicle.model}
            </h2>
            <Badge tone="green">Available</Badge>
          </div>
          <div className="flex items-center gap-1 text-sm text-muted mt-1">
            <IconMapPin size={14} />
            {vehiclePlace(vehicle)}
          </div>
        </div>

        {/* Rating */}
        {vehicle.avg_vehicle_rating !== null && (
          <div className="flex items-center gap-2">
            <Stars rating={vehicle.avg_vehicle_rating} />
            <span className="text-sm font-medium">
              {vehicle.avg_vehicle_rating}
            </span>
            <span className="text-xs text-muted">
              ({vehicle.review_count} review{vehicle.review_count !== 1 ? "s" : ""})
            </span>
          </div>
        )}

        {/* Pricing */}
        <Card>
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted">Daily rate</span>
            <span className="text-lg font-bold text-teal">
              ₱{vehicle.daily_rate.toLocaleString()}
            </span>
          </div>
        </Card>

        {/* Details */}
        <Card>
          <h3 className="text-sm font-semibold text-ink mb-3">
            Vehicle Details
          </h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted">Type</span>
              <span className="text-ink font-medium capitalize">
                {vehicle.type}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Plate No.</span>
              <span className="text-ink font-medium flex items-center gap-1">
                <IconShield size={14} className="text-muted" />
                •••• hidden
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Year</span>
              <span className="text-ink font-medium">{vehicle.year}</span>
            </div>
          </div>
        </Card>

        <Card>
          <h3 className="text-sm font-semibold text-ink mb-2">Availability</h3>
          {stay && lastDay && (
            <p
              className={`text-sm rounded-lg px-3 py-2 mb-2 ${
                clashes.length ? "bg-amber-50 text-amber-800" : "bg-green-50 text-green-800"
              }`}
            >
              {clashes.length
                ? `Not free on some of your dates (${clashes
                    .map((r) => dateRange(r.start_date, r.end_date))
                    .join(", ")}). Pick other dates when you book.`
                : `Free for ${dateRange(stay.pickup, lastDay)}: ₱${(vehicle.daily_rate * stay.days).toLocaleString()} for ${stay.days} day${stay.days === 1 ? "" : "s"}.`}
            </p>
          )}
          {unavailable.length === 0 ? (
            <p className="text-sm text-muted">Available any day. The owner confirms each request.</p>
          ) : (
            <p className="text-sm text-muted">
              Not available:{" "}
              <span className="text-ink">{unavailable.map((r) => dateRange(r.start_date, r.end_date)).join(", ")}</span>
            </p>
          )}
        </Card>

        {vehicle.description && (
          <Card>
            <h3 className="text-sm font-semibold text-ink mb-2">Description</h3>
            <p className="text-sm text-muted leading-relaxed">
              {vehicle.description}
            </p>
          </Card>
        )}

        {/* Owner info */}
        {vehicle.owner && (
          <Card>
            <h3 className="text-sm font-semibold text-ink mb-2">
              {vehicle.owner.business_name ? "Rented by" : "Owner"}
            </h3>
            <div className="flex items-center gap-3">
              <Avatar
                name={vehicle.owner.business_name ?? vehicle.owner.full_name}
                src={vehicle.owner.avatar_url}
              />
              <div>
                <p className="text-sm font-medium text-ink">
                  {vehicle.owner.business_name ?? vehicle.owner.full_name}
                </p>
                <p className="text-xs text-muted">
                  {vehicle.owner.business_name
                    ? `Verified rental business · ${vehicle.owner.listed_vehicles} vehicle${vehicle.owner.listed_vehicles === 1 ? "" : "s"} on SiqRide`
                    : "Verified owner"}
                </p>
              </div>
            </div>
          </Card>
        )}

        {/* Reviews */}
        {reviews.length > 0 && (
          <Card>
            <h3 className="text-sm font-semibold text-ink mb-3">Reviews</h3>
            <div className="space-y-4">
              {reviews.map((r: any) => (
                <div key={r.id} className="border-b border-brown/5 pb-3 last:border-0 last:pb-0">
                  <div className="flex items-center gap-2 mb-1">
                    <Avatar
                      name={r.reviewer?.full_name ?? "User"}
                      size="sm"
                      src={r.reviewer?.avatar_url}
                    />
                    <span className="text-sm font-medium text-ink">
                      {r.reviewer?.full_name ?? "User"}
                    </span>
                    <Stars rating={r.vehicle_rating} size={12} />
                  </div>
                  {r.comment && (
                    <p className="text-sm text-muted ml-10">{r.comment}</p>
                  )}
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>

      {/* Fixed bottom CTA */}
      <div className="fixed bottom-16 left-0 right-0 bg-white border-t border-brown/5 px-4 py-3">
        <div className="max-w-[430px] mx-auto flex items-center justify-between">
          <div>
            <span className="text-lg font-bold text-teal">
              ₱{vehicle.daily_rate.toLocaleString()}
            </span>
            <span className="text-xs text-muted">/day</span>
          </div>
          {!signedIn ? (
            <GuestBookGate returnTo={returnTo} />
          ) : verified ? (
            <Link href={`/renter/bookings/new?${bookingParams.toString()}`}>
              <Button>Request to Book</Button>
            </Link>
          ) : status === "pending" ? (
            <Link href={`/renter/verify?next=${encodeURIComponent(returnTo)}`}>
              <Button variant="outline">Verification in review</Button>
            </Link>
          ) : (
            <VerifyGate returnTo={returnTo} status={status} instant={Boolean(process.env.AUTO_VERIFICATION_SECRET)} />
          )}
        </div>
      </div>
    </div>
  );
}
