"use client";

interface TermsCheckProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function TermsCheck({ checked, onChange }: TermsCheckProps) {
  return (
    <label className="flex items-start gap-3 cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 w-5 h-5 rounded border-brown/20 text-teal focus:ring-teal/20"
      />
      <span className="text-sm text-muted leading-snug">
        I agree to the{" "}
        <span className="text-teal font-medium">Terms of Service</span> and{" "}
        <span className="text-teal font-medium">Privacy Policy</span>
      </span>
    </label>
  );
}
