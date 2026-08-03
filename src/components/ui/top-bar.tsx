"use client";

import { useRouter } from "next/navigation";
import { IconChevronLeft } from "@/components/icons";

interface TopBarProps {
  title: string;
  back?: boolean;
  action?: React.ReactNode;
}

export function TopBar({ title, back, action }: TopBarProps) {
  const router = useRouter();

  return (
    <header className="sticky top-0 z-30 bg-sand/95 backdrop-blur-sm border-b border-brown/5">
      <div className="flex items-center justify-between px-4 h-14 max-w-[430px] mx-auto">
        <div className="flex items-center gap-2">
          {back && (
            <button
              onClick={() => router.back()}
              className="p-1 -ml-1 text-ink hover:text-teal"
            >
              <IconChevronLeft size={22} />
            </button>
          )}
          <h1 className="text-lg font-bold text-ink">{title}</h1>
        </div>
        {action && <div>{action}</div>}
      </div>
    </header>
  );
}
