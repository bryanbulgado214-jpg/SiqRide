import { BottomNav } from "@/components/ui";

export default function RenterLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh pb-16">
      {children}
      <BottomNav role="renter" />
    </div>
  );
}
