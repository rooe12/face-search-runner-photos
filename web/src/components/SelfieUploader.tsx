import { useRef, useState } from 'react';
import { Camera, ImagePlus, RefreshCw, ShieldCheck, Sparkles, X } from 'lucide-react';
import { PreparedSelfie } from '../types';
import { formatBytes } from '../utils/image';

interface SelfieUploaderProps {
  selfie: PreparedSelfie | null;
  isSearching: boolean;
  onSelectFile: (file: File) => void;
  onClear: () => void;
  onRetrySearch: () => void;
}

export function SelfieUploader({
  selfie,
  isSearching,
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
    <section
      aria-label="Chụp hoặc chọn ảnh khuôn mặt"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`rounded-2xl border bg-white p-4 shadow-[0_1px_2px_rgba(19,22,27,0.04)] transition-colors sm:p-6 ${
        isDragging ? 'border-[#E94E24] bg-[#FFF1EC]/40' : 'border-[#E6E4DD]'
      }`}
    >
      {/* Hidden native inputs: camera front-facing selfie + photo gallery */}
      <input
        ref={cameraInputRef}
        id="selfie-camera-input"
        type="file"
        accept="image/*"
        capture="user"
        onChange={handleInputChange}
        className="sr-only"
      />
      <input
        ref={galleryInputRef}
        id="selfie-gallery-input"
        type="file"
        accept="image/*"
        onChange={handleInputChange}
        className="sr-only"
      />

      {!selfie ? (
        <div className="space-y-5">
          <div className="space-y-1.5 text-center sm:text-left">
            <h1 className="text-2xl font-extrabold tracking-tight text-[#13161B] sm:text-3xl">
              Tìm ảnh chạy bộ theo khuôn mặt
            </h1>
            <p className="text-sm leading-relaxed text-[#5A6270] sm:text-[15px]">
              Chụp nhanh một tấm selfie rõ mặt để hệ thống lọc ra toàn bộ ảnh của bạn và tải bản gốc miễn phí.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <button
              id="btn-capture-selfie"
              type="button"
              disabled={isSearching}
              onClick={() => cameraInputRef.current?.click()}
              className="flex min-h-[54px] flex-1 cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-[#E94E24] px-5 py-3.5 text-base font-bold text-white shadow-[0_6px_18px_rgba(233,78,36,0.28)] transition hover:bg-[#CC3D16] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Camera className="h-5 w-5 shrink-0" />
              <span>Chụp Selfie / Chọn ảnh mặt</span>
            </button>

            <button
              id="btn-pick-gallery"
              type="button"
              disabled={isSearching}
              onClick={() => galleryInputRef.current?.click()}
              className="flex min-h-[50px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-4 py-3 text-sm font-semibold text-[#13161B] transition hover:bg-[#F1EFE9] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-[54px]"
            >
              <ImagePlus className="h-4 w-4 shrink-0 text-[#5A6270]" />
              <span>Từ thư viện</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 pt-0.5 text-xs text-[#5A6270] sm:justify-start">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[#0D9459]" />
              Không cần đăng nhập, ảnh selfie không bị lưu lại
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#E94E24]" />
              Tự động nén siêu nhẹ cho mạng 4G
            </span>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#E6E4DD] bg-[#F7F6F2]">
              <img
                src={selfie.previewUrl}
                alt="Ảnh selfie tìm kiếm"
                className="h-full w-full object-cover"
              />
              {isSearching && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                  <span className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                </div>
              )}
            </div>

            <div className="min-w-0">
              <p className="text-sm font-bold text-[#13161B]">
                {isSearching ? 'Đang quét khuôn mặt...' : 'Ảnh khuôn mặt của bạn'}
              </p>
              <p className="mt-0.5 text-xs text-[#5A6270] tabular-nums">
                Tối ưu 4G: {formatBytes(selfie.compressedBytes)}
                {selfie.originalBytes > selfie.compressedBytes
                  ? ` (gốc ${formatBytes(selfie.originalBytes)})`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              id="btn-retry-search"
              type="button"
              disabled={isSearching}
              onClick={onRetrySearch}
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#E94E24] px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-[#CC3D16] disabled:opacity-60 sm:flex-none"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSearching ? 'animate-spin' : ''}`} />
              <span>Tìm lại</span>
            </button>

            <button
              id="btn-change-selfie"
              type="button"
              disabled={isSearching}
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#E6E4DD] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#13161B] transition hover:bg-[#F7F6F2] disabled:opacity-60 sm:flex-none"
            >
              <Camera className="h-3.5 w-3.5 text-[#5A6270]" />
              <span>Chụp ảnh khác</span>
            </button>

            <button
              id="btn-pick-another-gallery"
              type="button"
              disabled={isSearching}
              onClick={() => galleryInputRef.current?.click()}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#E6E4DD] bg-white px-3 py-2.5 text-xs font-semibold text-[#13161B] transition hover:bg-[#F7F6F2] disabled:opacity-60"
              title="Chọn ảnh từ thư viện"
            >
              <ImagePlus className="h-3.5 w-3.5 text-[#5A6270]" />
            </button>

            <button
              id="btn-clear-selfie"
              type="button"
              disabled={isSearching}
              onClick={onClear}
              aria-label="Xóa ảnh selfie hiện tại"
              className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-[#E6E4DD] bg-white p-2.5 text-[#5A6270] transition hover:bg-[#F7F6F2] hover:text-[#13161B] disabled:opacity-60"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
