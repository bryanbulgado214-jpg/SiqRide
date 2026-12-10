/** A private document photo (signed URL) for admins to check; opens full size. */
export function DocPhoto({ label, url }: { label: string; url: string | null }) {
  return (
    <div className="space-y-1">
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="block">
          {/* eslint-disable-next-line @next/next/no-img-element -- signed URL to a private bucket */}
          <img src={url} alt={label} className="w-full h-20 object-cover rounded-lg border border-brown/10" />
        </a>
      ) : (
        <div className="w-full h-20 rounded-lg bg-sand flex items-center justify-center text-[10px] text-muted">
          Missing
        </div>
      )}
      <p className="text-[10px] text-muted text-center">{label}</p>
    </div>
  );
}
