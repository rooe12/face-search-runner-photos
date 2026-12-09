#!/usr/bin/env python3
"""
Google Colab GPU T4 Indexer cho dự án Tìm Ảnh Chạy Bộ Theo Khuôn Mặt (RunSnap).

Chức năng:
  1. Mount Google Drive (khi chạy trên Colab) & lấy drive_file_id qua Google Drive API v3.
  2. Dùng InsightFace (buffalo_l) phát hiện toàn bộ khuôn mặt & trích xuất vector 512 chiều.
  3. Đọc thời gian chụp EXIF (taken_at).
  4. Tạo thumbnail WebP (cạnh dài tối đa 600px, chất lượng 80%) và upload lên Cloudflare R2.
  5. Upsert vector + payload lên Qdrant Cloud (tự tạo collection & payload index).
  6. Ghi log checkpoint JSONL giúp chạy tiếp (resume) ngay khi Colab bị ngắt kết nối.

Chạy trên Google Colab:
  - Hoặc mở trực tiếp notebook `scripts/colab_indexer.ipynb`
  - Hoặc chạy CLI: python scripts/colab_indexer.py --help
"""

from __future__ import annotations

import argparse
import io
import json
import logging
import os
import re
import sys
import time
import unicodedata
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

import boto3
import cv2
import numpy as np
import onnxruntime as ort
from botocore.config import Config as BotoConfig
from dotenv import load_dotenv
from googleapiclient.discovery import build
from googleapiclient.http import MediaIoBaseDownload
from insightface.app import FaceAnalysis
from PIL import ExifTags, Image, ImageOps
from qdrant_client import QdrantClient
from qdrant_client.http import models as qmodels
from tqdm import tqdm

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("runner-indexer")

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
EXIF_TAG_MAP = {v: k for k, v in ExifTags.TAGS.items()}
EXIF_DATETIME_TAGS = [
    EXIF_TAG_MAP.get("DateTimeOriginal"),
    EXIF_TAG_MAP.get("DateTimeDigitized"),
    EXIF_TAG_MAP.get("DateTime"),
]


@dataclass
class IndexerConfig:
    # Google Drive
    drive_folder_path: str = ""
    drive_folder_id: str = ""
    album_name: str = "Giai Chay 2026"
    drive_mount_root: str = "/content/drive"

    # Cloudflare R2
    r2_account_id: str = ""
    r2_access_key_id: str = ""
    r2_secret_access_key: str = ""
    r2_bucket_name: str = ""
    r2_public_url: str = ""

    # Qdrant Cloud
    qdrant_url: str = ""
    qdrant_api_key: str = ""
    qdrant_collection: str = "runner_faces"

    # Model & xử lý ảnh
    model_name: str = "buffalo_l"
    det_size: int = 640
    min_det_score: float = 0.55
    min_face_px: int = 24
    thumb_max_edge: int = 600
    thumb_quality: int = 80
    qdrant_batch_size: int = 64

    # Checkpoint log (lưu ngay trên Drive để giữ lại sau khi ngắt Colab)
    checkpoint_log_path: str = ""
    retry_errors: bool = False
    skip_no_face_thumbnail: bool = True


@dataclass
class DriveImageFile:
    file_id: str
    name: str
    relative_path: str
    created_time: Optional[str] = None


def is_colab() -> bool:
    return "google.colab" in sys.modules


def slugify(text: str) -> str:
    normalized = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "-", normalized).strip("-").lower()
    return cleaned or "album"


def mount_google_drive_if_needed(mount_root: str) -> bool:
    if not is_colab():
        return Path(mount_root).exists()
    from google.colab import drive  # type: ignore

    if not Path(mount_root, "MyDrive").exists():
        logger.info("Đang mount Google Drive vào %s ...", mount_root)
        drive.mount(mount_root)
    return True


def build_drive_service():
    """Khởi tạo Google Drive API v3 client (tự nhận Colab Auth hoặc Service Account)."""
    if is_colab():
        from google.colab import auth  # type: ignore
        import google.auth

        auth.authenticate_user()
        creds, _ = google.auth.default(
            scopes=["https://www.googleapis.com/auth/drive.readonly"]
        )
        return build("drive", "v3", credentials=creds, cache_discovery=False)

    import google.auth

    creds, _ = google.auth.default(
        scopes=["https://www.googleapis.com/auth/drive.readonly"]
    )
    return build("drive", "v3", credentials=creds, cache_discovery=False)


def resolve_folder_id_by_path(drive_service, folder_path: str) -> Tuple[str, str]:
    """
    Chuyển đường dẫn dạng '/content/drive/MyDrive/AnhChayBo/GiaiA'
    hoặc 'MyDrive/AnhChayBo/GiaiA' sang Google Drive folder_id.
    Trả về (folder_id, normalized_relative_from_mydrive).
    """
    cleaned = folder_path.strip().replace("\\", "/")
    for prefix in ("/content/drive/MyDrive/", "/content/drive/My Drive/", "MyDrive/", "My Drive/"):
        if cleaned.startswith(prefix):
            cleaned = cleaned[len(prefix) :]
            break
    cleaned = cleaned.strip("/")

    if not cleaned:
        return "root", ""

    parts = [p for p in cleaned.split("/") if p]
    parent_id = "root"

    for part in parts:
        escaped = part.replace("'", "\\'")
        query = (
            f"name = '{escaped}' and '{parent_id}' in parents "
            "and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
        )
        res = (
            drive_service.files()
            .list(
                q=query,
                spaces="drive",
                fields="files(id, name)",
                includeItemsFromAllDrives=True,
                supportsAllDrives=True,
                pageSize=10,
            )
            .execute()
        )
        folders = res.get("files", [])
        if not folders:
            raise FileNotFoundError(
                f"Không tìm thấy thư mục '{part}' trong đường dẫn '{folder_path}' trên Google Drive."
            )
        parent_id = folders[0]["id"]

    return parent_id, cleaned


def list_drive_images_recursive(
    drive_service, root_folder_id: str, base_rel_path: str = ""
) -> List[DriveImageFile]:
    """Quét đệ quy toàn bộ ảnh trong thư mục Google Drive và các thư mục con."""
    collected: List[DriveImageFile] = []
    queue: List[Tuple[str, str]] = [(root_folder_id, base_rel_path)]

    while queue:
        current_folder_id, rel_prefix = queue.pop(0)
        page_token: Optional[str] = None

        while True:
            query = f"'{current_folder_id}' in parents and trashed = false"
            res = (
                drive_service.files()
                .list(
                    q=query,
                    spaces="drive",
                    fields="nextPageToken, files(id, name, mimeType, createdTime)",
                    includeItemsFromAllDrives=True,
                    supportsAllDrives=True,
                    pageSize=1000,
                    pageToken=page_token,
                )
                .execute()
            )

            for item in res.get("files", []):
                name = item["name"]
                mime = item.get("mimeType", "")
                rel_path = f"{rel_prefix}/{name}" if rel_prefix else name

                if mime == "application/vnd.google-apps.folder":
                    queue.append((item["id"], rel_path))
                else:
                    ext = Path(name).suffix.lower()
                    if ext in IMAGE_EXTENSIONS or mime.startswith("image/"):
                        collected.append(
                            DriveImageFile(
                                file_id=item["id"],
                                name=name,
                                relative_path=rel_path,
                                created_time=item.get("createdTime"),
                            )
                        )

            page_token = res.get("nextPageToken")
            if not page_token:
                break

    collected.sort(key=lambda x: x.relative_path)
    return collected


def read_image_bytes(
    drive_service,
    item: DriveImageFile,
    mounted_mydrive_dir: Optional[Path],
) -> bytes:
    """Ưu tiên đọc từ Google Drive đã mount (rất nhanh), fallback tải qua Drive API."""
    if mounted_mydrive_dir is not None:
        local_candidate = mounted_mydrive_dir / item.relative_path
        if local_candidate.is_file():
            return local_candidate.read_bytes()

    request = drive_service.files().get_media(fileId=item.file_id, supportsAllDrives=True)
    buffer = io.BytesIO()
    downloader = MediaIoBaseDownload(buffer, request)
    done = False
    while not done:
        _, done = downloader.next_chunk()
    return buffer.getvalue()


def extract_taken_at(pil_img: Image.Image, fallback_iso: Optional[str] = None) -> Optional[str]:
    """Đọc thời gian chụp EXIF chuẩn hóa sang ISO-8601 (YYYY-MM-DDTHH:MM:SS)."""
    try:
        exif = pil_img.getexif()
        if exif:
            # Một số máy ảnh lưu DateTimeOriginal trong ExifOffset IFD (0x8769)
            exif_ifd = exif.get_ifd(0x8769) if hasattr(exif, "get_ifd") else {}
            for tag_id in EXIF_DATETIME_TAGS:
                if tag_id is None:
                    continue
                raw_val = exif_ifd.get(tag_id) or exif.get(tag_id)
                if raw_val and isinstance(raw_val, str):
                    cleaned = raw_val.strip().rstrip("\x00")
                    for fmt in ("%Y:%m:%d %H:%M:%S", "%Y-%m-%d %H:%M:%S"):
                        try:
                            dt = datetime.strptime(cleaned, fmt)
                            return dt.isoformat(timespec="seconds")
                        except ValueError:
                            continue
    except Exception:
        pass

    if fallback_iso:
        return fallback_iso.replace("Z", "")[:19]
    return None


def make_webp_thumbnail(pil_img: Image.Image, max_edge: int = 600, quality: int = 80) -> bytes:
    """Resize ảnh cạnh dài tối đa max_edge px và nén sang WebP siêu nhẹ."""
    thumb = pil_img.copy()
    thumb.thumbnail((max_edge, max_edge), Image.Resampling.LANCZOS)
    if thumb.mode != "RGB":
        thumb = thumb.convert("RGB")
    out = io.BytesIO()
    thumb.save(out, format="WEBP", quality=quality, method=4)
    return out.getvalue()


def build_r2_client(cfg: IndexerConfig):
    endpoint_url = f"https://{cfg.r2_account_id}.r2.cloudflarestorage.com"
    return boto3.client(
        "s3",
        endpoint_url=endpoint_url,
        aws_access_key_id=cfg.r2_access_key_id,
        aws_secret_access_key=cfg.r2_secret_access_key,
        region_name="auto",
        config=BotoConfig(retries={"max_attempts": 3, "mode": "standard"}),
    )


def ensure_qdrant_collection(client: QdrantClient, collection_name: str) -> None:
    """Tạo Qdrant collection 512 chiều Cosine và payload index cho album_name nếu chưa có."""
    existing = [c.name for c in client.get_collections().collections]
    if collection_name not in existing:
        logger.info("Đang tạo Qdrant collection '%s' (512-dim, Cosine)...", collection_name)
        client.create_collection(
            collection_name=collection_name,
            vectors_config=qmodels.VectorParams(size=512, distance=qmodels.Distance.COSINE),
        )

    # Tạo payload index để lọc album và facet trên Qdrant Cloud cực nhanh
    for field_name in ("album_name", "drive_file_id"):
        try:
            client.create_payload_index(
                collection_name=collection_name,
                field_name=field_name,
                field_schema=qmodels.PayloadSchemaType.KEYWORD,
            )
        except Exception as exc:
            logger.debug("Payload index '%s' info: %s", field_name, exc)


def load_checkpoint(log_path: Path, retry_errors: bool = False) -> Set[str]:
    """Đọc danh sách drive_file_id đã xử lý để resume không quét lại."""
    done_ids: Set[str] = set()
    if not log_path.exists():
        return done_ids

    with log_path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                rec = json.loads(line)
                file_id = rec.get("drive_file_id")
                status = rec.get("status")
                if not file_id:
                    continue
                if status in ("ok", "no_face") or (not retry_errors and status == "error"):
                    done_ids.add(file_id)
            except json.JSONDecodeError:
                continue
    return done_ids


def append_checkpoint(log_path: Path, record: Dict) -> None:
    log_path.parent.mkdir(parents=True, exist_ok=True)
    with log_path.open("a", encoding="utf-8") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")


def init_insightface(cfg: IndexerConfig) -> FaceAnalysis:
    available = ort.get_available_providers()
    use_gpu = "CUDAExecutionProvider" in available
    providers = (
        ["CUDAExecutionProvider", "CPUExecutionProvider"]
        if use_gpu
        else ["CPUExecutionProvider"]
    )
    ctx_id = 0 if use_gpu else -1
    logger.info(
        "Khởi tạo InsightFace '%s' | GPU=%s | providers=%s",
        cfg.model_name,
        use_gpu,
        providers,
    )
    app = FaceAnalysis(name=cfg.model_name, providers=providers)
    app.prepare(ctx_id=ctx_id, det_size=(cfg.det_size, cfg.det_size))
    return app


def make_point_id(drive_file_id: str, face_index: int) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"gdrive://{drive_file_id}#face-{face_index}"))


def validate_config(cfg: IndexerConfig) -> None:
    missing = []
    if not cfg.drive_folder_path and not cfg.drive_folder_id:
        missing.append("DRIVE_FOLDER_PATH hoặc DRIVE_FOLDER_ID")
    if not cfg.r2_account_id:
        missing.append("R2_ACCOUNT_ID")
    if not cfg.r2_access_key_id:
        missing.append("R2_ACCESS_KEY_ID")
    if not cfg.r2_secret_access_key:
        missing.append("R2_SECRET_ACCESS_KEY")
    if not cfg.r2_bucket_name:
        missing.append("R2_BUCKET_NAME")
    if not cfg.r2_public_url:
        missing.append("R2_PUBLIC_URL")
    if not cfg.qdrant_url:
        missing.append("QDRANT_URL")
    if not cfg.qdrant_api_key:
        missing.append("QDRANT_API_KEY")
    if missing:
        raise ValueError("Thiếu biến cấu hình bắt buộc: " + ", ".join(missing))


def run_indexing(cfg: IndexerConfig) -> Dict[str, int]:
    validate_config(cfg)
    start_ts = time.time()

    mounted = mount_google_drive_if_needed(cfg.drive_mount_root)
    mydrive_dir = Path(cfg.drive_mount_root, "MyDrive") if mounted else None
    if mydrive_dir and not mydrive_dir.exists():
        mydrive_dir = None

    drive_service = build_drive_service()

    base_rel_from_mydrive = ""
    if cfg.drive_folder_id:
        folder_id = cfg.drive_folder_id.strip()
        if cfg.drive_folder_path:
            # Nếu user truyền cả path để đọc nhanh qua mount
            _, base_rel_from_mydrive = resolve_folder_id_by_path(
                drive_service, cfg.drive_folder_path
            )
    else:
        folder_id, base_rel_from_mydrive = resolve_folder_id_by_path(
            drive_service, cfg.drive_folder_path
        )

    logger.info("Đang quét danh sách ảnh trong Google Drive folder_id=%s ...", folder_id)
    all_files = list_drive_images_recursive(
        drive_service, folder_id, base_rel_path=base_rel_from_mydrive
    )
    logger.info("Tìm thấy tổng cộng %d file ảnh.", len(all_files))

    album_slug = slugify(cfg.album_name)
    if cfg.checkpoint_log_path:
        log_path = Path(cfg.checkpoint_log_path)
    elif mydrive_dir is not None:
        log_path = mydrive_dir / "runner_indexer_logs" / f"{album_slug}_processed.jsonl"
    else:
        log_path = Path(f"./{album_slug}_processed.jsonl")

    processed_ids = load_checkpoint(log_path, retry_errors=cfg.retry_errors)
    pending_files = [f for f in all_files if f.file_id not in processed_ids]
    logger.info(
        "Checkpoint log: %s | Đã xử lý: %d | Cần xử lý tiếp: %d",
        log_path,
        len(processed_ids),
        len(pending_files),
    )

    if not pending_files:
        logger.info("Toàn bộ ảnh trong thư mục đã được index xong!")
        return {
            "total_files": len(all_files),
            "skipped": len(processed_ids),
            "indexed_photos": 0,
            "indexed_faces": 0,
            "no_face": 0,
            "errors": 0,
        }

    face_app = init_insightface(cfg)
    r2_client = build_r2_client(cfg)
    r2_public_base = cfg.r2_public_url.rstrip("/")

    qdrant_client = QdrantClient(url=cfg.qdrant_url, api_key=cfg.qdrant_api_key, timeout=30.0)
    ensure_qdrant_collection(qdrant_client, cfg.qdrant_collection)

    stats = {
        "total_files": len(all_files),
        "skipped": len(processed_ids),
        "indexed_photos": 0,
        "indexed_faces": 0,
        "no_face": 0,
        "errors": 0,
    }

    pending_points: List[qmodels.PointStruct] = []
    pending_log_records: List[Dict] = []

    def flush_batch() -> None:
        if pending_points:
            qdrant_client.upsert(
                collection_name=cfg.qdrant_collection,
                points=pending_points,
                wait=True,
            )
            pending_points.clear()
        for rec in pending_log_records:
            append_checkpoint(log_path, rec)
        pending_log_records.clear()

    progress = tqdm(pending_files, desc=f"Indexing [{cfg.album_name}]", unit="ảnh")

    for item in progress:
        try:
            raw_bytes = read_image_bytes(drive_service, item, mydrive_dir)
            pil_raw = Image.open(io.BytesIO(raw_bytes))
            taken_at = extract_taken_at(pil_raw, fallback_iso=item.created_time)

            # Tự động xoay ảnh đúng chiều EXIF trước khi detect mặt và tạo thumbnail
            pil_upright = ImageOps.exif_transpose(pil_raw)
            if pil_upright.mode != "RGB":
                pil_upright = pil_upright.convert("RGB")

            bgr_img = cv2.cvtColor(np.asarray(pil_upright, dtype=np.uint8), cv2.COLOR_RGB2BGR)
            faces = face_app.get(bgr_img)

            # Lọc các khuôn mặt đạt ngưỡng chất lượng & kích thước tối thiểu
            valid_faces = []
            for face in faces:
                det_score = float(getattr(face, "det_score", 0.0))
                x1, y1, x2, y2 = [float(v) for v in face.bbox]
                if det_score < cfg.min_det_score:
                    continue
                if min(x2 - x1, y2 - y1) < cfg.min_face_px:
                    continue
                valid_faces.append(face)

            if not valid_faces:
                stats["no_face"] += 1
                if not cfg.skip_no_face_thumbnail:
                    thumb_bytes = make_webp_thumbnail(
                        pil_upright, cfg.thumb_max_edge, cfg.thumb_quality
                    )
                    object_key = f"{album_slug}/{item.file_id}.webp"
                    r2_client.put_object(
                        Bucket=cfg.r2_bucket_name,
                        Key=object_key,
                        Body=thumb_bytes,
                        ContentType="image/webp",
                        CacheControl="public, max-age=31536000, immutable",
                    )

                append_checkpoint(
                    log_path,
                    {
                        "drive_file_id": item.file_id,
                        "name": item.name,
                        "status": "no_face",
                        "faces": 0,
                        "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                    },
                )
                continue

            # Tạo thumbnail WebP siêu nhẹ và upload lên Cloudflare R2
            thumb_bytes = make_webp_thumbnail(pil_upright, cfg.thumb_max_edge, cfg.thumb_quality)
            object_key = f"{album_slug}/{item.file_id}.webp"
            r2_client.put_object(
                Bucket=cfg.r2_bucket_name,
                Key=object_key,
                Body=thumb_bytes,
                ContentType="image/webp",
                CacheControl="public, max-age=31536000, immutable",
            )
            thumbnail_url = f"{r2_public_base}/{object_key}"

            for face_idx, face in enumerate(valid_faces):
                normed = getattr(face, "normed_embedding", None)
                if normed is None:
                    vec = np.asarray(face.embedding, dtype=np.float32)
                    norm = float(np.linalg.norm(vec))
                    normed = vec / norm if norm > 0 else vec

                pending_points.append(
                    qmodels.PointStruct(
                        id=make_point_id(item.file_id, face_idx),
                        vector=[float(x) for x in normed.tolist()],
                        payload={
                            "drive_file_id": item.file_id,
                            "thumbnail_url": thumbnail_url,
                            "album_name": cfg.album_name,
                            "taken_at": taken_at,
                            "face_index": face_idx,
                            "det_score": round(float(face.det_score), 4),
                        },
                    )
                )

            stats["indexed_photos"] += 1
            stats["indexed_faces"] += len(valid_faces)
            pending_log_records.append(
                {
                    "drive_file_id": item.file_id,
                    "name": item.name,
                    "status": "ok",
                    "faces": len(valid_faces),
                    "thumbnail_url": thumbnail_url,
                    "taken_at": taken_at,
                    "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                }
            )

            if len(pending_points) >= cfg.qdrant_batch_size:
                flush_batch()

            progress.set_postfix(
                photos=stats["indexed_photos"],
                faces=stats["indexed_faces"],
                err=stats["errors"],
            )

        except Exception as exc:
            stats["errors"] += 1
            logger.warning("Lỗi xử lý ảnh %s (%s): %s", item.name, item.file_id, exc)
            append_checkpoint(
                log_path,
                {
                    "drive_file_id": item.file_id,
                    "name": item.name,
                    "status": "error",
                    "error": str(exc)[:300],
                    "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                },
            )

    # Flush phần còn lại ở cuối batch
    flush_batch()

    elapsed = time.time() - start_ts
    logger.info(
        "Hoàn tất sau %.1f giây | Ảnh đã index: %d | Tổng khuôn mặt: %d | Không có mặt: %d | Lỗi: %d",
        elapsed,
        stats["indexed_photos"],
        stats["indexed_faces"],
        stats["no_face"],
        stats["errors"],
    )
    return stats


def parse_args() -> IndexerConfig:
    load_dotenv()
    parser = argparse.ArgumentParser(
        description="Quét ảnh chạy bộ trên Google Drive, trích xuất InsightFace và nạp lên R2 + Qdrant."
    )
    parser.add_argument(
        "--drive-folder-path",
        default=os.getenv("DRIVE_FOLDER_PATH", ""),
        help="Đường dẫn thư mục trên Google Drive (VD: MyDrive/AnhChayBo/Giai2026)",
    )
    parser.add_argument(
        "--drive-folder-id",
        default=os.getenv("DRIVE_FOLDER_ID", ""),
        help="Hoặc nhập thẳng Google Drive Folder ID từ URL",
    )
    parser.add_argument(
        "--album-name",
        default=os.getenv("ALBUM_NAME", "Giai Chay 2026"),
        help="Tên giải chạy / album hiển thị trên web",
    )
    parser.add_argument("--r2-account-id", default=os.getenv("R2_ACCOUNT_ID", ""))
    parser.add_argument("--r2-access-key-id", default=os.getenv("R2_ACCESS_KEY_ID", ""))
    parser.add_argument("--r2-secret-access-key", default=os.getenv("R2_SECRET_ACCESS_KEY", ""))
    parser.add_argument("--r2-bucket-name", default=os.getenv("R2_BUCKET_NAME", ""))
    parser.add_argument("--r2-public-url", default=os.getenv("R2_PUBLIC_URL", ""))
    parser.add_argument("--qdrant-url", default=os.getenv("QDRANT_URL", ""))
    parser.add_argument("--qdrant-api-key", default=os.getenv("QDRANT_API_KEY", ""))
    parser.add_argument(
        "--qdrant-collection", default=os.getenv("QDRANT_COLLECTION", "runner_faces")
    )
    parser.add_argument(
        "--checkpoint-log",
        default=os.getenv("CHECKPOINT_LOG_PATH", ""),
        help="Đường dẫn file JSONL lưu tiến trình resume",
    )
    parser.add_argument(
        "--retry-errors",
        action="store_true",
        help="Chạy lại cả các ảnh từng bị lỗi ở lần trước",
    )
    args = parser.parse_args()

    return IndexerConfig(
        drive_folder_path=args.drive_folder_path,
        drive_folder_id=args.drive_folder_id,
        album_name=args.album_name,
        r2_account_id=args.r2_account_id,
        r2_access_key_id=args.r2_access_key_id,
        r2_secret_access_key=args.r2_secret_access_key,
        r2_bucket_name=args.r2_bucket_name,
        r2_public_url=args.r2_public_url,
        qdrant_url=args.qdrant_url,
        qdrant_api_key=args.qdrant_api_key,
        qdrant_collection=args.qdrant_collection,
        checkpoint_log_path=args.checkpoint_log,
        retry_errors=args.retry_errors,
    )


if __name__ == "__main__":
    config = parse_args()
    run_indexing(config)
