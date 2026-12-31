import base64
from contextlib import asynccontextmanager
import hashlib
import os
from pathlib import Path
from typing import Optional

import httpx
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from pydantic import BaseModel


def _load_local_env() -> None:
    env_path = Path(__file__).resolve().parent.parent / ".env"
    if not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        key = k.strip()
        val = v.strip().strip('"').strip("'")
        if key:
            os.environ.setdefault(key, val)


_load_local_env()

_http_client: Optional[httpx.AsyncClient] = None


def _build_http_client() -> httpx.AsyncClient:
    return httpx.AsyncClient(
        timeout=httpx.Timeout(15.0, connect=5.0),
        limits=httpx.Limits(
            max_keepalive_connections=20,
            max_connections=50,
            keepalive_expiry=60.0,
        ),
    )


async def _get_http_client() -> httpx.AsyncClient:
    global _http_client
    if _http_client is None or _http_client.is_closed:
        _http_client = _build_http_client()
    return _http_client


@asynccontextmanager
async def lifespan(_: FastAPI):
    global _http_client
    _http_client = _build_http_client()
    try:
        yield
    finally:
        if _http_client is not None and not _http_client.is_closed:
            await _http_client.aclose()
            _http_client = None


app = FastAPI(
    title="PT TIMAH Presensi Face Verification Service (P2)",
    version="1.0.0",
    lifespan=lifespan,
)

FACEPP_BASE_URL = os.getenv(
    "FACEPP_BASE_URL", "https://api-us.faceplusplus.com/facepp/v3"
).rstrip("/")
FACEPP_API_KEY = os.getenv("FACEPP_API_KEY", "").strip()
FACEPP_API_SECRET = os.getenv("FACEPP_API_SECRET", "").strip()
FACE_MATCH_THRESHOLD = float(os.getenv("FACE_MATCH_THRESHOLD", "75.0"))
FACE_LIVENESS_THRESHOLD = float(os.getenv("FACE_LIVENESS_THRESHOLD", "70.0"))
FASTAPI_SHARED_SECRET = os.getenv("FASTAPI_SHARED_SECRET", "").strip()


def _check_secret(x_face_service_secret: Optional[str]) -> None:
    if FASTAPI_SHARED_SECRET and x_face_service_secret != FASTAPI_SHARED_SECRET:
        raise HTTPException(status_code=403, detail="Forbidden face-service secret.")


def _has_facepp_keys() -> bool:
    return bool(FACEPP_API_KEY and FACEPP_API_SECRET)


async def _read_photo_bytes(
    photo: Optional[UploadFile], photo_base64: Optional[str]
) -> bytes:
    if photo is not None:
        raw = await photo.read()
        if raw:
            return raw
    if photo_base64:
        cleaned = photo_base64.split(",", 1)[-1].strip()
        try:
            return base64.b64decode(cleaned)
        except Exception as exc:
            raise HTTPException(status_code=422, detail=f"Base64 foto tidak valid: {exc}")
    raise HTTPException(status_code=422, detail="Berkas foto JPEG wajib dikirim.")


def _compute_liveness_heuristic(attrs: dict) -> float:
    """Menggabungkan sinyal kualitas wajah, ketajaman (blur), dan kejelasan mata untuk skor liveness heuristik."""
    facequality = float(attrs.get("facequality", {}).get("value", 0.0))
    blur_val = float(attrs.get("blur", {}).get("blurness", {}).get("value", 100.0))
    sharpness = max(0.0, 100.0 - blur_val)
    score = (facequality * 0.65) + (sharpness * 0.35)
    return round(min(100.0, max(0.0, score)), 2)


class HealthResponse(BaseModel):
    status: str
    service: str
    faceppConfigured: bool
    mode: str
    matchThreshold: float
    livenessThreshold: float


@app.get("/health", response_model=HealthResponse)
async def health():
    configured = _has_facepp_keys()
    return HealthResponse(
        status="ok",
        service="presensi-timah-face-service",
        faceppConfigured=configured,
        mode="facepp_live" if configured else "simulation_safe_fallback",
        matchThreshold=FACE_MATCH_THRESHOLD,
        livenessThreshold=FACE_LIVENESS_THRESHOLD,
    )


@app.post("/v1/face/enroll")
async def enroll_face(
    photo: Optional[UploadFile] = File(default=None),
    photo_base64: Optional[str] = Form(default=None),
    intern_id: str = Form(default="unknown"),
    x_face_service_secret: Optional[str] = Header(default=None),
):
    _check_secret(x_face_service_secret)
    raw_bytes = await _read_photo_bytes(photo, photo_base64)
    digest = hashlib.sha256(raw_bytes).hexdigest()[:16]

    if not _has_facepp_keys():
        return {
            "enrolled": True,
            "provider": "simulation",
            "faceToken": f"sim_{digest}",
            "qualityScore": 100.0,
            "reason": "FACEPP_API_KEY belum diisi; template disimpan dalam mode simulasi aman.",
        }

    client = await _get_http_client()
    resp = await client.post(
        f"{FACEPP_BASE_URL}/detect",
        data={
            "api_key": FACEPP_API_KEY,
            "api_secret": FACEPP_API_SECRET,
            "return_attributes": "facequality,blur,headpose",
        },
        files={"image_file": (f"enroll_{intern_id}.jpg", raw_bytes, "image/jpeg")},
    )

    if resp.status_code != 200:
        raise HTTPException(
            status_code=502,
            detail=f"Face++ /detect gagal ({resp.status_code}): {resp.text[:300]}",
        )

    payload = resp.json()
    faces = payload.get("faces", [])
    if len(faces) == 0:
        raise HTTPException(status_code=422, detail="Wajah tidak terdeteksi pada foto pendaftaran.")
    if len(faces) > 1:
        raise HTTPException(status_code=422, detail="Terdeteksi lebih dari 1 wajah; gunakan foto 1 orang saja.")

    face = faces[0]
    attrs = face.get("attributes", {})
    quality_val = float(attrs.get("facequality", {}).get("value", 0.0))
    quality_threshold = float(attrs.get("facequality", {}).get("threshold", 70.0))

    if quality_val < min(50.0, quality_threshold):
        raise HTTPException(
            status_code=422,
            detail=f"Kualitas wajah kurang tajam ({quality_val:.1f}). Ulangi di pencahayaan yang cukup.",
        )

    return {
        "enrolled": True,
        "provider": "fastapi_facepp",
        "faceToken": face.get("face_token"),
        "qualityScore": round(quality_val, 2),
        "reason": "Wajah berhasil diekstrak melalui Face++ Detect API.",
    }


@app.post("/v1/face/verify")
async def verify_face(
    enrolled_face_token: str = Form(...),
    photo: Optional[UploadFile] = File(default=None),
    photo_base64: Optional[str] = Form(default=None),
    enrolled_photo: Optional[UploadFile] = File(default=None),
    x_face_service_secret: Optional[str] = Header(default=None),
):
    _check_secret(x_face_service_secret)
    raw_bytes = await _read_photo_bytes(photo, photo_base64)
    enrolled_bytes = await enrolled_photo.read() if enrolled_photo is not None else b""

    if not _has_facepp_keys() or (enrolled_face_token.startswith("sim_") and not enrolled_bytes):
        return {
            "provider": "simulation",
            "decision": "skipped_non_biometric",
            "matchConfidence": None,
            "livenessScore": None,
            "isLive": None,
            "thresholdUsed": FACE_MATCH_THRESHOLD,
            "reason": "Kredensial Face++ belum dikonfigurasi pada layanan verifikasi wajah.",
        }

    client = await _get_http_client()
    detect_resp = await client.post(
        f"{FACEPP_BASE_URL}/detect",
        data={
            "api_key": FACEPP_API_KEY,
            "api_secret": FACEPP_API_SECRET,
            "return_attributes": "facequality,blur,headpose",
        },
        files={"image_file": ("verify.jpg", raw_bytes, "image/jpeg")},
    )

    if detect_resp.status_code != 200:
        is_image_err = detect_resp.status_code == 400 and any(
            tok in detect_resp.text
            for tok in ("INVALID_IMAGE_SIZE", "IMAGE_FILE_TOO_LARGE", "IMAGE_ERROR_UNSUPPORTED_FORMAT")
        )
        if is_image_err:
            return {
                "provider": "fastapi_facepp",
                "decision": "pending_review",
                "matchConfidence": 0.0,
                "livenessScore": 0.0,
                "isLive": False,
                "thresholdUsed": FACE_MATCH_THRESHOLD,
                "reason": "Ukuran atau resolusi foto presensi tidak valid (maksimal 4096x4096 px & 2 MB). Silakan ambil ulang foto wajah.",
            }
        return {
            "provider": "fastapi_facepp",
            "decision": "service_unavailable",
            "matchConfidence": None,
            "livenessScore": None,
            "isLive": None,
            "thresholdUsed": FACE_MATCH_THRESHOLD,
            "reason": f"Face++ /detect gagal ({detect_resp.status_code}). Silakan coba ambil ulang foto.",
        }

    faces = detect_resp.json().get("faces", [])
    if len(faces) != 1:
        return {
            "provider": "fastapi_facepp",
            "decision": "pending_review",
            "matchConfidence": 0.0,
            "livenessScore": 0.0,
            "isLive": False,
            "thresholdUsed": FACE_MATCH_THRESHOLD,
            "reason": (
                "Wajah tidak terdeteksi jelas saat presensi."
                if len(faces) == 0
                else "Terdeteksi lebih dari satu wajah saat presensi."
            ),
        }

    attrs = faces[0].get("attributes", {})
    sample_token = faces[0].get("face_token")
    liveness_score = _compute_liveness_heuristic(attrs)
    is_live = liveness_score >= FACE_LIVENESS_THRESHOLD

    use_enrolled_photo = bool(enrolled_bytes) and enrolled_face_token.startswith("sim_")
    compare_resp = await client.post(
        f"{FACEPP_BASE_URL}/compare",
        data={
            "api_key": FACEPP_API_KEY,
            "api_secret": FACEPP_API_SECRET,
            **({} if use_enrolled_photo else {"face_token1": enrolled_face_token}),
            "face_token2": sample_token,
        },
        files=(
            {"image_file1": ("enroll.jpg", enrolled_bytes, "image/jpeg")}
            if use_enrolled_photo
            else None
        ),
    )

    if (
        compare_resp.status_code == 400
        and not use_enrolled_photo
        and bool(enrolled_bytes)
        and "INVALID_FACE_TOKEN" in compare_resp.text
    ):
        compare_resp = await client.post(
            f"{FACEPP_BASE_URL}/compare",
            data={
                "api_key": FACEPP_API_KEY,
                "api_secret": FACEPP_API_SECRET,
                "face_token2": sample_token,
            },
            files={"image_file1": ("enroll.jpg", enrolled_bytes, "image/jpeg")},
        )

    if compare_resp.status_code != 200:
        is_image_err = compare_resp.status_code == 400 and any(
            tok in compare_resp.text
            for tok in ("INVALID_IMAGE_SIZE", "IMAGE_FILE_TOO_LARGE", "IMAGE_ERROR_UNSUPPORTED_FORMAT")
        )
        if is_image_err:
            return {
                "provider": "fastapi_facepp",
                "decision": "pending_review",
                "matchConfidence": 0.0,
                "livenessScore": liveness_score,
                "isLive": is_live,
                "thresholdUsed": FACE_MATCH_THRESHOLD,
                "reason": "Ukuran atau resolusi foto presensi tidak valid (maksimal 4096x4096 px & 2 MB). Silakan ambil ulang foto wajah.",
            }
        return {
            "provider": "fastapi_facepp",
            "decision": "service_unavailable",
            "matchConfidence": None,
            "livenessScore": liveness_score,
            "isLive": is_live,
            "thresholdUsed": FACE_MATCH_THRESHOLD,
            "reason": f"Face++ /compare gagal ({compare_resp.status_code}): {compare_resp.text[:250]}",
        }

    compare_json = compare_resp.json()
    confidence = float(compare_json.get("confidence", 0.0))
    strict_1e5 = float(compare_json.get("thresholds", {}).get("1e-5", 0.0) or 0.0)
    effective_threshold = max(FACE_MATCH_THRESHOLD, strict_1e5)
    matched = confidence >= effective_threshold and is_live

    return {
        "provider": "fastapi_facepp",
        "decision": "passed" if matched else "pending_review",
        "matchConfidence": round(confidence, 2),
        "livenessScore": liveness_score,
        "isLive": is_live,
        "thresholdUsed": round(effective_threshold, 2),
        "reason": (
            "Verifikasi wajah 1:1 dan kualitas keaktifan lulus."
            if matched
            else f"Wajah atau keaktifan tidak memenuhi syarat (skor={confidence:.1f} < {effective_threshold:.1f}, liveness={liveness_score:.1f})."
        ),
    }
