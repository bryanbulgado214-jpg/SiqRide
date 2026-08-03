interface StatCardProps {
  label: string;
  value: string | number;
  icon?: React.ReactNode;
  trend?: string;
}

export function StatCard({ label, value, icon, trend }: StatCardProps) {
  return (
    <div className="bg-gradient-to-br from-brown to-brown-dark rounded-2xl p-4 text-white">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-white/70">{label}</p>
          <p className="text-2xl font-bold mt-1">{value}</p>
          {trend && <p className="text-xs text-gold-soft mt-1">{trend}</p>}
        </div>
        {icon && <div className="text-white/40">{icon}</div>}
      </div>
    </div>
  );
}
