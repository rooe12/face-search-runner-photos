import base64
import hmac
import io
import logging
import os
from contextlib import asynccontextmanager
from typing import Optional

import cv2
import numpy as np
import onnxruntime as ort
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from insightface.app import FaceAnalysis
from PIL import Image, ImageOps

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("ai-embed-service")

MODEL_NAME = os.getenv("INSIGHTFACE_MODEL", "buffalo_l")
MODEL_ROOT = os.getenv("INSIGHTFACE_HOME", os.path.expanduser("~/.insightface"))
DET_SIZE = int(os.getenv("DET_SIZE", "640"))
MAX_IMAGE_EDGE = int(os.getenv("MAX_IMAGE_EDGE", "1600"))
MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_BYTES", str(10 * 1024 * 1024)))
API_KEY = os.getenv("API_KEY", "").strip()

face_analyzer: Optional[FaceAnalysis] = None


def load_face_analyzer() -> FaceAnalysis:
    available = ort.get_available_providers()
    providers = (
        ["CUDAExecutionProvider", "CPUExecutionProvider"]
        if "CUDAExecutionProvider" in available
        else ["CPUExecutionProvider"]
    )
    ctx_id = 0 if "CUDAExecutionProvider" in providers else -1
    logger.info("Loading InsightFace model '%s' with providers=%s", MODEL_NAME, providers)
    analyzer = FaceAnalysis(
        name=MODEL_NAME,
        root=MODEL_ROOT,
        allowed_modules=["detection", "recognition"],
        providers=providers,
    )
    analyzer.prepare(ctx_id=ctx_id, det_size=(DET_SIZE, DET_SIZE))
    logger.info("InsightFace model '%s' ready.", MODEL_NAME)
    return analyzer


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global face_analyzer
    face_analyzer = load_face_analyzer()
    yield


ALLOWED_ORIGINS = [
    o.strip()
    for o in os.getenv(
        "ALLOWED_ORIGINS",
        "https://photo.1a.com.vn,https://1a.com.vn,https://runner-face-search.pages.dev",
    ).split(",")
    if o.strip()
]

app = FastAPI(
    title="RunROOE Face Embedding Service",
    description="Trích xuất vector khuôn mặt 512 chiều từ ảnh selfie bằng InsightFace (buffalo_l).",
    version="1.2.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "X-API-Key"],
)


def decode_image_bytes(raw_bytes: bytes) -> np.ndarray:
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Ảnh gửi lên bị rỗng.")
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Ảnh vượt quá dung lượng tối đa 10MB.")

    try:
        pil_img = Image.open(io.BytesIO(raw_bytes))
        pil_img = ImageOps.exif_transpose(pil_img)
        if pil_img.mode != "RGB":
            pil_img = pil_img.convert("RGB")
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail="Không thể đọc file ảnh. Hãy chọn ảnh JPG, PNG hoặc WebP hợp lệ.",
        ) from exc

    width, height = pil_img.size
    max_edge = max(width, height)
    if max_edge > MAX_IMAGE_EDGE:
        scale = MAX_IMAGE_EDGE / float(max_edge)
        pil_img = pil_img.resize(
            (max(1, int(width * scale)), max(1, int(height * scale))),
            Image.Resampling.LANCZOS,
        )

    rgb_array = np.asarray(pil_img, dtype=np.uint8)
    return cv2.cvtColor(rgb_array, cv2.COLOR_RGB2BGR)


def decode_base64_payload(image_base64: str) -> bytes:
    cleaned = image_base64.strip()
    if "," in cleaned and cleaned.lower().startswith("data:image"):
        cleaned = cleaned.split(",", 1)[1]
    try:
        return base64.b64decode(cleaned, validate=False)
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Dữ liệu image_base64 không hợp lệ.") from exc


@app.get("/")
@app.get("/health")
async def health():
    return {
        "status": "ok" if face_analyzer is not None else "loading",
        "model": MODEL_NAME,
        "det_size": DET_SIZE,
    }


@app.post("/embed")
async def embed_face(request: Request):
    if API_KEY:
        provided = request.headers.get("X-API-Key", "").strip()
        if not provided or not hmac.compare_digest(provided, API_KEY):
            raise HTTPException(status_code=401, detail="Invalid API key.")

    if face_analyzer is None:
        raise HTTPException(status_code=503, detail="Model đang được khởi tạo, vui lòng thử lại.")

    content_type = (request.headers.get("content-type") or "").lower()
    raw_bytes: Optional[bytes] = None

    if "multipart/form-data" in content_type:
        form = await request.form()
        upload = form.get("file") or form.get("image")
        if upload is None or not hasattr(upload, "read"):
            raise HTTPException(
                status_code=400,
                detail="Thiếu trường file/image trong multipart/form-data.",
            )
        raw_bytes = await upload.read()
    elif "application/json" in content_type:
        try:
            body = await request.json()
        except Exception as exc:
            raise HTTPException(status_code=400, detail="JSON body không hợp lệ.") from exc
        b64_str = body.get("image_base64") or body.get("image")
        if not isinstance(b64_str, str) or not b64_str.strip():
            raise HTTPException(status_code=400, detail="Thiếu trường image_base64.")
        raw_bytes = decode_base64_payload(b64_str)
    else:
        raise HTTPException(
            status_code=415,
            detail="Hỗ trợ multipart/form-data (file/image) hoặc application/json (image_base64).",
        )

    bgr_img = decode_image_bytes(raw_bytes)
    faces = face_analyzer.get(bgr_img)

    if not faces:
        raise HTTPException(
            status_code=422,
            detail="Không phát hiện khuôn mặt nào trong ảnh. Hãy chụp gần hơn, rõ sáng và bỏ kính râm.",
        )

    # Chọn khuôn mặt có diện tích bounding box lớn nhất trong ảnh selfie
    largest_face = max(
        faces,
        key=lambda f: max(0.0, float(f.bbox[2] - f.bbox[0]))
        * max(0.0, float(f.bbox[3] - f.bbox[1])),
    )

    # Dùng normed_embedding (đã chuẩn hóa L2, phù hợp trực tiếp cho Cosine similarity trên Pinecone)
    normed = getattr(largest_face, "normed_embedding", None)
    if normed is None:
        vec = np.asarray(largest_face.embedding, dtype=np.float32)
        norm = float(np.linalg.norm(vec))
        normed = vec / norm if norm > 0 else vec

    embedding = [round(float(x), 6) for x in normed.tolist()]

    return {
        "embedding": embedding,
        "dim": len(embedding),
        "faces_detected": len(faces),
        "det_score": round(float(largest_face.det_score), 4),
    }
