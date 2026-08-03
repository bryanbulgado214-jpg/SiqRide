"use client";

import { IconStar, IconStarFilled } from "@/components/icons";

interface StarsProps {
  rating: number;
  max?: number;
  size?: number;
}

export function Stars({ rating, max = 5, size = 16 }: StarsProps) {
  return (
    <div className="flex gap-0.5">
      {Array.from({ length: max }, (_, i) =>
        i < Math.round(rating) ? (
          <IconStarFilled key={i} size={size} className="text-gold" />
        ) : (
          <IconStar key={i} size={size} className="text-brown/20" />
        )
      )}
    </div>
  );
}

interface StarInputProps {
  value: number;
  onChange: (v: number) => void;
  max?: number;
  size?: number;
}

export function StarInput({ value, onChange, max = 5, size = 28 }: StarInputProps) {
  return (
    <div className="flex gap-1">
      {Array.from({ length: max }, (_, i) => (
        <button
          key={i}
          type="button"
          onClick={() => onChange(i + 1)}
          className="focus:outline-none"
        >
          {i < value ? (
            <IconStarFilled size={size} className="text-gold" />
          ) : (
            <IconStar size={size} className="text-brown/20 hover:text-gold/60" />
          )}
        </button>
      ))}
    </div>
  );
}
