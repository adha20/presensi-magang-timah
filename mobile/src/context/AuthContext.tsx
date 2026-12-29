import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { getSupabaseMobileClient } from "@/lib/supabase";
import { ApiHttpError, getApiBaseUrl, mobileApiFetch, setApiBaseUrl } from "@/lib/api";
import type { MeTodayResponse } from "@/types/api";

interface AuthContextValue {
  initializing: boolean;
  authenticated: boolean;
  meToday: MeTodayResponse | null;
  apiBaseUrl: string;
  sessionError: string | null;
  refreshToday: () => Promise<MeTodayResponse | null>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  updateApiUrl: (nextUrl: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs);
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [initializing, setInitializing] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [meToday, setMeToday] = useState<MeTodayResponse | null>(null);
  const [apiBaseUrl, setBaseUrlState] = useState("");
  const [sessionError, setSessionError] = useState<string | null>(null);

  const signOut = useCallback(async () => {
    try {
      const supabase = getSupabaseMobileClient();
      await supabase.auth.signOut({ scope: "local" });
    } catch {
      // Abaikan bila env belum diatur
    }
    setAuthenticated(false);
    setMeToday(null);
  }, []);

  const refreshToday = useCallback(async (): Promise<MeTodayResponse | null> => {
    try {
      const data = await mobileApiFetch<MeTodayResponse>("/api/v1/me/today");
      setMeToday(data);
      setAuthenticated(true);
      setSessionError(null);
      return data;
    } catch (err) {
      if (err instanceof ApiHttpError && err.status === 401) {
        await signOut();
        return null;
      }
      setSessionError((err as Error).message);
      return null;
    }
  }, [signOut]);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      const url = await getApiBaseUrl();
      if (active) setBaseUrlState(url);
      try {
        const supabase = getSupabaseMobileClient();
        const { data } = await withTimeout(
          supabase.auth.getSession(),
          8000,
          "Gagal memulihkan sesi awal dalam 8 detik. Silakan masuk ulang."
        );
        if (data.session?.access_token) {
          await refreshToday();
        }
      } catch (err) {
        if (active) setSessionError((err as Error).message);
      } finally {
        if (active) setInitializing(false);
      }
    }
    void bootstrap();
    return () => {
      active = false;
    };
  }, [refreshToday]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const supabase = getSupabaseMobileClient();
      const { error } = await withTimeout(
        supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password
        }),
        12000,
        "Timeout saat menghubungi layanan autentikasi Supabase. Periksa koneksi internet HP."
      );
      if (error) {
        throw new Error(
          error.message.includes("Invalid")
            ? "Email atau kata sandi tidak cocok."
            : error.message
        );
      }
      try {
        const today = await mobileApiFetch<MeTodayResponse>("/api/v1/me/today");
        setMeToday(today);
        setAuthenticated(true);
        setSessionError(null);
      } catch (err) {
        await supabase.auth.signOut({ scope: "local" }).catch(() => {});
        if (err instanceof ApiHttpError && err.status === 403 && err.code === "FORBIDDEN") {
          throw new Error("Akun Mentor/Admin harus masuk melalui Web Dashboard, bukan aplikasi peserta.");
        }
        throw err;
      }
    },
    []
  );

  const updateApiUrl = useCallback(async (nextUrl: string) => {
    const saved = await setApiBaseUrl(nextUrl);
    setBaseUrlState(saved);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        initializing,
        authenticated,
        meToday,
        apiBaseUrl,
        sessionError,
        refreshToday,
        signIn,
        signOut,
        updateApiUrl
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth harus dipakai di dalam AuthProvider.");
  }
  return ctx;
}
