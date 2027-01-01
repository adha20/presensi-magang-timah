import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { clearBrowserTokenCache } from "@/lib/web-api-adapter";
import type { UserProfile } from "@/types/domain";

export async function signInWithSupabase(
  email: string,
  password: string
): Promise<{ ok: true; accessToken?: string } | { ok: false; message: string }> {
  const normalized = email.trim().toLowerCase();
  if (!normalized || !password) {
    return { ok: false, message: "Email atau kata sandi salah." };
  }

  try {
    clearBrowserTokenCache();
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalized,
      password,
    });
    if (error) {
      return {
        ok: false,
        message: error.message.includes("Invalid")
          ? "Email atau kata sandi salah."
          : error.message,
      };
    }
    return { ok: true, accessToken: data.session?.access_token };
  } catch (err) {
    return {
      ok: false,
      message: (err as Error).message || "Gagal menghubungi layanan autentikasi.",
    };
  }
}

export async function signOutSupabase(): Promise<void> {
  clearBrowserTokenCache();
  try {
    const supabase = getSupabaseBrowserClient();
    await supabase.auth.signOut();
  } catch {
    // Abaikan jika env belum diatur
  }
}

export function getHomePathForRole(role: UserProfile["role"]): string {
  if (role === "admin") return "/admin";
  if (role === "mentor") return "/mentor";
  return "/login";
}
