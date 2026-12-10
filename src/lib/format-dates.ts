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
