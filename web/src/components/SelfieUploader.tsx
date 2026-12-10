import { useRef, useState } from 'react';
import { Camera, ImagePlus, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { PreparedSelfie } from '../types';
import { formatBytes } from '../utils/image';

interface SelfieUploaderProps {
  selfie: PreparedSelfie | null;
  isSearching: boolean;
  compact?: boolean;
  onSelectFile: (file: File) => void;
  onClear: () => void;
  onRetrySearch: () => void;
}

export function SelfieUploader({
  selfie,
  isSearching,
  compact = false,
  onSelectFile,
  onClear,
  onRetrySearch,
}: SelfieUploaderProps) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onSelectFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onSelectFile(file);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`rounded-2xl border transition-colors ${
        isDragging
          ? 'border-[#E94E24] bg-[#FFF1EC]/60'
          : compact
            ? 'border-[#E8E6DF] bg-[#FAF9F6]'
            : 'border-[#E8E6DF] bg-white shadow-[0_1px_3px_rgba(17,20,24,0.05)]'
      } ${compact ? 'p-3.5' : 'p-4 sm:p-5'}`}
    >
      <input
        ref={cameraInputRef}
        id={compact ? 'selfie-camera-desktop' : 'selfie-camera-input'}
        type="file"
        accept="image/*"
        capture="user"
        onChange={handleInputChange}
        className="sr-only"
      />
      <input
        ref={galleryInputRef}
        id={compact ? 'selfie-gallery-desktop' : 'selfie-gallery-input'}
        type="file"
        accept="image/*"
        onChange={handleInputChange}
        className="sr-only"
      />

      {!selfie ? (
        <div className="space-y-3">
          {!compact && (
            <div className="space-y-1">
              <h1 className="text-xl font-extrabold tracking-tight text-[#111418] sm:text-2xl">
                Tìm ảnh chạy bộ theo khuôn mặt
              </h1>
              <p className="text-xs leading-relaxed text-[#5A6270] sm:text-sm">
                Chụp 1 tấm selfie rõ mặt để RunROOE lọc ngay ảnh của bạn và tải bản gốc miễn phí.
              </p>
            </div>
          )}

          {compact && (
            <div className="space-y-0.5">
              <p className="text-xs font-extrabold uppercase tracking-wide text-[#5A6270]">
                Ảnh khuôn mặt
              </p>
              <p className="text-xs text-[#5A6270]">
                Chụp selfie hoặc kéo thả ảnh chân dung vào đây
              </p>
            </div>
          )}

          <div className={`flex gap-2 ${compact ? 'flex-col' : 'flex-col sm:flex-row'}`}>
            <button
              type="button"
              disabled={isSearching}
              onClick={() => cameraInputRef.current?.click()}
              className="flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#E94E24] px-4 py-3 text-sm font-bold text-white shadow-[0_5px_16px_rgba(233,78,36,0.28)] transition hover:bg-[#CC3D16] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Camera className="h-4 w-4 shrink-0" />
              <span>Chụp Selfie / Chọn ảnh mặt</span>
            </button>

            <button
              type="button"
              disabled={isSearching}
              onClick={() => galleryInputRef.current?.click()}
              className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#E8E6DF] bg-white px-3.5 py-2.5 text-xs font-bold text-[#111418] transition hover:bg-[#F1EFE9] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <ImagePlus className="h-4 w-4 shrink-0 text-[#5A6270]" />
              <span>Chọn từ thư viện</span>
            </button>
          </div>

          <p className="flex items-center gap-1.5 text-[11px] text-[#5A6270]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#0D9459]" />
            <span>Không cần đăng nhập • Ảnh selfie không bị lưu trữ</span>
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-[#E8E6DF] bg-[#F8F7F4]">
              <img
                src={selfie.previewUrl}
                alt="Ảnh selfie tìm kiếm"
                className="h-full w-full object-cover"
              />
              {isSearching && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-extrabold text-[#111418]">
                {isSearching ? 'Đang quét khuôn mặt...' : 'Ảnh khuôn mặt đang tìm'}
              </p>
              <p className="mt-0.5 text-[11px] tabular-nums text-[#5A6270]">
                Nén 4G: {formatBytes(selfie.compressedBytes)}
                {selfie.originalBytes > selfie.compressedBytes
                  ? ` (gốc ${formatBytes(selfie.originalBytes)})`
                  : ''}
              </p>
            </div>

            <button
              type="button"
              disabled={isSearching}
              onClick={onClear}
              aria-label="Xóa ảnh selfie"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#E8E6DF] bg-white text-[#5A6270] hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              disabled={isSearching}
              onClick={onRetrySearch}
              className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg bg-[#E94E24] px-2.5 py-2 text-xs font-bold text-white transition hover:bg-[#CC3D16] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSearching ? 'animate-spin' : ''}`} />
              <span>Tìm lại</span>
            </button>

            <button
              type="button"
              disabled={isSearching}
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-[#E8E6DF] bg-white px-2.5 py-2 text-xs font-semibold text-[#111418] hover:bg-[#F1EFE9] disabled:opacity-60"
            >
              <Camera className="h-3.5 w-3.5 text-[#5A6270]" />
              <span>Chụp lại</span>
            </button>

            <button
              type="button"
              disabled={isSearching}
              onClick={() => galleryInputRef.current?.click()}
              className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-[#E8E6DF] bg-white px-2.5 py-2 text-xs font-semibold text-[#111418] hover:bg-[#F1EFE9] disabled:opacity-60"
            >
              <ImagePlus className="h-3.5 w-3.5 text-[#5A6270]" />
              <span>Đổi ảnh</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
