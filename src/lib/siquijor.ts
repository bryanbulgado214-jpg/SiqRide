// Where SiqRide operates. Same box as the bookings.chk_pickup_point constraint (00015).
export const SIQUIJOR_BOUNDS = { south: 8.95, north: 9.4, west: 123.38, east: 123.85 };
export const SIQUIJOR_CENTER: [number, number] = [9.18, 123.58];

export interface LatLng {
  lat: number;
  lng: number;
}

export function isOnSiquijor(p: LatLng) {
  const b = SIQUIJOR_BOUNDS;
  return p.lat >= b.south && p.lat <= b.north && p.lng >= b.west && p.lng <= b.east;
}

/** Opens directions in Google Maps (app or web) for the owner or renter. */
export function googleMapsLink(p: LatLng) {
  return `https://www.google.com/maps/search/?api=1&query=${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
}

/** The six towns on the island (vehicles.town, owner applications). */
export const TOWNS = ["Siquijor", "Larena", "Enrique Villanueva", "Maria", "Lazi", "San Juan"] as const;
export type Town = (typeof TOWNS)[number];

export function isTown(value: unknown): value is Town {
  return typeof value === "string" && (TOWNS as readonly string[]).includes(value);
}

/** Roughly each town's centre (poblacion), for the map of search results. */
export const TOWN_CENTERS: Record<Town, LatLng> = {
  Siquijor: { lat: 9.2135, lng: 123.5153 },
  Larena: { lat: 9.2489, lng: 123.5917 },
  "Enrique Villanueva": { lat: 9.2731, lng: 123.6411 },
  Maria: { lat: 9.1978, lng: 123.6553 },
  Lazi: { lat: 9.1278, lng: 123.6356 },
  "San Juan": { lat: 9.1653, lng: 123.4931 },
};

/** "Lazi · Near the church", or just the location when it already names the town. */
export function vehiclePlace(v: { town?: string | null; location: string }): string {
  if (!v.town || v.location.toLowerCase().includes(v.town.toLowerCase())) return v.location;
  return `${v.town} · ${v.location}`;
}
