"use client";

import React, { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type * as LeafletNamespace from "leaflet";

interface LocationPickerMapProps {
  lat: number;
  lng: number;
  radiusMeters: number;
  onChange: (lat: number, lng: number) => void;
  panTrigger?: number;
  heightClass?: string;
}

const DEFAULT_LAT = -2.11452;
const DEFAULT_LNG = 106.10941;

export function LocationPickerMap({
  lat,
  lng,
  radiusMeters,
  onChange,
  panTrigger = 0,
  heightClass = "h-[220px]",
}: LocationPickerMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletNamespace.Map | null>(null);
  const markerRef = useRef<LeafletNamespace.Marker | null>(null);
  const circleRef = useRef<LeafletNamespace.Circle | null>(null);
  const onChangeRef = useRef(onChange);
  const initialCenterRef = useRef<[number, number]>([
    Number.isFinite(lat) ? lat : DEFAULT_LAT,
    Number.isFinite(lng) ? lng : DEFAULT_LNG,
  ]);
  const initialRadiusRef = useRef<number>(
    Math.max(Number(radiusMeters) || 100, 10)
  );

  onChangeRef.current = onChange;

  const validLat =
    Number.isFinite(lat) && lat >= -90 && lat <= 90 ? lat : DEFAULT_LAT;
  const validLng =
    Number.isFinite(lng) && lng >= -180 && lng <= 180 ? lng : DEFAULT_LNG;
  const safeRadius = Math.max(Number(radiusMeters) || 100, 10);

  useEffect(() => {
    let cancelled = false;
    let resizeTimer: ReturnType<typeof setTimeout> | undefined;

    async function mountMap() {
      if (!containerRef.current) return;
      const L = await import("leaflet");
      if (cancelled || !containerRef.current) return;

      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }

      const [initLat, initLng] = initialCenterRef.current;
      const initRadius = initialRadiusRef.current;

      const map = L.map(containerRef.current, {
        center: [initLat, initLng],
        zoom: 16,
        zoomControl: true,
        attributionControl: true,
        scrollWheelZoom: true,
      });

      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map);

      const circle = L.circle([initLat, initLng], {
        radius: initRadius,
        color: "#3976c5",
        weight: 2,
        dashArray: "6 5",
        fillColor: "#3976c5",
        fillOpacity: 0.14,
      }).addTo(map);

      const pinIcon = L.divIcon({
        className: "",
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: '<div style="width:28px;height:28px;border-radius:9999px;background:#1654ac;border:3px solid rgba(255,255,255,0.95);box-shadow:0 2px 8px rgba(20,34,58,0.35);display:flex;align-items:center;justify-content:center;cursor:grab;"><span style="width:8px;height:8px;border-radius:9999px;background:#ffffff;"></span></div>',
      });

      const marker = L.marker([initLat, initLng], {
        icon: pinIcon,
        draggable: true,
      }).addTo(map);

      const emitPosition = (nextLat: number, nextLng: number) => {
        marker.setLatLng([nextLat, nextLng]);
        circle.setLatLng([nextLat, nextLng]);
        onChangeRef.current(nextLat, nextLng);
      };

      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        emitPosition(pos.lat, pos.lng);
      });

      map.on("click", (ev: LeafletNamespace.LeafletMouseEvent) => {
        emitPosition(ev.latlng.lat, ev.latlng.lng);
      });

      map.fitBounds(circle.getBounds(), {
        padding: [24, 24],
        maxZoom: 17,
        animate: false,
      });

      mapRef.current = map;
      markerRef.current = marker;
      circleRef.current = circle;

      resizeTimer = setTimeout(() => {
        map.invalidateSize();
      }, 150);
    }

    void mountMap();

    return () => {
      cancelled = true;
      if (resizeTimer) clearTimeout(resizeTimer);
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      markerRef.current = null;
      circleRef.current = null;
    };
  }, []);

  useEffect(() => {
    const marker = markerRef.current;
    const circle = circleRef.current;
    if (!marker || !circle) return;

    const current = marker.getLatLng();
    if (
      Math.abs(current.lat - validLat) > 1e-7 ||
      Math.abs(current.lng - validLng) > 1e-7
    ) {
      marker.setLatLng([validLat, validLng]);
      circle.setLatLng([validLat, validLng]);
    }
    circle.setRadius(safeRadius);
  }, [validLat, validLng, safeRadius]);

  useEffect(() => {
    if (panTrigger === 0) return;
    const map = mapRef.current;
    const circle = circleRef.current;
    if (!map || !circle) return;
    map.fitBounds(circle.getBounds(), {
      padding: [24, 24],
      maxZoom: 17,
      animate: true,
    });
  }, [panTrigger]);

  return (
    <div
      className={`relative isolate w-full overflow-hidden rounded-[10px] border border-border-default bg-[#eff3f7] ${heightClass}`}
    >
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
