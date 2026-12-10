import Link from "next/link";
import Form from "next/form";
import { TopBar, Card, Badge, VehicleImg, EmptyState, Button } from "@/components/ui";
import { IconMapPin, IconStar, IconSearch } from "@/components/icons";
import { searchVehicles } from "@/lib/data/vehicles";
import { dateRange, dayBefore, parseStay, shortDate } from "@/lib/format-dates";
import { PRICE_CAPS, SORTS, isSort } from "@/lib/search-options";

interface Props {
  searchParams: Promise<{
    location?: string;
    type?: string;
    pickup?: string;
    return?: string;
    max?: string;
    sort?: string;
  }>;
}

const TYPE_LABEL: Record<string, string> = { scooter: "Scooters", motorcycle: "Motorcycles", car: "Cars" };

export default async function SearchResultsPage({ searchParams }: Props) {
  const params = await searchParams;
  const stay = parseStay(params.pickup, params.return);
  const max = Number(params.max) > 0 ? Number(params.max) : undefined;
  const sort = isSort(params.sort) ? params.sort : "recommended";

  const vehicles = await searchVehicles({
    location: params.location,
    type: params.type,
    pickupDate: stay?.pickup,
    returnDate: stay?.return,
    maxPrice: max,
    sort,
  });

  // Dates go on to the vehicle page and the booking form
  const dateParams = stay ? new URLSearchParams({ pickup: stay.pickup, return: stay.return }).toString() : "";

  // "Change search" reopens the form with these values
  const current = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) current.set(k, v);

  const summary = [
    stay ? `${dateRange(stay.pickup, dayBefore(stay.return))} · ${stay.days} day${stay.days === 1 ? "" : "s"}` : "Any dates",
    params.type ? TYPE_LABEL[params.type] : null,
    params.location ? `near “${params.location}”` : null,
    max ? `up to ₱${max.toLocaleString()}/day` : null,
  ].filter(Boolean);

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title={`${vehicles.length} ${vehicles.length === 1 ? "Result" : "Results"}`} back />
      <div className="px-4 py-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm text-ink">{summary.join(" · ")}</p>
          <Link href={`/renter/search?${current.toString()}`} className="text-sm font-semibold text-teal shrink-0">
            Change
          </Link>
        </div>
        {stay && (
          <p className="text-xs text-muted -mt-1">
            Pick up {shortDate(stay.pickup)}, return {shortDate(stay.return)}. Only
            vehicles free for your whole stay are shown.
          </p>
        )}

        {/* Sort and price: submitting keeps the other filters */}
        <Form action="/renter/search/results" className="flex gap-2">
          {(["location", "type", "pickup", "return"] as const).map((k) =>
            params[k] ? <input key={k} type="hidden" name={k} value={params[k]} /> : null
          )}
          <select
            name="sort"
            defaultValue={sort}
            aria-label="Sort by"
            className="flex-1 min-w-0 rounded-xl border border-brown/15 bg-white px-3 py-2 text-sm text-ink"
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <select
            name="max"
            defaultValue={max ? String(max) : ""}
            aria-label="Price per day"
            className="flex-1 min-w-0 rounded-xl border border-brown/15 bg-white px-3 py-2 text-sm text-ink"
          >
            <option value="">Any price</option>
            {PRICE_CAPS.map((p) => (
              <option key={p} value={p}>
                Up to ₱{p.toLocaleString()}
              </option>
            ))}
          </select>
          <Button type="submit" variant="outline" className="px-4 py-2 text-sm">
            Apply
          </Button>
        </Form>

        {vehicles.length === 0 ? (
          <EmptyState
            icon={<IconSearch size={40} />}
            title={
              stay && !max && !params.type && !params.location ? "Nothing free for those dates" : "No vehicles match"
            }
            description={
              stay
                ? "Try other dates, a higher price or another area. Owners add vehicles all the time."
                : "Try adjusting your search filters or location."
            }
            action={
              <Link href={`/renter/search?${current.toString()}`}>
                <Button variant="outline">Change search</Button>
              </Link>
            }
          />
        ) : (
          vehicles.map((v) => (
            <Link key={v.id} href={`/renter/vehicles/${v.id}${dateParams ? `?${dateParams}` : ""}`}>
              <Card padding={false} className="overflow-hidden mb-3">
                <div className="h-40">
                  <VehicleImg src={v.photos[0]?.photo_url ?? null} alt={`${v.make} ${v.model}`} />
                </div>
                <div className="p-4 space-y-2">
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-semibold text-ink">
                        {v.make} {v.model}
                      </h3>
                      <div className="flex items-center gap-1 text-xs text-muted mt-0.5">
                        <IconMapPin size={12} />
                        {v.location}
                      </div>
                      {v.owner?.business_name && (
                        <p className="text-xs text-muted mt-0.5">{v.owner.business_name}</p>
                      )}
                    </div>
                    <Badge tone="green">{stay ? "Free on your dates" : "Available"}</Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1">
                      {v.avg_vehicle_rating !== null ? (
                        <>
                          <IconStar size={14} className="text-gold fill-gold" />
                          <span className="text-sm font-medium">{v.avg_vehicle_rating}</span>
                          <span className="text-xs text-muted">({v.review_count})</span>
                        </>
                      ) : (
                        <span className="text-xs text-muted">No reviews</span>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="text-teal font-bold">
                        ₱{v.daily_rate.toLocaleString()}
                        <span className="text-xs font-normal text-muted">/day</span>
                      </p>
                      {stay && (
                        <p className="text-xs text-muted">
                          ₱{(v.daily_rate * stay.days).toLocaleString()} for {stay.days} day
                          {stay.days === 1 ? "" : "s"}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
