"use client";

import { useMemo, useState } from "react";
import { TownsMap } from "@/components/map/towns-map";
import { isTown, type Town } from "@/lib/siquijor";
import type { VehicleWithOwner } from "@/lib/data/vehicles";
import { ResultCard } from "./result-card";

interface Props {
  vehicles: VehicleWithOwner[];
  days: number | null;
  dateParams: string;
}

/** Map view of the results: a marker per town, and the chosen town's vehicles below. */
export function MapResults({ vehicles, days, dateParams }: Props) {
  const [selected, setSelected] = useState<Town | null>(null);

  const counts = useMemo(() => {
    const c: Partial<Record<Town, number>> = {};
    for (const v of vehicles) if (isTown(v.town)) c[v.town] = (c[v.town] ?? 0) + 1;
    return c;
  }, [vehicles]);
  const unplaced = vehicles.filter((v) => !isTown(v.town)).length;
  const shown = selected ? vehicles.filter((v) => v.town === selected) : vehicles;

  return (
    <div className="space-y-3">
      <TownsMap counts={counts} selected={selected} onSelect={setSelected} />
      <div className="flex items-center justify-between text-xs text-muted">
        <span>
          {selected
            ? `${shown.length} in ${selected}`
            : "Tap a town to see what's there. Pins show the town, not the exact spot."}
        </span>
        {selected && (
          <button type="button" onClick={() => setSelected(null)} className="font-semibold text-teal shrink-0 ml-2">
            Show all
          </button>
        )}
      </div>
      {!selected && unplaced > 0 && (
        <p className="text-xs text-muted">
          {unplaced} {unplaced === 1 ? "listing doesn't" : "listings don't"} have a town yet, so {unplaced === 1 ? "it's" : "they're"} only in the list.
        </p>
      )}
      {shown.map((v) => (
        <ResultCard key={v.id} v={v} days={days} dateParams={dateParams} />
      ))}
    </div>
  );
}
