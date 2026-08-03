"use client";

import { logout } from "@/lib/auth/actions";
import { IconLogOut } from "@/components/icons";

export function LogoutButton() {
  return (
    <form action={logout}>
      <button
        type="submit"
        className="flex items-center gap-3 w-full px-4 py-3 text-red-500 hover:bg-red-50 rounded-xl transition-colors"
      >
        <IconLogOut size={20} />
        <span className="text-sm font-medium">Log Out</span>
      </button>
    </form>
  );
}
