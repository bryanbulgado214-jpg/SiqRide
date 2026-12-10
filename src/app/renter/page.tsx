import Link from "next/link";
import { Card, SectionTitle, VehicleImg } from "@/components/ui";
import { vehiclePlace } from "@/lib/siquijor";
import { IconMapPin, IconSearch, IconStar, IconTuktuk } from "@/components/icons";
import { isSignedIn } from "@/lib/auth/session";
import { searchVehicles } from "@/lib/data/vehicles";
import { InstallPrompt } from "@/components/install-prompt";

const FEATURED_COUNT = 6;

// Open to guests: tourists who scan a QR code land here and can browse
// without an account. They only sign up when they tap "Book".
export default async function RenterHomePage() {
  const [signedIn, vehicles] = await Promise.all([isSignedIn(), searchVehicles({})]);
  const featured = vehicles.slice(0, FEATURED_COUNT);

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      {/* Header */}
      <div className="bg-gradient-to-br from-brown to-brown-dark px-6 pt-12 pb-8 rounded-b-3xl">
        <p className="text-white/70 text-sm">{signedIn ? "Welcome back" : "Welcome to"}</p>
        <h1 className="text-white text-xl font-bold mt-1">
          <span className="font-display">Siq</span>
          <span className="font-display text-gold">Ride</span>
        </h1>
        <p className="text-white/60 text-xs mt-0.5">Ride Siquijor Your Way</p>
      </div>

      <div className="px-4 -mt-4 space-y-6">
        {/* Quick actions */}
        <div className="grid grid-cols-2 gap-3">
          <Link href="/renter/search">
            <Card className="flex items-center gap-3 hover:border-teal/20 transition-colors">
              <div className="w-10 h-10 bg-teal/10 rounded-xl flex items-center justify-center">
                <IconSearch size={20} className="text-teal" />
              </div>
              <div>
                <p className="text-sm font-semibold text-ink">Find a Ride</p>
                <p className="text-xs text-muted">Search by date</p>
              </div>
            </Card>
          </Link>
          <Link href="/renter/tuktuk">
            <Card className="flex items-center gap-3 hover:border-teal/20 transition-colors">
              <div className="w-10 h-10 bg-gold/10 rounded-xl flex items-center justify-center">
                <IconTuktuk size={20} className="text-gold-dark" />
              </div>
              <div>
                <p className="text-sm font-semibold text-ink">Book Tuktuk</p>
                <p className="text-xs text-muted">Quick trips</p>
              </div>
            </Card>
          </Link>
        </div>

        <InstallPrompt />

        {/* Available vehicles */}
        <div>
          <SectionTitle
            title="Available to Rent"
            action={
              vehicles.length > FEATURED_COUNT ? (
                <Link href="/renter/search/results" className="text-sm text-teal font-medium">
                  See all
                </Link>
              ) : undefined
            }
          />
          {featured.length === 0 ? (
            <Card>
              <p className="text-sm text-muted text-center py-6">
                No vehicles listed yet. Check back soon!
              </p>
            </Card>
          ) : (
            <div className="space-y-3">
              {featured.map((v) => (
                <Link key={v.id} href={`/renter/vehicles/${v.id}`} className="block">
                  <Card padding={false} className="overflow-hidden flex">
                    <div className="w-28 h-24 shrink-0">
                      <VehicleImg src={v.photos[0]?.photo_url ?? null} alt={`${v.make} ${v.model}`} />
                    </div>
                    <div className="flex-1 min-w-0 p-3 flex flex-col justify-between">
                      <div>
                        <h3 className="text-sm font-semibold text-ink truncate">
                          {v.make} {v.model}
                        </h3>
                        <div className="flex items-center gap-1 text-xs text-muted mt-0.5">
                          <IconMapPin size={12} />
                          <span className="truncate">{vehiclePlace(v)}</span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1 text-xs text-muted">
                          {v.avg_vehicle_rating !== null ? (
                            <>
                              <IconStar size={12} className="text-gold fill-gold" />
                              {v.avg_vehicle_rating} ({v.review_count})
                            </>
                          ) : (
                            "New"
                          )}
                        </span>
                        <span className="text-teal font-bold text-sm">
                          ₱{v.daily_rate.toLocaleString()}
                          <span className="text-xs font-normal text-muted">/day</span>
                        </span>
                      </div>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </div>

        {signedIn ? (
          <div>
            <SectionTitle
              title="Recent Bookings"
              action={
                <Link href="/renter/bookings" className="text-sm text-teal font-medium">
                  See all
                </Link>
              }
            />
            <Card>
              <p className="text-sm text-muted text-center py-6">No recent bookings</p>
            </Card>
          </div>
        ) : (
          <p className="text-center text-sm text-muted">
            No account needed to look around. Already have one?{" "}
            <Link href="/login" className="text-teal font-semibold">
              Log in
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
