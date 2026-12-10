import { BottomNav } from "@/components/ui";
import { isSignedIn } from "@/lib/auth/session";

export default async function RenterLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const signedIn = await isSignedIn();

  return (
    <div className="min-h-dvh pb-16">
      {children}
      <BottomNav role="renter" guest={!signedIn} />
    </div>
  );
}
