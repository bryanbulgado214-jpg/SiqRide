import { BadgeTone, STATUS_TONE_MAP, STATUS_LABEL_MAP } from "@/lib/types";

const toneClasses: Record<BadgeTone, string> = {
  gray: "bg-gray-100 text-gray-600",
  amber: "bg-amber-50 text-amber-600",
  green: "bg-emerald-50 text-emerald-600",
  red: "bg-red-50 text-red-600",
  blue: "bg-blue-50 text-blue-600",
  purple: "bg-purple-50 text-purple-600",
};

const dotClasses: Record<BadgeTone, string> = {
  gray: "bg-gray-400",
  amber: "bg-amber-500",
  green: "bg-emerald-500",
  red: "bg-red-500",
  blue: "bg-blue-500",
  purple: "bg-purple-500",
};

interface BadgeProps {
  tone: BadgeTone;
  children: React.ReactNode;
  className?: string;
}

export function Badge({ tone, children, className = "" }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-full ${toneClasses[tone]} ${className}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${dotClasses[tone]}`} />
      {children}
    </span>
  );
}

interface StatusBadgeProps {
  status: string;
  /** Overrides the shared label (e.g. tuktuk rides vs. scooter bookings). */
  label?: string;
  className?: string;
}

export function StatusBadge({ status, label: labelOverride, className }: StatusBadgeProps) {
  const tone = STATUS_TONE_MAP[status] ?? "gray";
  const label = labelOverride ?? STATUS_LABEL_MAP[status] ?? status.replace(/_/g, " ");
  return (
    <Badge tone={tone} className={className}>
      {label}
    </Badge>
  );
}
