import AsyncStorage from "@react-native-async-storage/async-storage";
import { getSupabaseMobileClient } from "./supabase";

const STORAGE_API_URL_KEY = "timah_api_base_url";
let cachedBaseUrl: string | null = null;

export class ApiHttpError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function getApiBaseUrl(): Promise<string> {
  if (cachedBaseUrl) {
    return cachedBaseUrl;
  }
  const saved = await AsyncStorage.getItem(STORAGE_API_URL_KEY);
  const raw = saved || process.env.EXPO_PUBLIC_API_BASE_URL || "http://192.168.1.10:3000";
  const resolved = raw.trim().replace(/\/$/, "");
  cachedBaseUrl = resolved;
  return resolved;
}

export async function setApiBaseUrl(url: string): Promise<string> {
  const normalized = url.trim().replace(/\/$/, "");
  cachedBaseUrl = normalized;
  await AsyncStorage.setItem(STORAGE_API_URL_KEY, normalized);
  return normalized;
}

async function fetchTextWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<{ res: Response; text: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const text = await res.text();
    return { res, text };
  } finally {
    clearTimeout(timer);
  }
}

function parseJsonSafe(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function checkApiHealth(
  customBaseUrl?: string
): Promise<{ ok: boolean; message: string }> {
  const baseUrl = customBaseUrl?.trim().replace(/\/$/, "") || (await getApiBaseUrl());
  try {
    const { res, text } = await fetchTextWithTimeout(`${baseUrl}/api/v1/health`, { method: "GET" }, 5000);
    const json = parseJsonSafe(text) as { serverTimeWib?: string } | null;
    if (!res.ok) {
      return { ok: false, message: `Server merespons HTTP ${res.status} di ${baseUrl}.` };
    }
    const wib = json?.serverTimeWib ? ` • WIB ${json.serverTimeWib}` : "";
    return { ok: true, message: `Terhubung ke ${baseUrl}${wib}` };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return {
        ok: false,
        message: `Timeout (5 dtk): HP tidak bisa menjangkau ${baseUrl}. Cek Wi-Fi/Hotspot, Firewall port 3000, atau URL tunnel.`
      };
    }
    return {
      ok: false,
      message: `Gagal terhubung ke ${baseUrl}. Pastikan backend Next.js menyala dan dapat diakses HP.`
    };
  }
}

export async function mobileApiFetch<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: Record<string, unknown> | FormData;
    idempotencyKey?: string;
    requireAuth?: boolean;
    timeoutMs?: number;
  } = {}
): Promise<T> {
  const baseUrl = await getApiBaseUrl();
  const headers: Record<string, string> = {};

  if (options.requireAuth !== false) {
    const supabase = getSupabaseMobileClient();
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      throw new ApiHttpError(401, "UNAUTHORIZED", "Sesi login telah berakhir. Silakan masuk ulang.");
    }
    headers.Authorization = `Bearer ${token}`;
  }

  if (options.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }

  let fetchBody: BodyInit | undefined;
  if (options.body instanceof FormData) {
    fetchBody = options.body;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    fetchBody = JSON.stringify(options.body);
  }

  const timeoutMs = options.timeoutMs ?? (options.body instanceof FormData ? 35000 : 15000);
  let res: Response;
  let text: string;
  try {
    ({ res, text } = await fetchTextWithTimeout(
      `${baseUrl}${path}`,
      {
        method: options.method ?? "GET",
        headers,
        body: fetchBody
      },
      timeoutMs
    ));
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new ApiHttpError(
        0,
        "NETWORK_TIMEOUT",
        `Timeout (${Math.round(timeoutMs / 1000)} dtk): Server (${baseUrl}) tidak merespons. Pastikan npm run dev:web aktif dan HP bisa menjangkau IP/URL server.`
      );
    }
    const rawDetail = err instanceof Error && err.message ? ` [${err.message}]` : "";
    throw new ApiHttpError(
      0,
      "NETWORK_ERROR",
      `Tidak dapat terhubung ke server (${baseUrl}). Pastikan HP dan laptop Backend di jaringan yang sama atau gunakan URL tunnel.${rawDetail}`
    );
  }

  const json = parseJsonSafe(text);

  if (!res.ok) {
    const errObj = (json as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiHttpError(
      res.status,
      errObj?.code ?? "HTTP_ERROR",
      errObj?.message ?? `Permintaan gagal (kode ${res.status}).`
    );
  }

  return json as T;
}
