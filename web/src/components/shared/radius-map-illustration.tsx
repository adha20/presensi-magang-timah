import React from "react";
import { MapPin } from "lucide-react";

interface RadiusMapIllustrationProps {
  radiusMeters: number;
  label?: string;
  showEdgeMarker?: boolean;
  heightClass?: string;
}

/**
 * Ilustrasi peta dan lingkaran radius geofence untuk tahap P0.
 * Peta interaktif berbasis GIS dijadwalkan pada tahap P1 (PROJECT_CONTEXT.md §2).
 */
export function RadiusMapIllustration({
  radiusMeters,
  label,
  showEdgeMarker = false,
  heightClass = "h-[240px]",
}: RadiusMapIllustrationProps) {
  return (
    <div
      className={`relative w-full overflow-hidden rounded-[12px] border border-border-default bg-[#eff3f7] ${heightClass}`}
    >
      {/* Pola jalan dan blok peta ilustratif */}
      <svg
        className="absolute inset-0 h-full w-full"
        viewBox="0 0 640 280"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <rect width="640" height="280" fill="#eef2f6" />
        {/* Area taman hijau lembut */}
        <polygon points="0,0 130,0 85,110 0,85" fill="#d9ecdd" />
        <polygon points="480,140 640,95 640,280 510,280" fill="#d9ecdd" />
        <polygon points="555,0 640,0 640,60 570,50" fill="#dcece0" />
        {/* Blok bangunan abu lembut */}
        <rect x="130" y="25" width="75" height="50" rx="4" fill="#e1e6ed" />
        <rect x="230" y="18" width="90" height="44" rx="4" fill="#e1e6ed" />
        <rect x="350" y="28" width="85" height="52" rx="4" fill="#e1e6ed" />
        <rect x="100" y="130" width="85" height="62" rx="4" fill="#e1e6ed" />
        <rect x="240" y="175" width="110" height="58" rx="4" fill="#e1e6ed" />
        <rect x="390" y="155" width="70" height="65" rx="4" fill="#e1e6ed" />
        {/* Jalan utama putih */}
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

      {/* Lingkaran radius dashed biru */}
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="relative flex h-[196px] w-[196px] items-center justify-center rounded-full border-2 border-dashed border-[#3976c5] bg-[#3976c5]/10">
          {/* Pin pusat lokasi */}
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#1654ac] text-white shadow-sm ring-4 ring-white/80">
            <MapPin className="h-5 w-5 fill-white text-[#1654ac]" />
          </div>

          {/* Titik oranye tepi radius untuk kasus GPS meragukan (TW 107) */}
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

      {/* Pill label bawah kiri */}
      <div className="absolute bottom-3 left-3 rounded-[8px] border border-border-default bg-white/95 px-3 py-1.5 text-[12px] font-medium text-brand-navy backdrop-blur-[2px]">
        {label ?? `Ilustrasi lokasi · ${radiusMeters} m`}
      </div>
    </div>
  );
}

