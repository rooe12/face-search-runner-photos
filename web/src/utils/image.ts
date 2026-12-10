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

/**
 * Nén ảnh bìa giải chạy (tỷ lệ ngang / cạnh dài tối đa 960px, WebP hoặc JPEG ~30–90KB)
 * để lưu trực tiếp 0đ trên Cloudflare D1 và tải siêu nhanh qua 4G.
 */
export async function compressCoverImageToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const MAX_WIDTH = 960;
    const MAX_HEIGHT = 640;
    const scale = Math.min(1, MAX_WIDTH / bitmap.width, MAX_HEIGHT / bitmap.height);
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Trình duyệt không hỗ trợ xử lý ảnh bìa.');
    }
    ctx.drawImage(bitmap, 0, 0, w, h);

    // Ưu tiên WebP siêu nhẹ, fallback JPEG nếu trình duyệt không hỗ trợ encode WebP
    let dataUrl = canvas.toDataURL('image/webp', 0.8);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    }

    // Nếu ảnh vẫn lớn hơn ~220KB, giảm chất lượng thêm một mức
    if (dataUrl.length > 290_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    }
    if (dataUrl.length > 315_000) {
      throw new Error('Ảnh bìa quá nặng sau khi nén. Hãy chọn ảnh dung lượng nhỏ hơn.');
    }
    return dataUrl;
  } finally {
    bitmap.close();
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
