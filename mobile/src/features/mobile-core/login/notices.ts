export type Notice = { title: string; body: string; session?: boolean };

export function validateLogin(email: string, password: string): Notice | null {
  if (!/^[^\s@.]+(?:\.[^\s@.]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(email.trim())) {
    return { title: "Periksa email", body: "Masukkan alamat email lengkap yang diberikan admin PT TIMAH." };
  }
  if (!password.trim()) {
    return { title: "Kata sandi wajib diisi", body: "Masukkan kata sandi akun Anda." };
  }
  return null;
}

export function loginNotice(error: unknown): Notice {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const code = error && typeof error === "object" && "code" in error ? error.code : null;
  if (code === "ACCOUNT_INACTIVE" || /akun anda berstatus nonaktif/i.test(message)) {
    return { title: "Akun nonaktif", body: "Akses dinonaktifkan. Hubungi admin PT TIMAH untuk memeriksa status akun." };
  }
  if (code === "UNAUTHORIZED" || /sesi .*berakhir|session expired/i.test(message)) {
    return { session: true, title: "Sesi masuk telah berakhir", body: "Silakan masuk kembali dengan akun Anda untuk melanjutkan." };
  }
  if (code === "NETWORK_TIMEOUT" || /timeout|timed out|dalam 8 detik/i.test(message)) {
    return { title: "Waktu tunggu habis", body: "Layanan belum merespons. Periksa koneksi Anda dan coba lagi." };
  }
  if (code === "NETWORK_ERROR" || /network|failed to fetch|fetch failed|tidak dapat terhubung/i.test(message)) {
    return { title: "Koneksi gagal", body: "Periksa koneksi internet Anda. Jika sudah terhubung, coba lagi beberapa saat lagi." };
  }
  if (code === "invalid_credentials" || /email atau kata sandi tidak cocok|invalid login credentials/i.test(message)) {
    return { title: "Email atau kata sandi salah", body: "Periksa kembali email dan kata sandi dari admin PT TIMAH." };
  }
  if (code === "FORBIDDEN" || message.startsWith("Akun Mentor/Admin")) {
    return { title: "Akses terbatas", body: "Aplikasi ini khusus peserta. Mentor dan admin dapat masuk melalui dashboard web." };
  }
  if (/rate limit|too many requests/i.test(message)) {
    return { title: "Terlalu banyak percobaan", body: "Tunggu beberapa saat sebelum mencoba lagi." };
  }
  return { title: "Belum dapat masuk", body: "Coba lagi nanti. Jika masalah berlanjut, hubungi admin PT TIMAH." };
}
