"use client";

import { ButtonHTMLAttributes, forwardRef } from "react";

type Variant = "primary" | "dark" | "outline" | "ghost" | "danger" | "soft";

const variantClasses: Record<Variant, string> = {
  primary: "bg-teal text-white hover:bg-teal-dark",
  dark: "bg-brown text-white hover:bg-brown-dark",
  outline: "border border-teal text-teal bg-white hover:bg-teal/5",
  ghost: "text-teal hover:bg-teal/5",
  danger: "bg-red-500 text-white hover:bg-red-600",
  soft: "bg-teal/10 text-teal hover:bg-teal/15",
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  fullWidth?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "primary", fullWidth, className = "", children, disabled, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled}
        className={`
          inline-flex items-center justify-center gap-2 px-5 py-3
          text-sm font-semibold rounded-xl transition-colors
          focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal/40
          disabled:opacity-40 disabled:pointer-events-none
          ${variantClasses[variant]}
          ${fullWidth ? "w-full" : ""}
          ${className}
        `}
        {...props}
      >
        {children}
      </button>
    );
  }
);

Button.displayName = "Button";
