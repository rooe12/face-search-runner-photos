import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckSquare,
  Loader2,
  Share2,
  Square,
  X,
} from 'lucide-react';
import { AlbumWatermarkConfig } from '../types';
import { applyWatermarkToImageBlob } from '../utils/watermark';
import { buildClientZipBlob, ClientZipEntry } from '../utils/clientZip';
import { useToast } from './ToastProvider';

export const MAX_ZIP_PHOTOS = 15;
export const MAX_SHARE_PHOTOS = 5;

interface BatchDownloadBarProps {
  selectedIds: string[];
  totalAvailable: number;
  albumLabel: string;
  accessKey?: string;
  getWatermarkByFileId?: (driveFileId: string) => AlbumWatermarkConfig | undefined;
  onAfterDownload?: () => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onExitSelectMode: () => void;
}

function supportsFileShare(): boolean {
  if (typeof navigator === 'undefined') return false;
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
    return false;
  }
  try {
    const testFile = new File(['x'], 'test.jpg', { type: 'image/jpeg' });
    return navigator.canShare({ files: [testFile] });
  } catch {
    return false;
  }
}

function sanitizeZipName(raw: string): string {
  const cleaned = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned ? `RunROOE-${cleaned}` : 'RunROOE-photos';
}

export function BatchDownloadBar({
  selectedIds,
  totalAvailable,
  albumLabel,
  accessKey,
  getWatermarkByFileId,
  onAfterDownload,
  onSelectAll,
  onClearSelection,
  onExitSelectMode,
}: BatchDownloadBarProps) {
  const toast = useToast();
  const [sharingProgress, setSharingProgress] = useState<string | null>(null);
  const [zipProgress, setZipProgress] = useState<string | null>(null);
  const [zipSubmitting, setZipSubmitting] = useState(false);

  const canShareFiles = useMemo(() => supportsFileShare(), []);
  const count = selectedIds.length;
  const isAtZipLimit = count >= MAX_ZIP_PHOTOS;
  const exceedsShareLimit = count > MAX_SHARE_PHOTOS;
  const allCapSelected = count >= Math.min(totalAvailable, MAX_ZIP_PHOTOS) && count > 0;

  const hasAnyWatermark = useMemo(
    () =>
      Boolean(
        getWatermarkByFileId && selectedIds.some((id) => Boolean(getWatermarkByFileId(id)))
      ),
    [getWatermarkByFileId, selectedIds]
  );

  const handleDownloadZip = async () => {
    if (count === 0) {
      toast.info('Hãy chạm vào ít nhất 1 ảnh để chọn tải.');
      return;
    }
    if (count > MAX_ZIP_PHOTOS) {
      toast.error(`Tối đa ${MAX_ZIP_PHOTOS} ảnh gốc cho mỗi lần tải file ZIP.`);
      return;
    }

    // Nếu không có ảnh nào bật Watermark -> giữ nguyên luồng stream ZIP trực tiếp từ Worker
    if (!hasAnyWatermark) {
      setZipSubmitting(true);
      try {
        const form = document.createElement('form');
        form.method = 'POST';
        form.action = '/api/download-zip';
        form.style.display = 'none';

        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = 'payload';
        input.value = JSON.stringify({
          file_ids: selectedIds,
          album: albumLabel,
          ...(accessKey ? { access_key: accessKey } : {}),
        });

        form.appendChild(input);
        document.body.appendChild(form);
        form.submit();
        document.body.removeChild(form);

        toast.success(
          `Đang bắt đầu tải file ZIP gồm ${count} ảnh gốc (~${count * 7}–${count * 10} MB). Hãy giữ màn hình mở trong lúc tải!`
        );
        onAfterDownload?.();
      } finally {
        window.setTimeout(() => setZipSubmitting(false), 1800);
      }
      return;
    }

    // Có bật Watermark -> tải ảnh gốc từ proxy, đóng dấu full-res trên Canvas rồi nén ZIP ngay tại trình duyệt
    setZipSubmitting(true);
    setZipProgress(`Đang xử lý 0/${count} ảnh...`);
    try {
      const entries: ClientZipEntry[] = [];
      const keyQuery = accessKey ? `?key=${encodeURIComponent(accessKey)}` : '';
      for (let i = 0; i < selectedIds.length; i++) {
        const id = selectedIds[i];
        setZipProgress(`Đang đóng logo ${i + 1}/${count}...`);
        const res = await fetch(`/api/photo/${encodeURIComponent(id)}${keyQuery}`, {
          credentials: 'include',
        });
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || `Không tải được ảnh số ${i + 1}.`);
        }
        let blob = await res.blob();
        const wm = getWatermarkByFileId?.(id);
        if (wm) {
          blob = await applyWatermarkToImageBlob(blob, wm);
        }
        const buf = new Uint8Array(await blob.arrayBuffer());
        const seq = String(i + 1).padStart(2, '0');
        entries.push({
          filename: `RunROOE_${seq}_${id.slice(0, 8)}.jpg`,
          data: buf,
        });
      }

      setZipProgress('Đang đóng gói ZIP...');
      const zipBlob = buildClientZipBlob(entries);
      const blobUrl = URL.createObjectURL(zipBlob);
      try {
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = `${sanitizeZipName(albumLabel)}-${entries.length}anh.zip`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 6000);
      }

      toast.success(`Đã tải file ZIP gồm ${entries.length} ảnh đã đóng logo CLB!`);
      onAfterDownload?.();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Không thể tạo file ZIP lúc này. Hãy thử lại.'
      );
    } finally {
      setZipSubmitting(false);
      setZipProgress(null);
    }
  };

  const handleNativeShareSave = async () => {
    if (count === 0) {
      toast.info('Hãy chọn từ 1 đến 5 ảnh để lưu vào Thư viện Ảnh.');
      return;
    }
    if (count > MAX_SHARE_PHOTOS) {
      toast.error(
        `Lưu thẳng vào Thư viện Ảnh hỗ trợ tối đa ${MAX_SHARE_PHOTOS} ảnh/lần (bạn đang chọn ${count} ảnh). Hãy bỏ bớt hoặc dùng nút "Tải ZIP"!`
      );
      return;
    }

    setSharingProgress(`Đang chuẩn bị 0/${count} ảnh...`);
    try {
      const files: File[] = [];
      const keyQuery = accessKey ? `?key=${encodeURIComponent(accessKey)}` : '';
      for (let i = 0; i < selectedIds.length; i++) {
        const id = selectedIds[i];
        const wm = getWatermarkByFileId?.(id);
        setSharingProgress(
          wm ? `Đang đóng logo ${i + 1}/${count}...` : `Đang tải ảnh gốc ${i + 1}/${count}...`
        );
        const res = await fetch(`/api/photo/${encodeURIComponent(id)}${keyQuery}`, {
          credentials: 'include',
        });
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || `Không tải được ảnh số ${i + 1} từ Google Drive.`);
        }
        let blob = await res.blob();
        if (wm) {
          blob = await applyWatermarkToImageBlob(blob, wm);
        }
        const ext = blob.type.includes('png')
          ? 'png'
          : blob.type.includes('webp')
            ? 'webp'
            : 'jpg';
        const seq = String(i + 1).padStart(2, '0');
        files.push(
          new File([blob], `RunROOE_${seq}_${id.slice(0, 8)}.${ext}`, {
            type: blob.type || 'image/jpeg',
          })
        );
      }

      if (!navigator.canShare({ files })) {
        toast.error('Trình duyệt này không hỗ trợ chia sẻ nhiều ảnh. Hãy dùng nút Tải ZIP!');
        return;
      }

      setSharingProgress('Đang mở bảng Lưu ảnh...');
      await navigator.share({
        files,
        title: `Ảnh chạy bộ RunROOE (${files.length} ảnh)`,
      });
      toast.success(`Đã mở bảng lưu ${files.length} ảnh vào điện thoại!`);
      onAfterDownload?.();
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      toast.error(
        err instanceof Error
          ? err.message
          : 'Không thể lưu ảnh trực tiếp. Hãy thử nút Tải ZIP thay thế.'
      );
    } finally {
      setSharingProgress(null);
    }
  };

  return (
    <div
      role="region"
      aria-label="Thanh tải nhiều ảnh đã chọn"
      className="fixed right-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-3 z-40 lg:right-8 lg:bottom-5 lg:left-[calc(348px+2rem)]"
    >
      <div className="mx-auto max-w-4xl rounded-2xl border border-[#111418]/15 bg-[#111418] p-3 text-white shadow-[0_14px_38px_rgba(17,20,24,0.28)] sm:p-3.5">
        {/* Hàng trên: Bộ đếm + cảnh báo giới hạn + Chọn tất cả / Đóng */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-0.5 font-extrabold tabular-nums ${
                isAtZipLimit
                  ? 'bg-amber-400/20 text-amber-300'
                  : 'bg-[#E94E24] text-white'
              }`}
            >
              {count} / {MAX_ZIP_PHOTOS} ảnh
            </span>

            {isAtZipLimit ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Đã đạt giới hạn tối đa {MAX_ZIP_PHOTOS} ảnh/lần tải ZIP
              </span>
            ) : (
              <span className="text-[11px] text-neutral-300">
                ZIP tối đa {MAX_ZIP_PHOTOS} ảnh
                {canShareFiles ? ` • Lưu Ảnh tối đa ${MAX_SHARE_PHOTOS} ảnh` : ''}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={allCapSelected ? onClearSelection : onSelectAll}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-white/20"
            >
              {allCapSelected ? (
                <>
                  <Square className="h-3 w-3" /> Bỏ chọn
                </>
              ) : (
                <>
                  <CheckSquare className="h-3 w-3" /> Chọn {Math.min(totalAvailable, MAX_ZIP_PHOTOS)} ảnh
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onExitSelectMode}
              aria-label="Thoát chế độ chọn nhiều ảnh"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-white/10 text-neutral-300 hover:bg-white/20 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Hàng dưới: Nút Tải ZIP + Nút Lưu vào Ảnh Mobile */}
        <div className="flex flex-col gap-2 border-t border-white/10 pt-2.5 sm:flex-row">
          <button
            type="button"
            disabled={count === 0 || zipSubmitting || Boolean(sharingProgress)}
            onClick={handleDownloadZip}
            className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#E94E24] px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#CC3D16] disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
          >
            {zipSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Archive className="h-4 w-4" />
            )}
            <span>
              {zipProgress
                ? zipProgress
                : count > 0
                  ? `Tải file ZIP (${count} ảnh gốc)`
                  : 'Chọn ảnh để tải file ZIP'}
            </span>
          </button>

          {canShareFiles && (
            <button
              type="button"
              disabled={count === 0 || zipSubmitting || Boolean(sharingProgress)}
              onClick={handleNativeShareSave}
              className={`flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-extrabold transition disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm ${
                exceedsShareLimit
                  ? 'border-amber-400/40 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20'
                  : 'border-white/20 bg-white/12 text-white hover:bg-white/20'
              }`}
            >
              {sharingProgress ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{sharingProgress}</span>
                </>
              ) : (
                <>
                  <Share2 className="h-4 w-4" />
                  <span>
                    {exceedsShareLimit
                      ? `Lưu vào Ảnh (chỉ ≤ ${MAX_SHARE_PHOTOS} ảnh)`
                      : `Lưu vào Thư viện Ảnh (${count})`}
                  </span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
