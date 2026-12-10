"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, useToast } from "@/components/ui";
import { markLicenseChecked, type PickupLicense } from "@/lib/data/owner";

interface Props {
  bookingId: string;
  license: PickupLicense | null;
  checkedAt: string | null;
}

/**
 * Layer 2 of renter verification: the license was checked automatically when
 * the renter signed up, but only the owner can see that the person picking up
 * the scooter is the one on the license.
 */
export function PickupCheck({ bookingId, license, checkedAt }: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);

  async function handleChecked() {
    setLoading(true);
    const result = await markLicenseChecked(bookingId);
    setLoading(false);
    if (result.error) {
      toast(result.error, "error");
      return;
    }
    toast("License checked. Enjoy the ride!", "success");
    router.refresh();
  }

  return (
    <Card>
      <h4 className="text-sm font-semibold text-ink mb-1">Pickup check</h4>
      {checkedAt ? (
        <p className="text-sm text-teal">
          ✓ License checked{" "}
          {new Date(checkedAt).toLocaleString("en-PH", {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
          })}
        </p>
      ) : (
        <p className="text-sm text-muted mb-3">
          Before you hand over the keys, ask for the renter&apos;s driver&apos;s
          license. Check that the card matches the details below and that the
          person in front of you is the one in the license photo.
        </p>
      )}

      {license ? (
        <div className={checkedAt ? "mt-3" : ""}>
          {license.photoUrl && (
            <a href={license.photoUrl} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
              <img
                src={license.photoUrl}
                alt="Front of the renter's driver's license"
                className="w-full rounded-xl border border-brown/10 object-cover aspect-[3/2] mb-3"
              />
            </a>
          )}
          <dl className="space-y-1.5 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Name</dt>
              <dd className="text-ink text-right">{license.fullName}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">License number</dt>
              <dd className="text-ink text-right font-mono">{license.licenseNumber ?? "—"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Expires</dt>
              <dd className="text-ink text-right">
                {license.licenseExpiry
                  ? new Date(license.licenseExpiry + "T00:00:00").toLocaleDateString("en-PH", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })
                  : "—"}
              </dd>
            </div>
          </dl>
        </div>
      ) : (
        <p className="text-sm text-amber-600">
          The renter&apos;s license details couldn&apos;t be loaded. Check the
          physical card carefully, or contact support if something seems off.
        </p>
      )}

      {!checkedAt && (
        <div className="mt-4 space-y-2">
          <Button fullWidth onClick={handleChecked} disabled={loading}>
            {loading ? "Saving..." : "License checked, hand over keys"}
          </Button>
          <p className="text-xs text-muted text-center">
            If the license or the person doesn&apos;t match, don&apos;t hand
            over the scooter. Message the renter or contact support.
          </p>
        </div>
      )}
    </Card>
  );
}
