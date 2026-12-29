-- ============================================================================
-- 003_storage.sql — Konfigurasi Private Storage Bucket Bukti Presensi & Izin
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'attendance-evidence',
  'attendance-evidence',
  false,
  5242880,
  array['image/jpeg', 'application/pdf']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'application/pdf'];

-- Tidak ada policy baca/tulis publik untuk storage.objects.
-- Unggahan maupun pembuatan signed URL berumur pendek (60 detik) dilakukan
-- secara eksklusif oleh Next.js Route Handlers menggunakan SUPABASE_SERVICE_ROLE_KEY
-- setelah memeriksa otorisasi dan menulis audit_logs.
