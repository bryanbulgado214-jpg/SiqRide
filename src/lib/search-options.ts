import type { SearchSort } from "@/lib/data/vehicles";

/** "Up to ₱…" choices for the daily rate. */
export const PRICE_CAPS = [300, 400, 500, 700, 1000, 2000];

export const SORTS: { value: SearchSort; label: string }[] = [
  { value: "recommended", label: "Newest" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "rating", label: "Top rated" },
];

export function isSort(v: string | undefined): v is SearchSort {
  return SORTS.some((s) => s.value === v);
}
