# Service Verifikasi Wajah & Liveness (P2 — Python FastAPI + Face++)

Microservice opsional untuk tahap lanjutan **P2 (`11.2 Verifikasi wajah dan deteksi pemalsuan`)**.

## Menjalankan Secara Lokal

```bash
cd face-service
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

- Jika `FACEPP_API_KEY` dan `FACEPP_API_SECRET` diisi, endpoint `/v1/face/enroll` dan `/v1/face/verify` memanggil **Face++ REST API** (`/detect` dan `/compare`).
- Jika kredensial Face++ masih kosong, service merespons mode fallback aman (`simulation` / `skipped_non_biometric`) tanpa membuat aplikasi utama gagal.
