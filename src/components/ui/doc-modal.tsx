"use client";

import { useEffect } from "react";
import { IconX, IconChevronLeft, IconChevronRight } from "@/components/icons";

interface DocModalProps {
  open: boolean;
  onClose: () => void;
  images: string[];
  currentIndex: number;
  onNavigate: (index: number) => void;
  title?: string;
}

export function DocModal({ open, onClose, images, currentIndex, onNavigate, title }: DocModalProps) {
  useEffect(() => {
    if (open) document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  if (!open || images.length === 0) return null;

  return (
    <div className="fixed inset-0 z-50 bg-brown-dark/95 flex flex-col">
      <div className="flex items-center justify-between px-4 h-14">
        <h3 className="text-white font-semibold text-sm">
          {title ?? `Document ${currentIndex + 1} of ${images.length}`}
        </h3>
        <button onClick={onClose} className="text-white/70 hover:text-white p-1">
          <IconX size={22} />
        </button>
      </div>

      <div className="flex-1 flex items-center justify-center px-4 relative">
        {images.length > 1 && currentIndex > 0 && (
          <button
            onClick={() => onNavigate(currentIndex - 1)}
            className="absolute left-2 p-2 text-white/60 hover:text-white"
          >
            <IconChevronLeft size={28} />
          </button>
        )}

        <img
          src={images[currentIndex]}
          alt={`Document ${currentIndex + 1}`}
          className="max-w-full max-h-[80vh] object-contain rounded-lg"
        />

        {images.length > 1 && currentIndex < images.length - 1 && (
          <button
            onClick={() => onNavigate(currentIndex + 1)}
            className="absolute right-2 p-2 text-white/60 hover:text-white"
          >
            <IconChevronRight size={28} />
          </button>
        )}
      </div>

      {images.length > 1 && (
        <div className="flex justify-center gap-1.5 py-4">
          {images.map((_, i) => (
            <button
              key={i}
              onClick={() => onNavigate(i)}
              className={`w-2 h-2 rounded-full transition-colors ${
                i === currentIndex ? "bg-white" : "bg-white/30"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
