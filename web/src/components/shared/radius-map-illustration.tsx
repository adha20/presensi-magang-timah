"use client";

import React, { useEffect, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import "leaflet/dist/leaflet.css";
import type * as LeafletNamespace from "leaflet";

interface RadiusMapIllustrationProps {
  radiusMeters: number;
  lat?: number | null;
  lng?: number | null;
  label?: string;
  showEdgeMarker?: boolean;
  heightClass?: string;
}

/**
 * Merender peta interaktif OpenStreetMap (Leaflet) di dalam bingkai kartu radius yang ada.
 * Jika koordinat belum tersedia, otomatis menampilkan ilustrasi statis awal.
 */
export function RadiusMapIllustration({
  radiusMeters,
  lat,
  lng,
  label,
  showEdgeMarker = false,
  heightClass = "h-[240px]",
}: RadiusMapIllustrationProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletNamespace.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);

  const hasCoords =
    typeof lat === "number" &&
    Number.isFinite(lat) &&
    typeof lng === "number" &&
    Number.isFinite(lng);

  useEffect(() => {
    if (!hasCoords || lat == null || lng == null) {
      setMapReady(false);
      return;
    }

    let cancelled = false;

    async function mountLeafletMap() {
      if (!containerRef.current) return;
      const L = await import("leaflet");
      if (cancelled || !containerRef.current) return;

      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }

      const safeRadius = Math.max(Number(radiusMeters) || 100, 10);
      const map = L.map(containerRef.current, {
        center: [lat as number, lng as number],
        zoom: 16,
        zoomControl: true,
        attributionControl: true,
        scrollWheelZoom: false,
      });

      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map);

      const circle = L.circle([lat as number, lng as number], {
        radius: safeRadius,
        color: "#3976c5",
        weight: 2,
        dashArray: "6 5",
        fillColor: "#3976c5",
        fillOpacity: 0.12,
      }).addTo(map);

      const centerIcon = L.divIcon({
        className: "",
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: '<div style="width:28px;height:28px;border-radius:9999px;background:#1654ac;border:3px solid rgba(255,255,255,0.9);box-shadow:0 2px 6px rgba(20,34,58,0.3);display:flex;align-items:center;justify-content:center;"><span style="width:8px;height:8px;border-radius:9999px;background:#ffffff;"></span></div>',
      });
      L.marker([lat as number, lng as number], { icon: centerIcon, interactive: false }).addTo(map);

      if (showEdgeMarker) {
        const cosLat = Math.max(Math.cos(((lat as number) * Math.PI) / 180), 0.1);
        const edgeLng = (lng as number) + safeRadius / (111320 * cosLat);
        const edgeIcon = L.divIcon({
          className: "",
          iconSize: [20, 20],
          iconAnchor: [10, 10],
          html: '<div style="width:20px;height:20px;border-radius:9999px;background:#c66a11;border:3px solid #fff3db;box-shadow:0 1px 4px rgba(0,0,0,0.25);display:flex;align-items:center;justify-content:center;"><span style="width:6px;height:6px;border-radius:9999px;background:#ffffff;"></span></div>',
        });
        L.marker([lat as number, edgeLng], { icon: edgeIcon, interactive: false }).addTo(map);
      }

      map.fitBounds(circle.getBounds(), { padding: [24, 24], maxZoom: 17, animate: false });
      mapRef.current = map;
      setMapReady(true);
    }

    mountLeafletMap();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [hasCoords, lat, lng, radiusMeters, showEdgeMarker]);

  return (
    <div
      className={`relative isolate w-full overflow-hidden rounded-[12px] border border-border-default bg-[#eff3f7] ${heightClass}`}
    >
      {/* Fallback SVG statis jika koordinat belum tersedia */}
      {!mapReady && (
        <>
          <svg
            className="absolute inset-0 h-full w-full"
            viewBox="0 0 640 280"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
          >
            <rect width="640" height="280" fill="#eef2f6" />
            <polygon points="0,0 130,0 85,110 0,85" fill="#d9ecdd" />
            <polygon points="480,140 640,95 640,280 510,280" fill="#d9ecdd" />
            <polygon points="555,0 640,0 640,60 570,50" fill="#dcece0" />
            <rect x="130" y="25" width="75" height="50" rx="4" fill="#e1e6ed" />
            <rect x="230" y="18" width="90" height="44" rx="4" fill="#e1e6ed" />
            <rect x="350" y="28" width="85" height="52" rx="4" fill="#e1e6ed" />
            <rect x="100" y="130" width="85" height="62" rx="4" fill="#e1e6ed" />
            <rect x="240" y="175" width="110" height="58" rx="4" fill="#e1e6ed" />
            <rect x="390" y="155" width="70" height="65" rx="4" fill="#e1e6ed" />
            <path
              d="M-10,120 L650,70 M-10,235 L650,180 M180,-10 L235,290 M445,-10 L365,290 M60,-10 L125,290"
              stroke="#ffffff"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <path
              d="M-10,45 L650,10 M520,-10 L565,290"
              stroke="#ffffff"
              strokeWidth="7"
              strokeLinecap="round"
            />
          </svg>

          <div className="absolute inset-0 flex items-center justify-center">
            <div className="relative flex h-[196px] w-[196px] items-center justify-center rounded-full border-2 border-dashed border-[#3976c5] bg-[#3976c5]/10">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#1654ac] text-white shadow-sm ring-4 ring-white/80">
                <MapPin className="h-5 w-5 fill-white text-[#1654ac]" />
              </div>

              {showEdgeMarker && (
                <div
                  className="absolute bottom-[18px] right-[26px] flex h-6 w-6 items-center justify-center rounded-full bg-[#c66a11] ring-4 ring-[#fff3db]"
                  title="Posisi presensi peserta (di tepi radius)"
                >
                  <span className="h-2 w-2 rounded-full bg-white" />
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Kanvas Peta OpenStreetMap (Leaflet) */}
      {hasCoords && <div ref={containerRef} className="absolute inset-0 h-full w-full z-0" />}

      {/* Pill label bawah kiri — menjaga posisi & tampilan asli */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-[450] rounded-[8px] border border-border-default bg-white/95 px-3 py-1.5 text-[12px] font-medium text-brand-navy backdrop-blur-[2px]">
        {label ?? `Lokasi · ${radiusMeters} m`}
      </div>
    </div>
  );
}
