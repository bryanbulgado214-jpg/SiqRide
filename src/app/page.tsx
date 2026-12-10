import { redirect } from "next/navigation";

// Tourists arrive by QR code and should see scooters straight away, without an
// account. /renter is open to guests; the proxy sends signed-in owners and
// admins on to their own home.
export default function RootPage() {
  redirect("/renter");
}
