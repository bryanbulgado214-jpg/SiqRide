"use client";

import { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes, forwardRef } from "react";

const fieldBase =
  "w-full bg-white rounded-xl border border-brown/15 px-4 py-3 text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-teal/20 focus:border-teal transition-colors";

interface FieldProps {
  label?: string;
  error?: string;
  children: React.ReactNode;
}

export function Field({ label, error, children }: FieldProps) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label className="block text-sm font-medium text-ink">{label}</label>
      )}
      {children}
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string }
>(({ label, error, className = "", ...props }, ref) => {
  return (
    <Field label={label} error={error}>
      <input ref={ref} className={`${fieldBase} ${className}`} {...props} />
    </Field>
  );
});

Input.displayName = "Input";

export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement> & { label?: string; error?: string }
>(({ label, error, className = "", children, ...props }, ref) => {
  return (
    <Field label={label} error={error}>
      <select ref={ref} className={`${fieldBase} ${className}`} {...props}>
        {children}
      </select>
    </Field>
  );
});

Select.displayName = "Select";

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string; error?: string }
>(({ label, error, className = "", ...props }, ref) => {
  return (
    <Field label={label} error={error}>
      <textarea ref={ref} className={`${fieldBase} min-h-[100px] ${className}`} {...props} />
    </Field>
  );
});

Textarea.displayName = "Textarea";
