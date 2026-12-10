import { PreparedSelfie } from '../types';

const MAX_UPLOAD_EDGE = 1024;
const JPEG_QUALITY = 0.86;

/**
 * Nén và thu nhỏ ảnh selfie ngay trên trình duyệt để upload qua 4G chỉ mất < 1 giây,
 * vẫn giữ đủ chi tiết khuôn mặt cho InsightFace (buffalo_l).
 */
export async function prepareSelfieForUpload(file: File): Promise<PreparedSelfie> {
  const originalBytes = file.size;
  const previewUrl = URL.createObjectURL(file);

  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    const maxEdge = Math.max(width, height);

    const scale = maxEdge > MAX_UPLOAD_EDGE ? MAX_UPLOAD_EDGE / maxEdge : 1;
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return { file, previewUrl, originalBytes, compressedBytes: originalBytes };
    }

    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY)
    );

    if (!blob || blob.size >= originalBytes) {
      return { file, previewUrl, originalBytes, compressedBytes: originalBytes };
    }

    const compressedFile = new File([blob], 'selfie.jpg', {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });

    return {
      file: compressedFile,
      previewUrl,
      originalBytes,
      compressedBytes: compressedFile.size,
    };
  } catch {
    // Fallback nếu trình duyệt không hỗ trợ createImageBitmap cho định dạng ảnh lạ
    return { file, previewUrl, originalBytes, compressedBytes: originalBytes };
  }
}

export function buildDriveDownloadUrl(driveFileId: string): string {
  return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(driveFileId)}`;
}

export function buildDriveViewUrl(driveFileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(driveFileId)}/view`;
}

export function buildDriveThumbnailFallbackUrl(driveFileId: string): string {
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(driveFileId)}&sz=w600`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function formatTakenAt(takenAt: string | null): string | null {
  if (!takenAt) return null;
  const parsed = new Date(takenAt);
  if (Number.isNaN(parsed.getTime())) {
    return takenAt;
  }

  const hh = String(parsed.getHours()).padStart(2, '0');
  const mm = String(parsed.getMinutes()).padStart(2, '0');
  const dd = String(parsed.getDate()).padStart(2, '0');
  const mo = String(parsed.getMonth() + 1).padStart(2, '0');
  return `${hh}:${mm} • ${dd}/${mo}`;
}

export function formatScorePercent(score: number): number {
  return Math.max(0, Math.min(100, Math.round(score * 100)));
}
