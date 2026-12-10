import { redirect } from "next/navigation";

interface Props {
  params: Promise<{ id: string }>;
}

// Renters pay the owner at pickup now (00013); the booking page shows how.
// Kept so links in older notifications still land somewhere useful.
export default async function PaymentPage({ params }: Props) {
  const { id } = await params;
  redirect(`/renter/bookings/${id}`);
}
