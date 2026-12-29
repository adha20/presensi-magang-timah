import type { DatabaseState, SessionState, UserProfile } from "@/types/domain";

const SESSION_KEY = "timah_presensi_session_v1";

export function authenticateMock(
  db: DatabaseState,
  email: string,
  password: string
): { ok: true; session: SessionState } | { ok: false; message: string } {
  const normalized = email.trim().toLowerCase();
  if (!normalized || !password) {
    return { ok: false, message: "Email atau kata sandi salah." };
  }

  const user = db.users.find(
    (u) =>
      u.email.toLowerCase() === normalized &&
      (u.role === "admin" || u.role === "mentor") &&
      u.isActive
  );

  // Pesan aman (FR-02): tidak membocorkan apakah email terdaftar atau kata sandi yang keliru
  if (!user || (user.demoPassword && user.demoPassword !== password)) {
    return { ok: false, message: "Email atau kata sandi salah." };
  }

  const session: SessionState = {
    user,
    loggedInAt: new Date().toISOString(),
  };

  if (typeof window !== "undefined") {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }

  return { ok: true, session };
}

export function loadStoredSession(): SessionState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionState;
    if (!parsed?.user?.id || !parsed?.user?.role) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearStoredSession(): void {
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(SESSION_KEY);
  }
}

export function getHomePathForRole(role: UserProfile["role"]): string {
  if (role === "admin") return "/admin";
  if (role === "mentor") return "/mentor";
  return "/login";
}

