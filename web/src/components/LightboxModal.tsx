import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Download,
  ExternalLink,
  Loader2,
  Trophy,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AlbumDonateConfig, AlbumWatermarkConfig, SearchResultItem } from '../types';
import {
  buildDriveDownloadUrl,
  buildDriveThumbnailFallbackUrl,
  buildDriveViewUrl,
  formatTakenAt,
} from '../utils/image';
import {
  downloadWatermarkedPhoto,
  getWatermarkOverlayPositionClass,
} from '../utils/watermark';
import { useToast } from './ToastProvider';

interface LightboxModalProps {
  results: SearchResultItem[];
  currentIndex: number | null;
  accessKey?: string;
  getWatermark?: (item: SearchResultItem) => AlbumWatermarkConfig | undefined;
  getDonate?: (item: SearchResultItem) => AlbumDonateConfig | undefined;
  onOpenDonate?: (item: SearchResultItem) => void;
  onAfterDownload?: (item: SearchResultItem) => void;
  onClose: () => void;
  onNavigate: (nextIndex: number) => void;
}

export function LightboxModal({
  results,
  currentIndex,
  accessKey,
  getWatermark,
  getDonate,
  onOpenDonate,
  onAfterDownload,
  onClose,
  onNavigate,
}: LightboxModalProps) {
  const toast = useToast();
  const touchStartX = useRef<number | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const isOpen = currentIndex !== null && results[currentIndex] !== undefined;
  const item = isOpen ? results[currentIndex] : null;
  const total = results.length;

  useEffect(() => {
    setZoomed(false);
  }, [currentIndex]);

  useEffect(() => {
    if (!isOpen || currentIndex === null) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && currentIndex > 0) onNavigate(currentIndex - 1);
      if (e.key === 'ArrowRight' && currentIndex < total - 1) onNavigate(currentIndex + 1);
      if (e.key === '+' || e.key === '=') setZoomed(true);
      if (e.key === '-' || e.key === '0') setZoomed(false);
    };

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, currentIndex, total, onClose, onNavigate]);

  if (!isOpen || !item || currentIndex === null) return null;

  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex < total - 1;
  const formattedTime = formatTakenAt(item.taken_at);
  const watermark = getWatermark?.(item);
  const donate = getDonate?.(item);

  const handleWatermarkedDownload = async () => {
    if (!watermark || downloading) return;
    setDownloading(true);
    try {
      await downloadWatermarkedPhoto({
        driveFileId: item.drive_file_id,
        watermark,
        accessKey,
      });
      onAfterDownload?.(item);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Không thể tải ảnh lúc này. Vui lòng thử lại.'
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Xem ảnh lớn và tải ảnh gốc"
      className="fixed inset-0 z-50 flex flex-col bg-[#0D1014]/95 text-white backdrop-blur-sm"
      onClick={onClose}
      onTouchStart={(e) => {
        if (zoomed) return;
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (zoomed || touchStartX.current === null) return;
        const deltaX = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
        touchStartX.current = null;
        if (deltaX > 55 && hasPrev) onNavigate(currentIndex - 1);
        if (deltaX < -55 && hasNext) onNavigate(currentIndex + 1);
      }}
    >
      {/* Top bar */}
      <div
        className="flex items-center justify-between px-4 py-3 sm:px-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 text-xs font-semibold tabular-nums text-neutral-300">
          <span>
            {currentIndex + 1} / {total}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            aria-label={zoomed ? 'Thu nhỏ ảnh' : 'Phóng to ảnh'}
            className="flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-white/10 px-3.5 text-xs font-semibold text-white transition hover:bg-white/20"
          >
            {zoomed ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
            <span className="hidden sm:inline">{zoomed ? 'Thu nhỏ 1x' : 'Phóng to 2x'}</span>
          </button>

          <button
            id="btn-close-lightbox"
            type="button"
            onClick={onClose}
            aria-label="Đóng xem ảnh"
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Main image stage */}
      <div
        className={`relative flex flex-1 items-center justify-center px-4 py-2 ${
          zoomed ? 'overflow-auto' : 'overflow-hidden'
        }`}
      >
        {hasPrev && !zoomed && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onNavigate(currentIndex - 1);
            }}
            aria-label="Ảnh trước"
            className="absolute left-3 z-10 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white transition hover:bg-black/80 sm:left-5"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}

        <div
          className={`relative inline-flex items-center justify-center transition-transform duration-200 ${
            zoomed ? 'scale-150 sm:scale-175' : ''
          }`}
          onClick={(e) => {
            e.stopPropagation();
            setZoomed((z) => !z);
          }}
        >
          <img
            key={item.drive_file_id}
            src={item.thumbnail_url}
            alt={`Ảnh chạy bộ RunROOE số ${currentIndex + 1}`}
            referrerPolicy="no-referrer"
            onError={(e) => {
              const img = e.currentTarget;
              if (!img.dataset.fallback) {
                img.dataset.fallback = '1';
                img.src = buildDriveThumbnailFallbackUrl(item.drive_file_id);
              }
            }}
            className={`rounded-lg object-contain shadow-2xl ${
              zoomed ? 'max-h-none max-w-none cursor-zoom-out' : 'max-h-[72dvh] max-w-full cursor-zoom-in'
            }`}
          />

          {watermark && (
            <img
              src={watermark.url}
              alt=""
              aria-hidden="true"
              className={`pointer-events-none absolute select-none object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)] ${getWatermarkOverlayPositionClass(
                watermark.position
              )}`}
              style={{
                opacity: Math.max(0.2, Math.min(1, watermark.opacity / 100)),
                width: `${Math.max(14, Math.min(40, watermark.scale * 1.1))}%`,
                maxHeight: '26%',
              }}
            />
          )}
        </div>

        {hasNext && !zoomed && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onNavigate(currentIndex + 1);
            }}
            aria-label="Ảnh tiếp theo"
            className="absolute right-3 z-10 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white transition hover:bg-black/80 sm:right-5"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        )}
      </div>

      {/* Bottom bar with metadata + Download + Donate */}
      <div
        className="border-t border-white/10 bg-[#0D1014]/95 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto flex max-w-3xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-300">
            {item.album_name && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                <Trophy className="h-3.5 w-3.5 text-[#E94E24]" />
                {item.album_name}
              </span>
            )}
            {formattedTime && (
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Clock className="h-3.5 w-3.5 text-neutral-400" />
                {formattedTime}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {donate && donate.mode !== 'header_only' && onOpenDonate && (
              <button
                type="button"
                onClick={() => onOpenDonate(item)}
                className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/15 px-3.5 py-3 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25 sm:text-sm"
              >
                <Coffee className="h-4 w-4" />
                <span>Mời cà phê</span>
              </button>
            )}

            {watermark ? (
              <button
                id="btn-download-original"
                type="button"
                disabled={downloading}
                onClick={handleWatermarkedDownload}
                className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#E94E24] px-5 py-3 text-sm font-bold text-white shadow-lg transition hover:bg-[#CC3D16] disabled:cursor-wait disabled:opacity-65 sm:flex-none"
              >
                {downloading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                <span>{downloading ? 'Đang đóng logo...' : 'Tải ảnh gốc'}</span>
              </button>
            ) : (
              <>
                <a
                  id="btn-download-original"
                  href={buildDriveDownloadUrl(item.drive_file_id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onAfterDownload?.(item)}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#E94E24] px-5 py-3 text-sm font-bold text-white shadow-lg transition hover:bg-[#CC3D16] sm:flex-none"
                >
                  <Download className="h-4 w-4" />
                  <span>Tải ảnh gốc</span>
                </a>

                <a
                  href={buildDriveViewUrl(item.drive_file_id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Mở ảnh trên Google Drive"
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-3 text-sm font-semibold text-white transition hover:bg-white/20"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span className="hidden sm:inline">Drive</span>
                </a>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
