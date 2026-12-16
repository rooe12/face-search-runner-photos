import { AlbumWatermarkConfig, WatermarkPosition } from '../types';

export const WATERMARK_POSITIONS: Array<{ value: WatermarkPosition; label: string }> = [
  { value: 'bottom-right', label: 'Góc dưới phải' },
  { value: 'bottom-left', label: 'Góc dưới trái' },
  { value: 'bottom-center', label: 'Giữa cạnh dưới' },
  { value: 'top-right', label: 'Góc trên phải' },
  { value: 'top-left', label: 'Góc trên trái' },
  { value: 'center', label: 'Chính giữa ảnh' },
];

/**
 * Nén Logo/Watermark tải lên thành PNG giữ nguyên nền trong suốt (alpha channel),
 * cạnh dài tối đa 512px, dung lượng tối đa ~220KB để lưu 0đ trên Cloudflare D1.
 */
export async function compressWatermarkLogoToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const MAX_EDGE = 512;
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Trình duyệt không hỗ trợ xử lý logo Watermark.');
    }
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);

    // Ưu tiên PNG giữ kênh trong suốt chuẩn nhất
    let dataUrl = canvas.toDataURL('image/png');
    if (dataUrl.length > 300_000) {
      // Thử WebP vẫn giữ kênh alpha nhưng nhẹ hơn nhiều
      const webpUrl = canvas.toDataURL('image/webp', 0.88);
      if (webpUrl.startsWith('data:image/webp') && webpUrl.length < dataUrl.length) {
        dataUrl = webpUrl;
      }
    }
    if (dataUrl.length > 315_000) {
      // Thu nhỏ thêm cạnh tối đa xuống 360px
      const scale2 = Math.min(1, 360 / Math.max(w, h));
      const c2 = document.createElement('canvas');
      c2.width = Math.max(1, Math.round(w * scale2));
      c2.height = Math.max(1, Math.round(h * scale2));
      const ctx2 = c2.getContext('2d');
      if (ctx2) {
        ctx2.drawImage(canvas, 0, 0, c2.width, c2.height);
        const smallerWebp = c2.toDataURL('image/webp', 0.82);
        dataUrl = smallerWebp.startsWith('data:image/webp')
          ? smallerWebp
          : c2.toDataURL('image/png');
      }
    }
    if (dataUrl.length > 315_000) {
      throw new Error('Logo quá nặng sau khi nén. Hãy dùng file PNG/WebP gọn hơn.');
    }
    return dataUrl;
  } finally {
    bitmap.close();
  }
}

const watermarkImageCache = new Map<string, Promise<HTMLImageElement>>();

function loadLogoImage(url: string): Promise<HTMLImageElement> {
  const cached = watermarkImageCache.get(url);
  if (cached) return cached;

  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      watermarkImageCache.delete(url);
      reject(new Error('Không tải được ảnh logo Watermark.'));
    };
    img.src = url;
  });

  watermarkImageCache.set(url, promise);
  return promise;
}

/**
 * Ghép Watermark/Logo CLB thông minh lên ảnh gốc full-resolution trên trình duyệt (HTML5 Canvas).
 * - Tự động co giãn theo cạnh ngắn của ảnh (ảnh dọc hay ngang đều cân đối).
 * - Đổ bóng mềm nhẹ để nổi rõ trên cả nền sáng và nền tối.
 * - Ảnh gốc trên Google Drive được giữ sạch 100%.
 */
export async function applyWatermarkToImageBlob(
  photoBlob: Blob,
  config: AlbumWatermarkConfig
): Promise<Blob> {
  const [photoBitmap, logoImg] = await Promise.all([
    createImageBitmap(photoBlob),
    loadLogoImage(config.url),
  ]);

  try {
    const pw = photoBitmap.width;
    const ph = photoBitmap.height;
    const canvas = document.createElement('canvas');
    canvas.width = pw;
    canvas.height = ph;

    const ctx = canvas.getContext('2d');
    if (!ctx) return photoBlob;

    ctx.drawImage(photoBitmap, 0, 0, pw, ph);

    const baseEdge = Math.min(pw, ph);
    const scalePct = Math.max(10, Math.min(35, config.scale || 18)) / 100;
    const logoAspect =
      logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0
        ? logoImg.naturalWidth / logoImg.naturalHeight
        : 1;

    // Tính kích thước logo cân đối theo cạnh ngắn (và không vượt quá 42% bề ngang ảnh)
    let drawW = Math.round(baseEdge * scalePct);
    let drawH = Math.round(drawW / logoAspect);
    const maxW = Math.round(pw * 0.42);
    const maxH = Math.round(ph * 0.28);
    if (drawW > maxW) {
      drawW = maxW;
      drawH = Math.round(drawW / logoAspect);
    }
    if (drawH > maxH) {
      drawH = maxH;
      drawW = Math.round(drawH * logoAspect);
    }

    const pad = Math.max(12, Math.round(baseEdge * 0.032));
    let x = pw - drawW - pad;
    let y = ph - drawH - pad;

    switch (config.position) {
      case 'bottom-left':
        x = pad;
        y = ph - drawH - pad;
        break;
      case 'top-right':
        x = pw - drawW - pad;
        y = pad;
        break;
      case 'top-left':
        x = pad;
        y = pad;
        break;
      case 'bottom-center':
        x = Math.round((pw - drawW) / 2);
        y = ph - drawH - pad;
        break;
      case 'center':
        x = Math.round((pw - drawW) / 2);
        y = Math.round((ph - drawH) / 2);
        break;
      case 'bottom-right':
      default:
        x = pw - drawW - pad;
        y = ph - drawH - pad;
        break;
    }

    ctx.save();
    ctx.globalAlpha = Math.max(0.2, Math.min(1, (config.opacity || 85) / 100));
    ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
    ctx.shadowBlur = Math.max(4, Math.round(baseEdge * 0.006));
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(1, Math.round(baseEdge * 0.002));
    ctx.drawImage(logoImg, x, y, drawW, drawH);
    ctx.restore();

    const outBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.94)
    );
    return outBlob || photoBlob;
  } finally {
    photoBitmap.close();
  }
}

/**
 * Trả về class vị trí CSS để phủ logo xem trước trên PhotoGrid & Lightbox (tức thì 0ms).
 */
export function getWatermarkOverlayPositionClass(position: WatermarkPosition): string {
  switch (position) {
    case 'bottom-left':
      return 'bottom-2.5 left-2.5';
    case 'top-right':
      return 'top-2.5 right-2.5';
    case 'top-left':
      return 'top-2.5 left-2.5';
    case 'bottom-center':
      return 'bottom-2.5 left-1/2 -translate-x-1/2';
    case 'center':
      return 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2';
    case 'bottom-right':
    default:
      return 'bottom-2.5 right-2.5';
  }
}

/**
 * Tải 1 ảnh gốc qua proxy same-origin `/api/photo/:id`, đóng Watermark full-resolution và lưu về máy.
 */
export async function downloadWatermarkedPhoto(params: {
  driveFileId: string;
  watermark: AlbumWatermarkConfig;
  accessKey?: string;
}): Promise<void> {
  const { driveFileId, watermark, accessKey } = params;
  const keyQuery = accessKey ? `?key=${encodeURIComponent(accessKey)}` : '';
  const res = await fetch(`/api/photo/${encodeURIComponent(driveFileId)}${keyQuery}`, {
    credentials: 'include',
  });
  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errJson.error || 'Không tải được ảnh gốc từ máy chủ.');
  }

  const rawBlob = await res.blob();
  const stampedBlob = await applyWatermarkToImageBlob(rawBlob, watermark);
  const blobUrl = URL.createObjectURL(stampedBlob);
  try {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = `RunROOE-${driveFileId.slice(0, 8)}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
  }
}
