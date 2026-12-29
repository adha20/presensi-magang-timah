# Magang TIMAH — Aplikasi Mobile Peserta (React Native + Expo)

Aplikasi mobile peserta magang PT TIMAH Tbk (Divisi ICT Non-ERP) di folder `mobile/`.

## Cara Menjalankan Lokal
1. Salin `mobile/.env.example` menjadi `mobile/.env` lalu isi:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY` *(HANYA publishable/anon key! Jangan pernah taruh `SUPABASE_SERVICE_ROLE_KEY` di folder `mobile/`)*
   - `EXPO_PUBLIC_API_BASE_URL` *(IP LAN laptop tempat Next.js berjalan, misal `http://192.168.1.10:3000`)*
2. Pasang paket (dari root repo maupun folder ini):
   ```powershell
   # Dari root repo:
   npm run install:all
   ```
3. Jalankan server **Web + API & Mobile Expo bersamaan** dari root repo:
   ```powershell
   npm run dev
   ```
   *(Atau jalankan Expo saja dari folder `mobile/`: `npm start`)*
4. Buka **Expo Go** di HP Android fisik (satu Wi-Fi dengan laptop) lalu pindai QR code.
   - Akun uji peserta: `peserta-a@timah-demo.local` / `peserta-b@timah-demo.local` (`DemoPassword123!`).
