"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { IconX } from "@/components/icons";

const DISMISS_KEY = "siqride-install-dismissed";
const DISMISS_DAYS = 14;

// Chrome/Edge/Samsung on Android fire this when the app can be installed
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type Mode = "hidden" | "ios" | "other";

/** What the browser allows, read on the client only (the server renders nothing). */
function readMode(): Mode {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone) return "hidden";
  const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || 0);
  if (Date.now() - dismissedAt < DISMISS_DAYS * 86_400_000) return "hidden";
  // iPhones and iPads (iPadOS reports itself as a Mac with touch) have no install
  // button: the browser's Share menu has "Add to Home Screen"
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return ios ? "ios" : "other";
}
const noSubscribe = () => () => {};

/**
 * "Add SiqRide to your home screen": an install button where the browser
 * offers one (Android), instructions on iPhone, nothing once installed or
 * after it's dismissed (for two weeks).
 */
export function InstallPrompt({ audience = "renter" }: { audience?: "renter" | "owner" }) {
  const mode = useSyncExternalStore(noSubscribe, readMode, () => "hidden" as Mode);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // we show our own card instead of the browser's mini bar
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setClosed(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (closed || mode === "hidden" || (mode === "other" && !installEvent)) return null;

  function dismiss() {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setClosed(true);
  }

  async function install() {
    if (!installEvent) return;
    await installEvent.prompt();
    const { outcome } = await installEvent.userChoice;
    setInstallEvent(null);
    if (outcome === "accepted") setClosed(true);
  }

  const why =
    audience === "owner"
      ? "Open booking requests in one tap and answer renters faster."
      : "It opens like an app, with nothing to download. Handy for checking your booking during your trip.";

  return (
    <div className="relative bg-white border border-teal/15 rounded-2xl p-4 flex gap-3 items-start shadow-sm">
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny static icon */}
      <img src="/icons/icon-192.png" alt="" width={44} height={44} className="rounded-xl shrink-0" />
      <div className="flex-1 min-w-0 pr-5">
        <p className="text-sm font-semibold text-ink">Add SiqRide to your home screen</p>
        <p className="text-xs text-muted mt-0.5">{why}</p>
        {mode === "ios" ? (
          <p className="text-xs text-ink mt-2">
            Tap{" "}
            <span className="inline-flex items-center align-middle mx-0.5" aria-label="Share">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
              </svg>
            </span>{" "}
            <strong>Share</strong>, then <strong>Add to Home Screen</strong>.
          </p>
        ) : (
          <button
            type="button"
            onClick={install}
            className="mt-2 bg-teal text-white text-xs font-semibold rounded-lg px-4 py-2"
          >
            Install
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Not now"
        className="absolute top-3 right-3 text-muted hover:text-ink p-1"
      >
        <IconX size={16} />
      </button>
    </div>
  );
}
