"use client";

import { useState } from "react";
import { TopBar } from "@/components/ui";
import { IconChevronDown } from "@/components/icons";

const faqs = [
  {
    q: "How does the 1-hour response rule work?",
    a: "After you submit a booking request, the vehicle owner has exactly 1 hour to accept or decline. If they don't respond, the request expires automatically and you can try another listing.",
  },
  {
    q: "When can I message the owner or driver?",
    a: "Messaging is unlocked only after your payment is confirmed. This protects both parties and keeps all communication within SiqRide.",
  },
  {
    q: "How do I get verified as a renter?",
    a: "After registering, upload a photo of your valid driver's license and take a selfie. Our admin team will review your documents — this usually takes a few hours.",
  },
  {
    q: "When will I see the plate number?",
    a: "For safety, plate numbers are hidden until your payment is confirmed. Once paid, the full plate number is revealed on your booking details.",
  },
  {
    q: "Can I cancel a booking?",
    a: "Yes, you can cancel while the request is pending the owner's response or before you pay. Once payment is confirmed, contact the owner through in-app messaging.",
  },
  {
    q: "What payment methods are available?",
    a: "During beta, SiqRide uses a mock payment provider. Real payment integration (Xendit / PayMongo) is coming soon.",
  },
  {
    q: "How are tuktuk fares calculated?",
    a: "Tuktuk fares are set as a total amount at request time. The driver sees the fare when reviewing your request.",
  },
];

export default function HelpPage() {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <div className="min-h-dvh flex flex-col">
      <TopBar title="Help & FAQ" back />
      <div className="flex-1 px-4 py-6 max-w-[430px] mx-auto w-full">
        <div className="space-y-2">
          {faqs.map((faq, i) => (
            <div
              key={i}
              className="bg-white rounded-2xl shadow-soft border border-brown/5 overflow-hidden"
            >
              <button
                onClick={() => setOpenIndex(openIndex === i ? null : i)}
                className="flex items-center justify-between w-full p-4 text-left"
              >
                <span className="text-sm font-semibold text-ink pr-4">
                  {faq.q}
                </span>
                <IconChevronDown
                  size={18}
                  className={`text-muted shrink-0 transition-transform ${
                    openIndex === i ? "rotate-180" : ""
                  }`}
                />
              </button>
              {openIndex === i && (
                <div className="px-4 pb-4">
                  <p className="text-sm text-muted leading-relaxed">{faq.a}</p>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
