const gradients = [
  "from-teal to-teal-dark",
  "from-brown to-brown-mid",
  "from-teal-soft to-teal",
  "from-gold-dark to-gold",
];

interface AvatarProps {
  name: string;
  size?: "sm" | "md" | "lg";
  src?: string | null;
}

const sizes = {
  sm: "w-8 h-8 text-xs",
  md: "w-10 h-10 text-sm",
  lg: "w-14 h-14 text-lg",
};

export function Avatar({ name, size = "md", src }: AvatarProps) {
  const initials = name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const gradientIdx =
    name.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0) %
    gradients.length;

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={`${sizes[size]} rounded-full object-cover`}
      />
    );
  }

  return (
    <div
      className={`${sizes[size]} rounded-full bg-gradient-to-br ${gradients[gradientIdx]} flex items-center justify-center text-white font-semibold`}
    >
      {initials}
    </div>
  );
}
