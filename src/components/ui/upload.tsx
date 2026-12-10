"use client";

import { useRef, useState } from "react";
import { IconUpload, IconX } from "@/components/icons";

interface UploadTileProps {
  label?: string;
  accept?: string;
  onFile?: (file: File | null) => void;
  preview?: string | null;
  /** On phones, open the camera directly: "user" (front, for selfies) or "environment". */
  capture?: "user" | "environment";
}

export function UploadTile({ label = "Upload file", accept = "image/*", onFile, preview, capture }: UploadTileProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(preview ?? null);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    if (file) {
      setPreviewUrl(URL.createObjectURL(file));
      onFile?.(file);
    }
  }

  function handleClear() {
    setPreviewUrl(null);
    onFile?.(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className="relative">
      {previewUrl ? (
        <div className="relative rounded-xl overflow-hidden border border-brown/10">
          <img src={previewUrl} alt="Upload preview" className="w-full h-40 object-cover" />
          <button
            type="button"
            onClick={handleClear}
            className="absolute top-2 right-2 w-7 h-7 bg-brown/60 text-white rounded-full flex items-center justify-center"
          >
            <IconX size={14} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full h-40 rounded-xl border-2 border-dashed border-brown/15 bg-sand flex flex-col items-center justify-center gap-2 text-muted hover:border-teal/30 hover:text-teal transition-colors"
        >
          <IconUpload size={28} />
          <span className="text-sm font-medium">{label}</span>
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        capture={capture}
        onChange={handleChange}
        className="hidden"
      />
    </div>
  );
}
