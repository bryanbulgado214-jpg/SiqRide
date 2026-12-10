import type { Metadata } from "next";

export const metadata: Metadata = { title: "Offline · SiqRide" };

// Shown by the service worker (public/sw.js) when a page can't load. It's
// cached once, so it must not need the network or a signed-in user.
export default function OfflinePage() {
  return (
    <main className="max-w-[430px] mx-auto min-h-dvh flex flex-col items-center justify-center px-6 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element -- cached by the service worker; next/image needs the network */}
      <img src="/icons/icon-192.png" alt="SiqRide" width={72} height={72} className="mb-5" />
      <h1 className="font-display text-2xl font-bold text-ink mb-2">You&apos;re offline</h1>
      <p className="text-sm text-muted mb-6 max-w-xs">
        SiqRide needs a connection to show scooters and your bookings. Move somewhere with signal or Wi-Fi and try
        again.
      </p>
      {/* A plain link reloads the page you were opening */}
      <a href="" className="bg-teal text-white text-sm font-semibold rounded-xl px-6 py-3">
        Try again
      </a>
      <p className="text-xs text-muted mt-6">
        Already booked? Your owner&apos;s number is in the booking and in your email alerts.
      </p>
    </main>
  );
}
