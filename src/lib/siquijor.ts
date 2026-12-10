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
