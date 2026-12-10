"use client";

import { useEffect, useRef } from "react";
import type { Map as LeafletMap, Marker } from "leaflet";
import "leaflet/dist/leaflet.css";
import { SIQUIJOR_BOUNDS, SIQUIJOR_CENTER, TOWN_CENTERS, TOWNS, type Town } from "@/lib/siquijor";

interface Props {
  /** Vehicles found in each town (towns with none get no marker). */
  counts: Partial<Record<Town, number>>;
  selected: Town | null;
  onSelect: (town: Town | null) => void;
  className?: string;
}

function markerHtml(town: Town, count: number, active: boolean) {
  const bg = active ? "#CBD424" : "#0E6E6E";
  const fg = active ? "#12302C" : "#fff";
  return `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);white-space:nowrap">
    <div style="background:${bg};color:${fg};font:600 13px/1 system-ui,sans-serif;padding:7px 10px;border-radius:999px;box-shadow:0 2px 6px rgba(0,0,0,.25);border:2px solid #fff">${count} · ${town}</div>
    <div style="width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:7px solid ${bg};margin-top:-1px"></div>
  </div>`;
}

/**
 * The island with a marker on each town that has vehicles in the results.
 * Tap a marker to show that town's vehicles; tap it again (or the map) for all.
 * Vehicles are placed at their town's centre, not their exact spot.
 */
export function TownsMap({ counts, selected, onSelect, className = "h-64" }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const onSelectRef = useRef(onSelect);
  const selectedRef = useRef(selected);
  const L = useRef<typeof import("leaflet") | null>(null);

  useEffect(() => {
    onSelectRef.current = onSelect;
    selectedRef.current = selected;
  }, [onSelect, selected]);

  // Create the map once (Leaflet needs the DOM, so it's imported here)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const leaflet = (await import("leaflet")).default;
      if (cancelled || !el.current || map.current) return;
      L.current = leaflet;
      const b = SIQUIJOR_BOUNDS;
      const bounds = leaflet.latLngBounds([b.south, b.west], [b.north, b.east]);
      const m = leaflet.map(el.current, {
        center: SIQUIJOR_CENTER,
        zoom: 10,
        minZoom: 10,
        maxBounds: bounds.pad(0.1),
        scrollWheelZoom: false,
      });
      leaflet
        .tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        })
        .addTo(m);
      m.fitBounds(bounds, { padding: [8, 8] });
      m.on("click", () => onSelectRef.current(null));
      map.current = m;
      setMarkers();
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function setMarkers() {
    const leaflet = L.current;
    const m = map.current;
    if (!leaflet || !m) return;
    markers.current.forEach((mk) => mk.remove());
    markers.current = TOWNS.filter((t) => (counts[t] ?? 0) > 0).map((t) => {
      const c = TOWN_CENTERS[t];
      const icon = leaflet.divIcon({
        html: markerHtml(t, counts[t]!, selectedRef.current === t),
        className: "",
        iconSize: [0, 0],
      });
      const mk = leaflet.marker([c.lat, c.lng], { icon, title: `${counts[t]} in ${t}`, riseOnHover: true }).addTo(m);
      mk.on("click", (e) => {
        e.originalEvent?.stopPropagation();
        onSelectRef.current(selectedRef.current === t ? null : t);
      });
      return mk;
    });
  }

  // Redraw markers when the results or the selected town change
  useEffect(() => {
    setMarkers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counts, selected]);

  return <div ref={el} className={`${className} w-full rounded-2xl overflow-hidden border border-brown/10 z-0`} />;
}
