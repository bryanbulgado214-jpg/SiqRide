/**
 * Returns `next` if it is a path on this site (e.g. "/renter/vehicles/123?pickup=..."),
 * otherwise null. Use it for every ?next= redirect so a link can't send people
 * to another website after they log in or sign up.
 */
export function safeNext(next: unknown): string | null {
  if (typeof next !== "string") return null;
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return null;
  return next;
}

/** Pages under /renter that guests can open without an account. */
export function isGuestBrowsable(pathname: string): boolean {
  return (
    pathname === "/renter" ||
    pathname === "/renter/search" ||
    pathname === "/renter/search/results" ||
    /^\/renter\/vehicles\/[^/]+$/.test(pathname)
  );
}
