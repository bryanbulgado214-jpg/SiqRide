"use client";

import Link from "next/link";
import { TopBar } from "@/components/ui";
import { IconUser, IconCar } from "@/components/icons";

export default function RegisterPage() {
  return (
    <div className="min-h-dvh flex flex-col">
      <TopBar title="Create Account" back />
      <div className="flex-1 px-6 pt-8 max-w-[430px] mx-auto w-full">
        <h2 className="text-xl font-bold text-ink mb-2">
          How will you use SiqRide?
        </h2>
        <p className="text-sm text-muted mb-8">
          Choose your account type to get started.
        </p>

        <div className="space-y-4">
          <Link
            href="/register/renter"
            className="flex items-center gap-4 p-5 bg-white rounded-2xl shadow-card border border-brown/5 hover:border-teal/20 transition-colors"
          >
            <div className="w-12 h-12 bg-teal/10 rounded-xl flex items-center justify-center">
              <IconUser size={24} className="text-teal" />
            </div>
            <div>
              <h3 className="font-semibold text-ink">Renter</h3>
              <p className="text-sm text-muted">
                Rent vehicles or book tuktuk rides
              </p>
            </div>
          </Link>

          <Link
            href="/register/owner-driver"
            className="flex items-center gap-4 p-5 bg-white rounded-2xl shadow-card border border-brown/5 hover:border-teal/20 transition-colors"
          >
            <div className="w-12 h-12 bg-gold/10 rounded-xl flex items-center justify-center">
              <IconCar size={24} className="text-gold-dark" />
            </div>
            <div>
              <h3 className="font-semibold text-ink">Owner / Driver</h3>
              <p className="text-sm text-muted">
                List vehicles or offer tuktuk transport
              </p>
            </div>
          </Link>
        </div>

        <p className="text-center text-sm text-muted mt-8">
          Already have an account?{" "}
          <Link href="/login" className="text-teal font-semibold">
            Log In
          </Link>
        </p>
      </div>
    </div>
  );
}
