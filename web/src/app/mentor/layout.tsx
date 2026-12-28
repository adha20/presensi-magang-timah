"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";

function getMentorBreadcrumb(pathname: string): string {
  if (pathname === "/mentor") return "Ringkasan";
  if (pathname.startsWith("/mentor/interns")) return "Peserta bimbingan";
  if (pathname.startsWith("/mentor/reviews")) return "Koreksi & GPS";
  if (pathname.startsWith("/mentor/leaves")) return "Izin & sakit";
  if (pathname.startsWith("/mentor/journals")) return "Jurnal harian";
  if (pathname.startsWith("/mentor/reports")) return "Rekap presensi";
  return "Ringkasan";
}

export default function MentorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  return (
    <AppShell role="mentor" breadcrumb={getMentorBreadcrumb(pathname)}>
      {children}
    </AppShell>
  );
}

