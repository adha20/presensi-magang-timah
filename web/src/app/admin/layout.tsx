"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";

function getAdminBreadcrumb(pathname: string): string {
  if (pathname === "/admin") return "Ringkasan";
  if (pathname.startsWith("/admin/accounts")) return "Akun & periode";
  if (pathname.startsWith("/admin/placements")) return "Penempatan";
  if (pathname.startsWith("/admin/mentor-transfer")) return "Ganti mentor";
  if (pathname.startsWith("/admin/locations")) return "Lokasi & radius";
  if (pathname.startsWith("/admin/schedules")) return "Jadwal & libur";
  if (pathname.startsWith("/admin/face-enrollment")) return "Daftar wajah";
  if (pathname.startsWith("/admin/reports")) return "Rekap presensi";
  if (pathname.startsWith("/admin/audit-logs")) return "Log audit";
  return "Ringkasan";
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  return (
    <AppShell role="admin" breadcrumb={getAdminBreadcrumb(pathname)}>
      {children}
    </AppShell>
  );
}

