import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Fraunces } from "next/font/google";
import { Providers } from "./providers";
import { ServiceWorker } from "@/components/service-worker";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plus-jakarta",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-fraunces",
});

export const metadata: Metadata = {
  title: "SiqRide — Ride Siquijor Your Way",
  description:
    "Rent scooters, motorcycles & cars or book tuktuk rides in Siquijor, Philippines.",
  applicationName: "SiqRide",
  // iPhone "Add to Home Screen": opens full-screen with this name and icon
  appleWebApp: { capable: true, title: "SiqRide", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#0E6E6E",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${plusJakarta.variable} ${fraunces.variable}`}>
      <body className="min-h-dvh font-sans antialiased">
        <Providers>{children}</Providers>
        <ServiceWorker />
      </body>
    </html>
  );
}
