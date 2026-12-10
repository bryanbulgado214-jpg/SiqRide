import type { MetadataRoute } from "next";

// Served at /manifest.webmanifest. Lets tourists who arrive by QR code "Add to
// Home Screen" and open SiqRide full-screen like an app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "SiqRide: Ride Siquijor Your Way",
    short_name: "SiqRide",
    description: "Rent scooters from local owners or book a tuktuk in Siquijor, Philippines.",
    start_url: "/renter",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#FFFFFF",
    theme_color: "#0E6E6E",
    lang: "en",
    categories: ["travel", "navigation"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
