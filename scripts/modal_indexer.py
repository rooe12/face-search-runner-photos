"""
Modal.com Turbo Indexer — Quét song song hàng trăm/nghìn ảnh chạy bộ từ Google Drive
bằng InsightFace (buffalo_l) và đẩy thẳng vector 512 chiều lên Pinecone Serverless.

Không cần Google Colab GPU, chạy 8–10 container song song trong gói $30/tháng miễn phí của Modal
(quét ~660 ảnh mất chưa tới 1 phút, tiêu tốn < $0.02 credit miễn phí).

Cách dùng:
  modal run scripts/modal_indexer.py \
    --manifest /tmp/drive_661.json \
    --album-name "SN DAR 06.12.2026-7th" \
    --pinecone-host "https://runner-faces-2lcpp0e.svc.aped-4627-b74a.pinecone.io"
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Dict, List

import modal

APP_NAME = "runner-face-indexer"

image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("build-essential", "g++", "libgl1", "libglib2.0-0")
    .pip_install(
        "insightface==0.7.3",
        "onnxruntime==1.21.1",
        "opencv-python-headless==4.11.0.86",
        "numpy==1.26.4",
        "Pillow==11.2.1",
        "requests==2.32.3",
    )
    .run_commands(
        "python -c \"from insightface.app import FaceAnalysis; "
        "app = FaceAnalysis(name='buffalo_l', root='/root/.insightface', "
        "allowed_modules=['detection', 'recognition'], providers=['CPUExecutionProvider']); "
        "app.prepare(ctx_id=-1, det_size=(960, 960))\""
    )
)

app = modal.App(name=APP_NAME, image=image)


@app.function(cpu=2.0, memory=2048, timeout=600)
def index_batch(
    items: List[Dict],
    album_name: str,
    pinecone_host: str,
    pinecone_api_key: str,
    min_det_score: float = 0.55,
    min_face_px: int = 24,
) -> Dict[str, int]:
    import io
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

    stats = {"processed": 0, "indexed_photos": 0, "indexed_faces": 0, "no_face": 0, "errors": 0}
    pending_vectors: List[Dict] = []

    def flush():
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
            # Tải bản 1600px từ Google Drive CDN (siêu nhanh ~90KB/ảnh, rõ nét gấp 1.6x det_size)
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
                continue

            thumbnail_url = f"https://lh3.googleusercontent.com/d/{file_id}=w600"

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

            if len(pending_vectors) >= 100:
                flush()
        except Exception as exc:
            print(f"[WARN] {file_id}: {exc}")
            stats["errors"] += 1

    flush()
    return stats


@app.local_entrypoint()
def main(
    manifest: str,
    album_name: str,
    pinecone_host: str,
    batch_size: int = 55,
):
    pinecone_api_key = os.environ.get("PINECONE_API_KEY", "").strip()
    if not pinecone_api_key:
        raise SystemExit("Thiếu biến môi trường PINECONE_API_KEY!")

    raw = json.loads(Path(manifest).read_text(encoding="utf-8"))
    images = [x for x in raw if str(x.get("mimeType", "")).startswith("image/")]
    print(f"Tổng số ảnh cần quét cho album '{album_name}': {len(images)}")

    chunks = [images[i : i + batch_size] for i in range(0, len(images), batch_size)]
    print(f"Chia thành {len(chunks)} lô song song trên Modal.com (mỗi lô ~{batch_size} ảnh)...")

    totals = {"processed": 0, "indexed_photos": 0, "indexed_faces": 0, "no_face": 0, "errors": 0}
    for idx, res in enumerate(
        index_batch.map(
            chunks,
            kwargs={
                "album_name": album_name,
                "pinecone_host": pinecone_host,
                "pinecone_api_key": pinecone_api_key,
            },
        ),
        start=1,
    ):
        for k in totals:
            totals[k] += res.get(k, 0)
        print(
            f"  [Lô {idx}/{len(chunks)}] +{res['indexed_photos']} ảnh, +{res['indexed_faces']} mặt "
            f"(no_face={res['no_face']}, err={res['errors']})"
        )

    print("\n=== HOÀN TẤT INDEXING ===")
    print(json.dumps(totals, indent=2, ensure_ascii=False))
