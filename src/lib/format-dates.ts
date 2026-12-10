/** Today in Siquijor (UTC+8), as YYYY-MM-DD. */
export function manilaToday() {
  return new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
}

/** "Dec 12" for a YYYY-MM-DD date (no time-zone shift). */
export function shortDate(d: string) {
  return new Date(d + "T00:00:00").toLocaleDateString("en-PH", { month: "short", day: "numeric" });
}

/** "Dec 12–14" / "Dec 12" for an inclusive range. */
export function dateRange(start: string, end: string) {
  return start === end ? shortDate(start) : `${shortDate(start)}–${shortDate(end)}`;
}

/** The day before a YYYY-MM-DD date. */
export function dayBefore(d: string) {
  const x = new Date(d + "T00:00:00Z");
  x.setUTCDate(x.getUTCDate() - 1);
  return x.toISOString().slice(0, 10);
}

/** The day after a YYYY-MM-DD date. */
export function dayAfter(d: string) {
  const x = new Date(d + "T00:00:00Z");
  x.setUTCDate(x.getUTCDate() + 1);
  return x.toISOString().slice(0, 10);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A rental stay from search params: pickup today or later, return after
 * pickup (the return day isn't charged, as in bookings). Null if either date
 * is missing or doesn't make sense.
 */
export function parseStay(pickup?: string | null, ret?: string | null) {
  if (!pickup || !ret || !ISO_DATE.test(pickup) || !ISO_DATE.test(ret)) return null;
  if (pickup < manilaToday() || ret <= pickup) return null;
  const days = Math.round((Date.parse(ret + "T00:00:00Z") - Date.parse(pickup + "T00:00:00Z")) / 86_400_000);
  if (!Number.isFinite(days) || days < 1 || days > 90) return null;
  return { pickup, return: ret, days };
}
