"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Button } from "./button";

interface ConfirmSheetProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  confirmVariant?: "primary" | "danger";
  loading?: boolean;
  /** Extra content between the description and the buttons, e.g. a reason field. */
  children?: React.ReactNode;
  /** Disables the confirm button, e.g. until a required reason is filled in. */
  confirmDisabled?: boolean;
}

export function ConfirmSheet({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  confirmVariant = "primary",
  loading,
  children,
  confirmDisabled,
}: ConfirmSheetProps) {
  useEffect(() => {
    if (open) document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  if (!open) return null;

  // Portal to <body> so a sheet opened from inside a fixed bar (such as the
  // "Book" bar on a vehicle page) is not covered by the bottom nav.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div className="absolute inset-0 bg-brown/40" onClick={onClose} />
      <div className="relative w-full max-w-[430px] bg-white rounded-t-3xl p-6 pb-8 animate-[slideUp_0.2s_ease-out]">
        <div className="w-10 h-1 bg-brown/10 rounded-full mx-auto mb-4" />
        <h3 className="text-lg font-bold text-ink mb-1">{title}</h3>
        {description && (
          <p className="text-sm text-muted mb-6">{description}</p>
        )}
        {children && <div className="mb-6">{children}</div>}
        <div className="flex gap-3">
          <Button variant="outline" fullWidth onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={confirmVariant === "danger" ? "danger" : "primary"}
            fullWidth
            onClick={onConfirm}
            disabled={loading || confirmDisabled}
          >
            {loading ? "..." : confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
