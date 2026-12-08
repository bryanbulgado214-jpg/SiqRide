"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Button } from "@/components/ui";

/**
 * "Book" for guests: browsing needs no account, booking does. Both options come
 * back to this vehicle (with the chosen dates) afterwards via ?next=.
 */
export function GuestBookGate({ returnTo }: { returnTo: string }) {
  const [open, setOpen] = useState(false);
  const next = encodeURIComponent(returnTo);

  useEffect(() => {
    if (open) document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      <Button onClick={() => setOpen(true)}>Book This Ride</Button>
      {/* Portal: the "Book" bar is a fixed element below the bottom nav, so a sheet
          rendered inside it would be covered by the nav. */}
      {open && createPortal(
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0 bg-brown/40" onClick={() => setOpen(false)} />
          <div className="relative w-full max-w-[430px] bg-white rounded-t-3xl p-6 pb-8 animate-[slideUp_0.2s_ease-out]">
            <div className="w-10 h-1 bg-brown/10 rounded-full mx-auto mb-4" />
            <h3 className="text-lg font-bold text-ink mb-1">Create an account to book</h3>
            <p className="text-sm text-muted mb-6">
              It takes a few minutes. You&apos;ll also verify your driver&apos;s license
              once, so owners know who&apos;s riding. We&apos;ll bring you right back here.
            </p>
            <div className="space-y-3">
              <Link href={`/register/renter?next=${next}`} className="block">
                <Button fullWidth>Create Account</Button>
              </Link>
              <Link href={`/login?next=${next}`} className="block">
                <Button fullWidth variant="outline">
                  I already have an account
                </Button>
              </Link>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
