import Link from "next/link";

export default function LandingPage() {
  return (
    <div className="relative min-h-dvh flex flex-col">
      {/* Landing mockup image — full-bleed */}
      <div className="flex-1 relative">
        <img
          src="/landing-page-mockup.png"
          alt="SiqRide — Ride Siquijor Your Way"
          className="w-full h-full object-cover"
        />

        {/* Invisible tap targets over the mockup buttons */}
        <Link
          href="/login"
          className="absolute left-0 right-0"
          style={{ top: "79.8%", bottom: "14%" }}
        >
          <span className="sr-only">Log In</span>
        </Link>
        <Link
          href="/register"
          className="absolute left-0 right-0"
          style={{ top: "87.7%", bottom: "6.1%" }}
        >
          <span className="sr-only">Create Account</span>
        </Link>
      </div>
    </div>
  );
}
