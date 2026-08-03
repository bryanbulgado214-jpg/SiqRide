interface VehicleImgProps {
  src?: string | null;
  alt?: string;
  className?: string;
}

export function VehicleImg({ src, alt = "Vehicle", className = "" }: VehicleImgProps) {
  if (src) {
    return (
      <img
        src={src}
        alt={alt}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 400 240"
      className={`w-full h-full ${className}`}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="veh-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0E6E6E" />
          <stop offset="100%" stopColor="#064E4E" />
        </linearGradient>
      </defs>
      <rect width="400" height="240" fill="url(#veh-sky)" />
      {/* Sun */}
      <circle cx="320" cy="60" r="30" fill="#CBD424" opacity="0.8" />
      {/* Island */}
      <ellipse cx="200" cy="210" rx="180" ry="60" fill="#123A37" />
      {/* Palm trunk */}
      <path d="M140 210 Q145 150 150 120" stroke="#2A5C57" strokeWidth="6" fill="none" />
      {/* Palm leaves */}
      <ellipse cx="140" cy="110" rx="35" ry="12" fill="#6E8F8A" transform="rotate(-20 140 110)" />
      <ellipse cx="160" cy="105" rx="30" ry="10" fill="#7FB5B4" transform="rotate(15 160 105)" />
      <ellipse cx="135" cy="118" rx="28" ry="9" fill="#6E8F8A" transform="rotate(-40 135 118)" />
      {/* Road */}
      <rect x="0" y="200" width="400" height="40" fill="#0B2926" rx="4" />
      <line x1="20" y1="220" x2="100" y2="220" stroke="#CBD424" strokeWidth="2" strokeDasharray="10 8" opacity="0.4" />
      <line x1="140" y1="220" x2="260" y2="220" stroke="#CBD424" strokeWidth="2" strokeDasharray="10 8" opacity="0.4" />
      <line x1="300" y1="220" x2="380" y2="220" stroke="#CBD424" strokeWidth="2" strokeDasharray="10 8" opacity="0.4" />
    </svg>
  );
}
