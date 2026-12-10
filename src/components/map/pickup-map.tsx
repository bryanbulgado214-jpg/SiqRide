"use client";

import { useEffect, useRef } from "react";
import type { Map as LeafletMap, Marker } from "leaflet";
import "leaflet/dist/leaflet.css";
import { SIQUIJOR_BOUNDS, SIQUIJOR_CENTER, isOnSiquijor, type LatLng } from "@/lib/siquijor";

interface Props {
  value: LatLng | null;
  /** Leave out for a read-only map. */
  onChange?: (point: LatLng) => void;
  className?: string;
}

const PIN_HTML = `<svg width="32" height="40" viewBox="0 0 32 40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path d="M16 0C7.2 0 0 7 0 15.7 0 27.5 16 40 16 40s16-12.5 16-24.3C32 7 24.8 0 16 0z" fill="#0f766e"/>
  <circle cx="16" cy="15.5" r="6" fill="#fff"/></svg>`;

/**
 * OpenStreetMap map of Siquijor (Leaflet, loaded in the browser only).
 * With onChange: tap to drop the pin, drag it to adjust.
 */
export function PickupMap({ value, onChange, className = "h-56" }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const placePin = useRef<((p: LatLng) => void) | null>(null);
  const onChangeRef = useRef(onChange);
  const initial = useRef(value);
  const editable = Boolean(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  // Create the map once (Leaflet needs the DOM, so it's imported here).
  // It starts at the first value; later changes are handled by the next effect.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !el.current || map.current) return;
      const start = initial.current;
      const b = SIQUIJOR_BOUNDS;
      const bounds = L.latLngBounds([b.south, b.west], [b.north, b.east]);
      const m = L.map(el.current, {
        center: start ? [start.lat, start.lng] : SIQUIJOR_CENTER,
        zoom: start ? 16 : 11,
        minZoom: 10,
        maxBounds: bounds.pad(0.1),
        scrollWheelZoom: editable,
      });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(m);
      const icon = L.divIcon({ html: PIN_HTML, className: "", iconSize: [32, 40], iconAnchor: [16, 40] });
      const place = (p: LatLng) => {
        if (marker.current) {
          marker.current.setLatLng([p.lat, p.lng]);
          return;
        }
        marker.current = L.marker([p.lat, p.lng], { icon, draggable: editable, keyboard: false }).addTo(m);
        marker.current.on("dragend", () => {
          const ll = marker.current!.getLatLng();
          const p2 = { lat: ll.lat, lng: ll.lng };
          if (isOnSiquijor(p2)) onChangeRef.current?.(p2);
        });
      };
      if (start) place(start);
      if (editable) {
        m.on("click", (e) => {
          const p = { lat: e.latlng.lat, lng: e.latlng.lng };
          if (!isOnSiquijor(p)) return;
          place(p);
          onChangeRef.current?.(p);
        });
      }
      map.current = m;
      placePin.current = place;
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      marker.current = null;
    };
  }, [editable]);

  // Follow pins set from outside (e.g. "Use my current location", or "Remove pin").
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!value) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    const at = marker.current?.getLatLng();
    if (!at || at.lat !== value.lat || at.lng !== value.lng) {
      placePin.current?.(value);
      m.setView([value.lat, value.lng], Math.max(m.getZoom(), 16));
    }
  }, [value]);

  return <div ref={el} className={`w-full rounded-xl overflow-hidden border border-brown/15 z-0 ${className}`} />;
}
