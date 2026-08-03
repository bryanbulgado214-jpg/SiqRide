import { BottomNav } from "@/components/ui";

export default function OwnerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh pb-16">
      {children}
      <BottomNav role="owner" />
    </div>
  );
}
