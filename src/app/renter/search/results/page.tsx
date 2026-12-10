import Link from "next/link";
import Form from "next/form";
import { TopBar, EmptyState, Button } from "@/components/ui";
import { IconSearch } from "@/components/icons";
import { searchVehicles } from "@/lib/data/vehicles";
import { isTown } from "@/lib/siquijor";
import { ResultCard } from "@/components/search/result-card";
import { MapResults } from "@/components/search/map-results";
import { dateRange, dayBefore, parseStay, shortDate } from "@/lib/format-dates";
import { PRICE_CAPS, SORTS, isSort } from "@/lib/search-options";

interface Props {
  searchParams: Promise<{
    town?: string;
    /** Free text, from links made before towns (00021) */
    location?: string;
    view?: string;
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
  const town = isTown(params.town) ? params.town : undefined;
  const view = params.view === "map" ? "map" : "list";

  const vehicles = await searchVehicles({
    town,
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

  // The List / Map switch keeps everything else
  const withView = (v: "list" | "map") => {
    const p = new URLSearchParams(current);
    if (v === "map") p.set("view", "map");
    else p.delete("view");
    return `/renter/search/results?${p.toString()}`;
  };

  const summary = [
    stay ? `${dateRange(stay.pickup, dayBefore(stay.return))} · ${stay.days} day${stay.days === 1 ? "" : "s"}` : "Any dates",
    params.type ? TYPE_LABEL[params.type] : null,
    town ? `in ${town}` : params.location ? `near “${params.location}”` : null,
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

        <div className="flex bg-sand-dark rounded-xl p-1 text-sm font-semibold" role="tablist" aria-label="Show results as">
          {(["list", "map"] as const).map((v) => (
            <Link
              key={v}
              href={withView(v)}
              role="tab"
              aria-selected={view === v}
              className={`flex-1 text-center py-1.5 rounded-lg ${view === v ? "bg-white text-ink shadow-sm" : "text-muted"}`}
            >
              {v === "list" ? "List" : "Map"}
            </Link>
          ))}
        </div>

        {/* Sort and price: submitting keeps the other filters */}
        <Form action="/renter/search/results" className="flex gap-2">
          {(["town", "location", "type", "pickup", "return", "view"] as const).map((k) =>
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
              stay && !max && !params.type && !town && !params.location
                ? "Nothing free for those dates"
                : "No vehicles match"
            }
            description={
              stay
                ? "Try other dates, a higher price or another town. Owners add vehicles all the time."
                : "Try another town, type or price."
            }
            action={
              <Link href={`/renter/search?${current.toString()}`}>
                <Button variant="outline">Change search</Button>
              </Link>
            }
          />
        ) : view === "map" ? (
          <MapResults vehicles={vehicles} days={stay?.days ?? null} dateParams={dateParams} />
        ) : (
          vehicles.map((v) => <ResultCard key={v.id} v={v} days={stay?.days ?? null} dateParams={dateParams} />)
        )}
      </div>
    </div>
  );
}
