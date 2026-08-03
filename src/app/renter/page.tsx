import Link from "next/link";
import { Card, SectionTitle } from "@/components/ui";
import { IconSearch, IconTuktuk } from "@/components/icons";

export default function RenterHomePage() {
  return (
    <div className="max-w-[430px] mx-auto pb-24">
      {/* Header */}
      <div className="bg-gradient-to-br from-brown to-brown-dark px-6 pt-12 pb-8 rounded-b-3xl">
        <p className="text-white/70 text-sm">Welcome back</p>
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
                <p className="text-xs text-muted">Browse vehicles</p>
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

        {/* Recent bookings placeholder */}
        <div>
          <SectionTitle title="Recent Bookings" action={
            <Link href="/renter/bookings" className="text-sm text-teal font-medium">
              See all
            </Link>
          } />
          <Card>
            <p className="text-sm text-muted text-center py-6">
              No recent bookings
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
