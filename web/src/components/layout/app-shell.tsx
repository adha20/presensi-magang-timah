"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  Bell,
  BookOpenText,
  Building2,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronRight,
  ClipboardList,
  ContactRound,
  FileText,
  History,
  LayoutDashboard,
  Loader2,
  LogOut,
  MapPin,
  PanelsTopLeft,
  ScanFace,
  UsersRound,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { APP_CONFIG } from "@/lib/config";
import { useAppStore } from "@/components/providers/app-store-provider";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string | number;
  badgeTone?: "teal";
  exact?: boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

interface AppShellProps {
  role: "admin" | "mentor";
  breadcrumb: string;
  children: React.ReactNode;
}

export function AppShell({ role, breadcrumb, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { db, session, authReady, logout, markNotificationRead, markAllNotificationsRead } =
    useAppStore();

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [notifOpen, setNotifOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  // Hitung badge dinamis untuk Mentor dari single source of truth
  const mentorId = session?.user.id ?? "usr-mentor-arif";
  const pendingReviewCount = db.reviewRequests.filter(
    (r) => r.status === "pending" && r.mentorId === mentorId
  ).length;
  const pendingLeaveCount = db.leaveRequests.filter(
    (l) => l.status === "pending" && l.mentorId === mentorId
  ).length;

  const adminGroups: NavGroup[] = [
    {
      title: "UTAMA",
      items: [
        { label: "Ringkasan", href: "/admin", icon: LayoutDashboard, exact: true },
        { label: "Akun & periode", href: "/admin/accounts", icon: UsersRound },
        { label: "Penempatan", href: "/admin/placements", icon: ContactRound },
        { label: "Ganti mentor", href: "/admin/mentor-transfer", icon: ArrowLeftRight },
      ],
    },
    {
      title: "PENGATURAN",
      items: [
        { label: "Lokasi & radius", href: "/admin/locations", icon: MapPin },
        { label: "Jadwal & libur", href: "/admin/schedules", icon: CalendarDays },
        ...(APP_CONFIG.ENABLE_P2_FACE_DEMO
          ? [
              {
                label: "Daftar wajah",
                href: "/admin/face-enrollment",
                icon: ScanFace,
              },
            ]
          : []),
      ],
    },
    {
      title: "LAPORAN",
      items: [
        { label: "Rekap presensi", href: "/admin/reports", icon: ChartNoAxesCombined },
        { label: "Log audit", href: "/admin/audit-logs", icon: History },
      ],
    },
  ];

  const mentorGroups: NavGroup[] = [
    {
      title: "UTAMA",
      items: [
        { label: "Ringkasan", href: "/mentor", icon: LayoutDashboard, exact: true },
        { label: "Peserta bimbingan", href: "/mentor/interns", icon: UsersRound },
      ],
    },
    {
      title: "TINJAUAN",
      items: [
        {
          label: "Koreksi & GPS",
          href: "/mentor/reviews",
          icon: ClipboardList,
          badge: pendingReviewCount > 0 ? pendingReviewCount : undefined,
          badgeTone: "teal",
        },
        ...(APP_CONFIG.ENABLE_FR27_LEAVES
          ? [
              {
                label: "Izin & sakit",
                href: "/mentor/leaves",
                icon: FileText,
                badge: pendingLeaveCount > 0 ? pendingLeaveCount : undefined,
                badgeTone: "teal" as const,
              },
            ]
          : []),
        { label: "Jurnal harian", href: "/mentor/journals", icon: BookOpenText },
      ],
    },
    {
      title: "LAPORAN",
      items: [
        { label: "Rekap presensi", href: "/mentor/reports", icon: ChartNoAxesCombined },
      ],
    },
  ];

  const groups = role === "admin" ? adminGroups : mentorGroups;
  const roleNotifications = db.notifications.filter((n) => n.role === role);
  const unreadCount = roleNotifications.filter((n) => !n.isRead).length;

  const displayUser =
    session?.user.role === role
      ? session.user
      : role === "admin"
      ? db.users.find((u) => u.role === "admin")
      : db.users.find((u) => u.role === "mentor");

  const userUnit = displayUser
    ? db.units.find((u) => u.id === displayUser.unitId)
    : undefined;

  const isNavActive = (item: NavItem) => {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  const handleConfirmLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      setLogoutOpen(false);
      router.push("/login");
    } finally {
      setLoggingOut(false);
    }
  };

  React.useEffect(() => {
    if (!authReady) return;
    if (!session) {
      router.replace("/login");
    } else if (session.user.role !== role) {
      router.replace(session.user.role === "admin" ? "/admin" : "/mentor");
    }
  }, [authReady, session, role, router]);

  // Biarkan render mulus bahkan sebelum sesi selesai diverifikasi (menghindari flicker)
  if (!authReady || !session || session.user.role !== role) {
    return <div className="min-h-screen bg-app-bg" />;
  }

  return (
    <div className="flex min-h-screen bg-app-bg">
      {/* Sidebar Navy PT TIMAH */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 flex flex-col bg-brand-navy text-white transition-all duration-200 overflow-hidden",
          sidebarOpen ? "w-[244px]" : "w-[74px]"
        )}
      >
        {/* Header strip putih Logo Timah (Component 1) */}
        <Link
          href={role === "admin" ? "/admin" : "/mentor"}
          className="flex h-[72px] shrink-0 items-center justify-center bg-white border-b border-border-default px-4"
        >
          {sidebarOpen ? (
            <div className="relative h-[46px] w-[172px]">
              <Image
                src="/images/logo-timah.png"
                alt="Logo PT TIMAH"
                fill
                className="object-contain"
                priority
              />
            </div>
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-brand-navy text-[13px] font-bold text-white">
              PT
            </div>
          )}
        </Link>

        {/* Menu Navigasi */}
        <nav className="relative z-10 flex-1 overflow-y-auto px-3 py-5 space-y-5">
          {groups.map((group) => (
            <div key={group.title}>
              {sidebarOpen && (
                <p className="mb-2 px-3.5 text-[11px] font-semibold uppercase tracking-[1.1px] text-text-on-dark-label">
                  {group.title}
                </p>
              )}
              <ul className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = isNavActive(item);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        title={!sidebarOpen ? item.label : undefined}
                        className={cn(
                          "relative flex h-[43px] items-center gap-3 rounded-[7px] px-3.5 text-[14px] font-medium tracking-[-0.15px] transition-colors",
                          active
                            ? "bg-brand-navy-active text-white"
                            : "text-text-on-dark hover:bg-white/10"
                        )}
                      >
                        {active && (
                          <span
                            className="absolute left-0 top-1/2 h-[25px] w-[3px] -translate-y-1/2 rounded-r-[3px] bg-brand-teal"
                            aria-hidden="true"
                          />
                        )}
                        <Icon
                          className={cn(
                            "h-[19px] w-[19px] shrink-0",
                            active ? "text-brand-teal" : "text-text-on-dark-muted"
                          )}
                        />
                        {sidebarOpen && (
                          <>
                            <span className="truncate flex-1">{item.label}</span>
                            {item.badge !== undefined && (
                              <span className="inline-flex h-[22px] min-w-[24px] items-center justify-center rounded-[6px] bg-brand-teal px-1.5 text-[11px] font-bold text-white tabular-nums">
                                {item.badge}
                              </span>
                            )}
                          </>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Ilustrasi kapal dan gelombang (aset vektor asli Figma) */}
        {sidebarOpen && (
          <div className="pointer-events-none relative h-[126px] w-full shrink-0 opacity-90">
            <Image
              src="/images/kapal-gelombang.svg"
              alt=""
              fill
              className="object-cover object-bottom"
            />
          </div>
        )}

        {/* Profil bawah + Logout */}
        <div className="relative z-10 border-t border-sidebar-divider px-4 py-4">
          <div className="flex items-center gap-3">
            <UserAvatar
              name={displayUser?.fullName ?? (role === "admin" ? "Admin" : "Mentor")}
              seed={displayUser?.id ?? role}
              className="border border-white/15"
            />
            {sidebarOpen && (
              <>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold text-white">
                    {displayUser?.fullName ?? (role === "admin" ? "Admin" : "Mentor")}
                  </p>
                  <p className="truncate text-[11px] text-text-on-dark-muted">
                    {role === "admin"
                      ? "Admin"
                      : `Mentor · ${userUnit?.name ?? "Non-ERP"}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setLogoutOpen(true)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[7px] text-text-on-dark-muted hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                  aria-label="Keluar dari akun"
                  title="Keluar"
                >
                  <LogOut className="h-[18px] w-[18px]" />
                </button>
              </>
            )}
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div
        className={cn(
          "flex min-h-screen flex-1 flex-col transition-all duration-200 min-w-0",
          sidebarOpen ? "ml-[244px]" : "ml-[74px]"
        )}
      >
        {/* Topbar 72px */}
        <header className="sticky top-0 z-20 flex h-[72px] shrink-0 items-center justify-between gap-4 border-b border-border-default bg-white px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="flex h-9 w-9 items-center justify-center rounded-[7px] text-text-secondary hover:bg-surface-subtle hover:text-brand-navy transition-colors cursor-pointer"
              aria-label="Tampilkan atau sembunyikan navigasi"
            >
              <PanelsTopLeft className="h-[19px] w-[19px]" />
            </button>
            <span className="h-5 w-px bg-border-default" aria-hidden="true" />
            <div className="flex items-center gap-2 text-[14px] min-w-0">
              <span className="font-medium text-text-muted">
                {role === "admin" ? "Admin" : "Mentor"}
              </span>
              <ChevronRight className="h-4 w-4 text-text-subtle shrink-0" />
              <span className="font-semibold text-brand-navy truncate">
                {breadcrumb}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:flex items-center gap-2 rounded-[8px] px-3 py-1.5 text-[13px] font-medium text-text-secondary">
              <Building2 className="h-4 w-4 text-text-muted" />
              <span>{APP_CONFIG.DEFAULT_OFFICE_LABEL}</span>
            </div>
            <span className="hidden md:block h-5 w-px bg-border-default" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              className="relative flex h-9 w-9 items-center justify-center rounded-[8px] text-text-secondary hover:bg-surface-subtle hover:text-brand-navy transition-colors cursor-pointer"
              aria-label="Notifikasi"
            >
              <Bell className="h-[19px] w-[19px]" />
              {unreadCount > 0 && (
                <span className="absolute right-[7px] top-[7px] h-2 w-2 rounded-full bg-brand-red ring-2 ring-white" />
              )}
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 px-6 lg:px-8 py-7 max-w-[1360px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Modal Notifikasi */}
      <Dialog open={notifOpen} onOpenChange={setNotifOpen}>
        <DialogContent className="max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Notifikasi</DialogTitle>
          </DialogHeader>
          <div className="divide-y divide-border-default max-h-[420px] overflow-y-auto">
            {roleNotifications.length === 0 ? (
              <p className="px-6 py-10 text-center text-[14px] text-text-muted">
                Tidak ada notifikasi baru.
              </p>
            ) : (
              roleNotifications.map((n) => {
                const NotifIcon = n.href.includes("/requests") || n.href.includes("/reviews")
                  ? ClipboardList
                  : n.href.includes("/schedules")
                  ? CalendarDays
                  : n.href.includes("/placements") || n.href.includes("/locations")
                  ? MapPin
                  : n.href.includes("/leaves")
                  ? FileText
                  : Bell;

                return (
                  <Link
                    key={n.id}
                    href={n.href}
                    onClick={() => {
                      markNotificationRead(n.id);
                      setNotifOpen(false);
                    }}
                    className="flex items-center justify-between gap-4 px-6 py-5 bg-white hover:bg-surface-subtle transition-colors"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <NotifIcon
                        className="h-[22px] w-[22px] shrink-0 text-action-blue"
                        strokeWidth={1.75}
                      />
                      <div className="min-w-0">
                        <p className="text-[15px] font-bold leading-[21px] text-brand-navy truncate">
                          {n.title}
                        </p>
                        <p className="mt-0.5 text-[14px] leading-[20px] text-text-secondary truncate">
                          {n.description}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="h-[18px] w-[18px] shrink-0 text-text-subtle" />
                  </Link>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Konfirmasi Logout */}
      <Dialog open={logoutOpen} onOpenChange={setLogoutOpen}>
        <DialogContent className="max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Keluar dari akun?</DialogTitle>
          </DialogHeader>
          <div className="px-6 py-5">
            <p className="text-[14px] text-text-secondary leading-[22px]">
              Sesi {role === "admin" ? "admin" : "mentor"} di perangkat ini akan berakhir. Anda perlu masuk kembali untuk mengakses portal.
            </p>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={loggingOut}
              onClick={() => setLogoutOpen(false)}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              disabled={loggingOut}
              onClick={handleConfirmLogout}
            >
              {loggingOut && <Loader2 className="h-4 w-4 animate-spin" />}
              {loggingOut ? "Keluar..." : "Keluar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

