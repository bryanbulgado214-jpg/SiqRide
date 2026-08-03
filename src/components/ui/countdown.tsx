"use client";

import { useEffect, useState } from "react";

interface CountdownProps {
  expiresAt: string | Date;
  onExpire?: () => void;
  className?: string;
}

export function Countdown({ expiresAt, onExpire, className = "" }: CountdownProps) {
  const [remaining, setRemaining] = useState(() => calcRemaining(expiresAt));

  useEffect(() => {
    const interval = setInterval(() => {
      const r = calcRemaining(expiresAt);
      setRemaining(r);
      if (r <= 0) {
        clearInterval(interval);
        onExpire?.();
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [expiresAt, onExpire]);

  if (remaining <= 0) {
    return <span className={`text-red-500 font-medium ${className}`}>Expired</span>;
  }

  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;

  return (
    <span className={`font-mono font-semibold tabular-nums ${className}`}>
      {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
    </span>
  );
}

function calcRemaining(expiresAt: string | Date): number {
  const diff = new Date(expiresAt).getTime() - Date.now();
  return Math.max(0, Math.floor(diff / 1000));
}
