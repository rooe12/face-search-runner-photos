"""
Modal.com Serverless AI Service + Background Google Drive Indexer cho RunROOE.

Cung cấp 2 dịch vụ trên cùng 1 image InsightFace buffalo_l (scale-to-zero, $30/tháng miễn phí):
  1. fastapi_app: API /embed (nhận diện selfie) và /health
  2. trigger_index: Webhook nhận lệnh quét thư mục Google Drive từ trang Admin (/admin),
     chạy nền song song nhiều worker và gửi tiến độ thời gian thực về Cloudflare D1.

Deploy:
  cd ai-service && modal deploy modal_app.py
"""

from typing import Any, Dict, List

import modal

APP_NAME = "runner-face-embed"

image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("build-essential", "g++", "libgl1", "libglib2.0-0")
    .pip_install(
        "fastapi==0.115.12",
        "python-multipart==0.0.20",
        "insightface==0.7.3",
        "onnxruntime==1.21.1",
        "rapidocr-onnxruntime==1.4.4",
        "opencv-python-headless==4.11.0.86",
        "numpy==1.26.4",
        "Pillow==11.2.1",
        "requests==2.32.3",
    )
    .run_commands(
        "python -c \"from insightface.app import FaceAnalysis; "
        "app = FaceAnalysis(name='buffalo_l', root='/root/.insightface', "
        "allowed_modules=['detection', 'recognition'], providers=['CPUExecutionProvider']); "
        "app.prepare(ctx_id=-1, det_size=(640, 640)); "
        "from rapidocr_onnxruntime import RapidOCR; RapidOCR()\""
    )
    .add_local_file("app.py", remote_path="/root/app.py")
)

app = modal.App(name=APP_NAME, image=image)


RUNROOE_SECRET = modal.Secret.from_name("runrooe-secrets")


@app.function(
    cpu=2.0,
    memory=2048,
    scaledown_window=120,
    timeout=60,
    secrets=[RUNROOE_SECRET],
)
@modal.asgi_app()
def fastapi_app():
    import sys

    if "/root" not in sys.path:
        sys.path.insert(0, "/root")
    from app import app as web_app

    return web_app


@app.function(cpu=2.0, memory=2048, timeout=600)
def index_drive_batch(
    items: List[Dict[str, Any]],
    album_name: str,
    pinecone_host: str,
    pinecone_api_key: str,
    min_det_score: float = 0.55,
    min_face_px: int = 24,
    enable_bib_ocr: bool = False,
) -> Dict[str, Any]:
    import io
    import re
    import time

    import cv2
    import numpy as np
    import requests
    from insightface.app import FaceAnalysis
    from PIL import Image, ImageOps

    analyzer = FaceAnalysis(
        name="buffalo_l",
        root="/root/.insightface",
        allowed_modules=["detection", "recognition"],
        providers=["CPUExecutionProvider"],
    )
    analyzer.prepare(ctx_id=-1, det_size=(960, 960))

    ocr_engine = None
    bib_token_re = re.compile(r"^(?:[A-Z]{0,2}\d{2,6}|\d{2,6}[A-Z]?)$")
    if enable_bib_ocr:
        from rapidocr_onnxruntime import RapidOCR

        ocr_engine = RapidOCR()

    def extract_bibs(bgr: np.ndarray) -> List[str]:
        if ocr_engine is None:
            return []
        try:
            h, w = bgr.shape[:2]
            max_side = max(h, w)
            if max_side > 1280:
                scale = 1280.0 / max_side
                ocr_img = cv2.resize(
                    bgr, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA
                )
            else:
                ocr_img = bgr

            ocr_result, _ = ocr_engine(ocr_img)
            if not ocr_result:
                return []

            found: List[str] = []
            seen = set()
            for entry in ocr_result:
                if not entry or len(entry) < 3:
                    continue
                raw_text = str(entry[1] or "").upper()
                conf = float(entry[2] or 0.0)
                if conf < 0.60:
                    continue
                for part in re.split(r"[^A-Z0-9]+", raw_text):
                    if not part or not bib_token_re.match(part):
                        continue
                    # Bỏ qua chuỗi toàn số chỉ có 2 chữ số có khả năng là năm/giờ nhiễu nếu quá ngắn?
                    # Vẫn cho phép BIB 3-6 chữ số hoặc chữ+số (>= 3 ký tự) để ít nhiễu nhất
                    if len(part) < 3:
                        continue
                    if part not in seen:
                        seen.add(part)
                        found.append(part)
                        if len(found) >= 15:
                            return found
            return found
        except Exception as exc:
            print(f"[WARN] BIB OCR error: {exc}")
            return []

    session = requests.Session()
    session.headers.update({"User-Agent": "RunROOE-Indexer/1.0"})

    host = pinecone_host.rstrip("/")
    if not host.startswith("https://"):
        host = f"https://{host}"

    pc_headers = {
        "Api-Key": pinecone_api_key,
        "Content-Type": "application/json",
        "X-Pinecone-Api-Version": "2024-07",
    }

    stats: Dict[str, Any] = {
        "processed": 0,
        "indexed_photos": 0,
        "indexed_faces": 0,
        "no_face": 0,
        "errors": 0,
        "indexed_files": [],
    }
    pending_vectors: List[Dict[str, Any]] = []

    def flush() -> None:
        if not pending_vectors:
            return
        for attempt in range(3):
            resp = session.post(
                f"{host}/vectors/upsert",
                headers=pc_headers,
                json={"namespace": album_name, "vectors": pending_vectors},
                timeout=30,
            )
            if resp.ok:
                pending_vectors.clear()
                return
            time.sleep(1.5 * (attempt + 1))
        raise RuntimeError(f"Pinecone upsert failed: {resp.status_code} {resp.text[:200]}")

    for item in items:
        file_id = item["id"]
        taken_at = (item.get("modifiedTime") or item.get("createdTime") or "").replace("Z", "")[:19]
        stats["processed"] += 1

        try:
            img_bytes = None
            for url in (
                f"https://lh3.googleusercontent.com/d/{file_id}=w1600",
                f"https://drive.google.com/thumbnail?id={file_id}&sz=w1600",
                f"https://drive.google.com/uc?export=download&id={file_id}",
            ):
                r = session.get(url, timeout=25)
                if r.ok and r.headers.get("content-type", "").startswith("image/"):
                    img_bytes = r.content
                    break

            if not img_bytes:
                stats["errors"] += 1
                continue

            pil_img = ImageOps.exif_transpose(Image.open(io.BytesIO(img_bytes)))
            if pil_img.mode != "RGB":
                pil_img = pil_img.convert("RGB")

            bgr_img = cv2.cvtColor(np.asarray(pil_img, dtype=np.uint8), cv2.COLOR_RGB2BGR)
            faces = analyzer.get(bgr_img)
            detected_bibs = extract_bibs(bgr_img) if enable_bib_ocr else []
            thumbnail_url = f"https://lh3.googleusercontent.com/d/{file_id}=w600"

            valid_faces = []
            for face in faces:
                det_score = float(getattr(face, "det_score", 0.0))
                x1, y1, x2, y2 = [float(v) for v in face.bbox]
                if det_score < min_det_score:
                    continue
                if min(x2 - x1, y2 - y1) < min_face_px:
                    continue
                valid_faces.append(face)

            if not valid_faces:
                stats["no_face"] += 1
                file_entry: Dict[str, Any] = {
                    "drive_file_id": file_id,
                    "faces_count": 0,
                    "status": "no_face",
                }
                if detected_bibs:
                    file_entry["bibs"] = detected_bibs
                    file_entry["thumbnail_url"] = thumbnail_url
                    file_entry["taken_at"] = taken_at
                stats["indexed_files"].append(file_entry)
                continue

            for face_idx, face in enumerate(valid_faces):
                normed = getattr(face, "normed_embedding", None)
                if normed is None:
                    vec = np.asarray(face.embedding, dtype=np.float32)
                    norm = float(np.linalg.norm(vec))
                    normed = vec / norm if norm > 0 else vec

                pending_vectors.append(
                    {
                        "id": f"{file_id}:{face_idx}",
                        "values": [round(float(x), 6) for x in normed.tolist()],
                        "metadata": {
                            "drive_file_id": file_id,
                            "thumbnail_url": thumbnail_url,
                            "album_name": album_name,
                            "taken_at": taken_at,
                            "face_index": face_idx,
                            "det_score": round(float(face.det_score), 4),
                        },
                    }
                )

            stats["indexed_photos"] += 1
            stats["indexed_faces"] += len(valid_faces)
            file_entry_ok: Dict[str, Any] = {
                "drive_file_id": file_id,
                "faces_count": len(valid_faces),
                "status": "ok",
            }
            if detected_bibs:
                file_entry_ok["bibs"] = detected_bibs
                file_entry_ok["thumbnail_url"] = thumbnail_url
                file_entry_ok["taken_at"] = taken_at
            stats["indexed_files"].append(file_entry_ok)

            if len(pending_vectors) >= 100:
                flush()
        except Exception as exc:
            print(f"[WARN] {file_id}: {exc}")
            stats["errors"] += 1

    flush()
    return stats


@app.function(cpu=1.0, memory=1024, timeout=1800)
def run_drive_index_job(payload: Dict[str, Any], webhook_secret: str) -> Dict[str, Any]:
    import requests

    album_id = int(payload["album_id"])
    source_id = payload.get("source_id")
    album_name = str(payload["album_name"]).strip()
    source_label = str(payload.get("source_label") or "").strip()
    auto_resolve_name = bool(payload.get("auto_resolve_name", False))
    auto_resolve_source_label = bool(payload.get("auto_resolve_source_label", False))
    enable_bib_ocr = bool(payload.get("enable_bib_ocr", False))
    drive_folder_id = str(payload["drive_folder_id"]).strip()
    skip_ids = set(payload.get("skip_file_ids") or [])
    pinecone_host = str(payload["pinecone_host"]).strip()
    pinecone_api_key = str(payload["pinecone_api_key"]).strip()
    google_drive_api_key = str(payload.get("google_drive_api_key") or "").strip()
    callback_url = str(payload["callback_url"]).strip()

    session = requests.Session()
    cb_headers = {
        "Content-Type": "application/json",
        "X-Webhook-Secret": webhook_secret,
    }

    def post_progress(data: Dict[str, Any]) -> None:
        body: Dict[str, Any] = {"album_id": album_id, **data}
        if source_id is not None:
            body["source_id"] = int(source_id)
        try:
            session.post(callback_url, headers=cb_headers, json=body, timeout=20)
        except Exception as exc:
            print(f"[WARN] progress callback failed: {exc}")

    try:
        if not google_drive_api_key:
            raise RuntimeError(
                "Chưa cấu hình GOOGLE_DRIVE_API_KEY trên Cloudflare Pages. "
                "Hãy tạo miễn phí 1 API Key (bật Google Drive API) tại Google Cloud Console "
                "và nạp secret GOOGLE_DRIVE_API_KEY."
            )

        # Lấy tên thư mục thật trên Google Drive để điền tên Album hoặc tên Nguồn Drive
        if auto_resolve_name or auto_resolve_source_label:
            meta_r = session.get(
                f"https://www.googleapis.com/drive/v3/files/{drive_folder_id}",
                params={"fields": "name", "supportsAllDrives": "true", "key": google_drive_api_key},
                timeout=20,
            )
            if meta_r.ok:
                resolved = (meta_r.json().get("name") or "").strip()
                if resolved:
                    if auto_resolve_name:
                        album_name = resolved
                    if auto_resolve_source_label and not source_label:
                        source_label = resolved

        # Quét đệ quy toàn bộ file ảnh trong thư mục Google Drive công khai
        image_exts = {".jpg", ".jpeg", ".png", ".webp"}
        all_images: List[Dict[str, Any]] = []
        queue = [drive_folder_id]

        while queue:
            current_folder = queue.pop(0)
            page_token = None
            while True:
                params: Dict[str, Any] = {
                    "q": f"'{current_folder}' in parents and trashed = false",
                    "fields": "nextPageToken, files(id, name, mimeType, modifiedTime, createdTime)",
                    "pageSize": 1000,
                    "includeItemsFromAllDrives": "true",
                    "supportsAllDrives": "true",
                    "key": google_drive_api_key,
                }
                if page_token:
                    params["pageToken"] = page_token

                r = session.get(
                    "https://www.googleapis.com/drive/v3/files",
                    params=params,
                    timeout=30,
                )
                if not r.ok:
                    raise RuntimeError(
                        f"Google Drive API trả về lỗi {r.status_code}: {r.text[:250]}"
                    )
                data = r.json()
                for f in data.get("files", []):
                    mime = f.get("mimeType", "")
                    name = f.get("name", "")
                    if mime == "application/vnd.google-apps.folder":
                        queue.append(f["id"])
                    elif mime.startswith("image/") or any(
                        name.lower().endswith(ext) for ext in image_exts
                    ):
                        all_images.append(f)

                page_token = data.get("nextPageToken")
                if not page_token:
                    break

        pending_images = [img for img in all_images if img["id"] not in skip_ids]
        already_done = len(all_images) - len(pending_images)

        init_payload: Dict[str, Any] = {
            "status": "indexing",
            "total_photos": len(all_images),
            "processed_photos_set": already_done,
        }
        if auto_resolve_name and album_name:
            init_payload["album_name"] = album_name
        if source_label:
            init_payload["source_label"] = source_label

        post_progress(init_payload)

        if not pending_images:
            post_progress({"status": "done", "error_message": None})
            return {"total": len(all_images), "new": 0}

        batch_size = 55
        chunks = [
            pending_images[i : i + batch_size]
            for i in range(0, len(pending_images), batch_size)
        ]

        for batch_res in index_drive_batch.map(
            chunks,
            kwargs={
                "album_name": album_name,
                "pinecone_host": pinecone_host,
                "pinecone_api_key": pinecone_api_key,
                "enable_bib_ocr": enable_bib_ocr,
            },
        ):
            post_progress(
                {
                    "status": "indexing",
                    "processed_delta": batch_res["processed"],
                    "indexed_photos_delta": batch_res["indexed_photos"],
                    "indexed_faces_delta": batch_res["indexed_faces"],
                    "no_face_delta": batch_res["no_face"],
                    "error_delta": batch_res["errors"],
                    "indexed_files": batch_res["indexed_files"],
                }
            )

        post_progress({"status": "done", "error_message": None})
        return {"total": len(all_images), "new": len(pending_images)}

    except Exception as exc:
        post_progress({"status": "error", "error_message": str(exc)[:400]})
        raise


@app.function(cpu=0.5, memory=512, timeout=30, secrets=[RUNROOE_SECRET])
@modal.asgi_app()
def trigger_index():
    import hmac
    import os
    import re
    from urllib.parse import urlparse

    from fastapi import FastAPI, HTTPException, Request

    hook_app = FastAPI(title="RunROOE Indexer Trigger")
    drive_id_re = re.compile(r"^[a-zA-Z0-9_-]{10,80}$")

    def is_allowed_callback_url(raw_url: str) -> bool:
        try:
            parsed = urlparse(raw_url.strip())
            host = (parsed.hostname or "").lower()
            if parsed.scheme != "https":
                return False
            allowed_host = (
                host == "photo.1a.com.vn"
                or host == "runner-face-search.pages.dev"
                or host.endswith(".runner-face-search.pages.dev")
            )
            return allowed_host and parsed.path == "/api/admin/webhook/progress"
        except Exception:
            return False

    def is_allowed_pinecone_host(raw_host: str) -> bool:
        cleaned = raw_host.strip()
        if not cleaned.startswith("https://"):
            cleaned = f"https://{cleaned}"
        try:
            parsed = urlparse(cleaned)
            host = (parsed.hostname or "").lower()
            return parsed.scheme == "https" and host.endswith(".pinecone.io")
        except Exception:
            return False

    @hook_app.post("/")
    @hook_app.post("/trigger")
    async def handle_trigger(request: Request):
        expected_secret = os.environ.get("INDEX_WEBHOOK_SECRET", "").strip()
        if not expected_secret:
            raise HTTPException(
                status_code=503,
                detail="Server INDEX_WEBHOOK_SECRET is not configured",
            )

        webhook_secret = request.headers.get("X-Webhook-Secret", "").strip()
        if not webhook_secret or not hmac.compare_digest(webhook_secret, expected_secret):
            raise HTTPException(status_code=401, detail="Invalid X-Webhook-Secret header")

        try:
            payload = await request.json()
        except Exception as exc:
            raise HTTPException(status_code=400, detail="Invalid JSON payload") from exc

        if not isinstance(payload, dict):
            raise HTTPException(status_code=400, detail="Payload must be a JSON object")

        for required_key in (
            "album_id",
            "drive_folder_id",
            "pinecone_host",
            "pinecone_api_key",
            "callback_url",
        ):
            if not payload.get(required_key):
                raise HTTPException(status_code=400, detail=f"Missing {required_key}")

        if not drive_id_re.match(str(payload["drive_folder_id"]).strip()):
            raise HTTPException(status_code=400, detail="Invalid drive_folder_id")

        if not is_allowed_callback_url(str(payload["callback_url"])):
            raise HTTPException(status_code=400, detail="callback_url is not in allowlist")

        if not is_allowed_pinecone_host(str(payload["pinecone_host"])):
            raise HTTPException(status_code=400, detail="pinecone_host is not in allowlist")

        call = run_drive_index_job.spawn(payload, expected_secret)
        return {"ok": True, "call_id": call.object_id, "status": "queued"}

    return hook_app
