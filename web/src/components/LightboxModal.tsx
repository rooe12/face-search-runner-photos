import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Trophy,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { SearchResultItem } from '../types';
import {
  buildDriveDownloadUrl,
  buildDriveThumbnailFallbackUrl,
  buildDriveViewUrl,
  formatScorePercent,
  formatTakenAt,
} from '../utils/image';

interface LightboxModalProps {
  results: SearchResultItem[];
  currentIndex: number | null;
  onClose: () => void;
  onNavigate: (nextIndex: number) => void;
}

export function LightboxModal({
  results,
  currentIndex,
  onClose,
  onNavigate,
}: LightboxModalProps) {
  const touchStartX = useRef<number | null>(null);
  const [zoomed, setZoomed] = useState(false);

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
  const scorePercent = formatScorePercent(item.score);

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
          <span className="text-neutral-600">•</span>
          <span className="rounded-full bg-[#0D9459]/25 px-2.5 py-0.5 text-[#5AE09F]">
            Khớp {scorePercent}%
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

        <img
          key={item.drive_file_id}
          src={item.thumbnail_url}
          alt={`Ảnh chạy bộ RunROOE số ${currentIndex + 1}`}
          referrerPolicy="no-referrer"
          onClick={(e) => {
            e.stopPropagation();
            setZoomed((z) => !z);
          }}
          onError={(e) => {
            const img = e.currentTarget;
            if (!img.dataset.fallback) {
              img.dataset.fallback = '1';
              img.src = buildDriveThumbnailFallbackUrl(item.drive_file_id);
            }
          }}
          className={`rounded-lg object-contain shadow-2xl transition-transform duration-200 ${
            zoomed
              ? 'max-h-none max-w-none scale-150 cursor-zoom-out sm:scale-175'
              : 'max-h-[72dvh] max-w-full cursor-zoom-in'
          }`}
        />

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

      {/* Bottom bar with metadata + primary Google Drive Original Download button */}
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

          <div className="flex items-center gap-2.5">
            <a
              id="btn-download-original"
              href={buildDriveDownloadUrl(item.drive_file_id)}
              target="_blank"
              rel="noopener noreferrer"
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
          </div>
        </div>
      </div>
    </div>
  );
}
