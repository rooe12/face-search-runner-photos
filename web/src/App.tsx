import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Camera, SearchX, SlidersHorizontal, Sun } from 'lucide-react';
import { Header } from './components/Header';
import { SelfieUploader } from './components/SelfieUploader';
import { FilterBar } from './components/FilterBar';
import { PhotoGrid } from './components/PhotoGrid';
import { LightboxModal } from './components/LightboxModal';
import {
  AlbumSummary,
  AlbumsResponse,
  PreparedSelfie,
  SearchErrorResponse,
  SearchResponse,
  SearchResultItem,
} from './types';
import { prepareSelfieForUpload } from './utils/image';

const DEFAULT_THRESHOLD = 0.45;

export default function App() {
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [selectedAlbum, setSelectedAlbum] = useState<string>('all');
  const [threshold, setThreshold] = useState<number>(DEFAULT_THRESHOLD);

  const [selfie, setSelfie] = useState<PreparedSelfie | null>(null);
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchStatusText, setSearchStatusText] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const lastQueryParamsRef = useRef<{ album: string; threshold: number } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Tải danh sách giải chạy / album động từ Cloudflare Pages Function
  useEffect(() => {
    let active = true;
    fetch('/api/albums')
      .then((res) => (res.ok ? (res.json() as Promise<AlbumsResponse>) : null))
      .then((data) => {
        if (active && data && Array.isArray(data.albums)) {
          setAlbums(data.albums);
        }
      })
      .catch(() => {
        // Không chặn trải nghiệm nếu chưa cấu hình Qdrant
      });
    return () => {
      active = false;
    };
  }, []);

  // Giải phóng blob URL khi đổi ảnh selfie
  useEffect(() => {
    return () => {
      if (selfie?.previewUrl) {
        URL.revokeObjectURL(selfie.previewUrl);
      }
    };
  }, [selfie]);

  const executeSearch = useCallback(
    async (
      targetSelfie: PreparedSelfie,
      targetAlbum: string,
      targetThreshold: number
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsSearching(true);
      setErrorMessage(null);
      setSearchStatusText('Đang nhận diện khuôn mặt & đối chiếu kho ảnh...');

      const formData = new FormData();
      formData.append('image', targetSelfie.file, targetSelfie.file.name);
      formData.append('threshold', String(targetThreshold));
      formData.append('limit', '50');
      if (targetAlbum && targetAlbum !== 'all') {
        formData.append('album', targetAlbum);
      }

      try {
        const res = await fetch('/api/search', {
          method: 'POST',
          body: formData,
          signal: controller.signal,
        });

        const payload = (await res.json().catch(() => ({}))) as
          | SearchResponse
          | SearchErrorResponse;

        if (!res.ok) {
          const errMsg =
            'error' in payload && payload.error
              ? payload.error
              : `Tìm kiếm thất bại (mã lỗi ${res.status}). Vui lòng thử lại.`;
          setErrorMessage(errMsg);
          setResults([]);
          setHasSearched(true);
          return;
        }

        const successData = payload as SearchResponse;
        setResults(Array.isArray(successData.results) ? successData.results : []);
        setHasSearched(true);
        lastQueryParamsRef.current = {
          album: targetAlbum,
          threshold: targetThreshold,
        };
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setErrorMessage(
          'Không thể kết nối máy chủ tìm kiếm. Hãy kiểm tra sóng 4G/Wi-Fi rồi thử lại.'
        );
        setResults([]);
        setHasSearched(true);
      } finally {
        setIsSearching(false);
        setSearchStatusText('');
      }
    },
    []
  );

  const handleSelectFile = useCallback(
    async (rawFile: File) => {
      setErrorMessage(null);
      setLightboxIndex(null);
      setIsSearching(true);
      setSearchStatusText('Đang nén ảnh cho 4G...');

      const prepared = await prepareSelfieForUpload(rawFile);
      setSelfie(prepared);
      await executeSearch(prepared, selectedAlbum, threshold);
    },
    [executeSearch, selectedAlbum, threshold]
  );

  const handleClearSelfie = useCallback(() => {
    abortRef.current?.abort();
    setSelfie(null);
    setResults([]);
    setHasSearched(false);
    setErrorMessage(null);
    setLightboxIndex(null);
    lastQueryParamsRef.current = null;
  }, []);

  const hasPendingFilterChange = Boolean(
    selfie &&
      lastQueryParamsRef.current &&
      (lastQueryParamsRef.current.album !== selectedAlbum ||
        lastQueryParamsRef.current.threshold !== threshold)
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <Header totalAlbums={albums.length} />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-4 px-4 pt-5 pb-14 sm:space-y-5 sm:pt-7">
        <SelfieUploader
          selfie={selfie}
          isSearching={isSearching}
          onSelectFile={handleSelectFile}
          onClear={handleClearSelfie}
          onRetrySearch={() => {
            if (selfie) executeSearch(selfie, selectedAlbum, threshold);
          }}
        />

        <FilterBar
          albums={albums}
          selectedAlbum={selectedAlbum}
          onSelectAlbum={(nextAlbum) => {
            setSelectedAlbum(nextAlbum);
            if (selfie) {
              executeSearch(selfie, nextAlbum, threshold);
            }
          }}
          threshold={threshold}
          onChangeThreshold={setThreshold}
          hasPendingFilterChange={hasPendingFilterChange}
          onApplyFilters={() => {
            if (selfie) executeSearch(selfie, selectedAlbum, threshold);
          }}
          isSearching={isSearching}
        />

        {/* Trạng thái đang tìm kiếm */}
        {isSearching && (
          <div className="flex items-center justify-between rounded-xl border border-[#E6E4DD] bg-white px-4 py-3 text-sm font-medium text-[#13161B]">
            <div className="flex items-center gap-2.5">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#E94E24] border-t-transparent" />
              <span>{searchStatusText || 'Đang tìm ảnh của bạn...'}</span>
            </div>
            <span className="text-xs text-[#5A6270]">Thường mất 2–5 giây</span>
          </div>
        )}

        {/* Thông báo lỗi */}
        {!isSearching && errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50/90 p-4 text-sm text-red-900"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div className="space-y-1">
              <p className="font-bold">Không thể hoàn tất tìm kiếm</p>
              <p className="leading-relaxed text-red-800">{errorMessage}</p>
            </div>
          </div>
        )}

        {/* Kết quả ảnh */}
        {!isSearching && hasSearched && !errorMessage && (
          <section aria-label="Kết quả ảnh chạy bộ" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
              <h2 className="text-base font-extrabold text-[#13161B] sm:text-lg">
                {results.length > 0 ? (
                  <>
                    Tìm thấy{' '}
                    <span className="tabular-nums text-[#E94E24]">{results.length}</span>{' '}
                    ảnh của bạn
                  </>
                ) : (
                  'Chưa tìm thấy ảnh khớp'
                )}
              </h2>

              {results.length > 0 && (
                <p className="text-xs text-[#5A6270]">
                  Bấm vào ảnh để xem lớn &amp; tải ảnh gốc
                </p>
              )}
            </div>

            {results.length > 0 ? (
              <PhotoGrid
                results={results}
                isSearching={false}
                onSelectPhoto={(index) => setLightboxIndex(index)}
              />
            ) : (
              <div className="rounded-2xl border border-[#E6E4DD] bg-white px-5 py-10 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#F7F6F2] text-[#5A6270]">
                  <SearchX className="h-6 w-6" />
                </div>
                <p className="text-base font-bold text-[#13161B]">
                  Không tìm thấy ảnh nào ở mức {threshold.toFixed(2)}
                </p>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-[#5A6270]">
                  Hãy thử kéo thanh độ chính xác xuống khoảng{' '}
                  <strong className="text-[#13161B]">0.35 – 0.40</strong> hoặc chụp lại
                  một tấm selfie nhìn thẳng, không đeo kính râm.
                </p>
                {threshold > 0.35 && selfie && (
                  <button
                    type="button"
                    onClick={() => {
                      const relaxed = 0.35;
                      setThreshold(relaxed);
                      executeSearch(selfie, selectedAlbum, relaxed);
                    }}
                    className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#13161B] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#2A2F38]"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>Thử tìm lại với độ chính xác 0.35</span>
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {/* Skeleton khi đang tìm */}
        {isSearching && (
          <PhotoGrid results={[]} isSearching={true} onSelectPhoto={() => {}} />
        )}

        {/* Mẹo chụp khi chưa bắt đầu tìm */}
        {!hasSearched && !isSearching && (
          <section
            aria-label="Mẹo tìm ảnh chính xác"
            className="grid gap-3 pt-1 sm:grid-cols-3"
          >
            <div className="rounded-xl border border-[#E6E4DD] bg-white/80 p-4">
              <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-[#FFF1EC] text-[#E94E24]">
                <Camera className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-bold text-[#13161B]">Nhìn thẳng camera</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#5A6270]">
                Chụp rõ toàn bộ khuôn mặt, tháo kính râm hoặc khẩu trang để AI nhận diện chính xác nhất.
              </p>
            </div>

            <div className="rounded-xl border border-[#E6E4DD] bg-white/80 p-4">
              <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-[#FFF1EC] text-[#E94E24]">
                <Sun className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-bold text-[#13161B]">Ánh sáng rõ ràng</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#5A6270]">
                Tránh ngược nắng gắt. Ảnh xem trước tự nén siêu nhẹ, tiết kiệm dung lượng 4G trên đường chạy.
              </p>
            </div>

            <div className="rounded-xl border border-[#E6E4DD] bg-white/80 p-4">
              <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-[#FFF1EC] text-[#E94E24]">
                <SlidersHorizontal className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-bold text-[#13161B]">Chỉnh độ chính xác</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#5A6270]">
                Nếu thiếu ảnh chụp góc nghiêng hoặc lúc đang chạy nhanh, hãy giảm thanh trượt xuống 0.35 – 0.40.
              </p>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-[#E6E4DD] bg-white/60 py-4 text-center text-xs text-[#5A6270]">
        <span>Ảnh gốc lưu trực tiếp trên Google Drive • Tìm kiếm tức thì trên Cloudflare Edge</span>
        <span className="mx-2 text-[#D5D2C9]">|</span>
        <a href="/admin" className="font-semibold text-[#5A6270] hover:text-[#13161B]">
          Quản trị
        </a>
      </footer>

      <LightboxModal
        results={results}
        currentIndex={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
        onNavigate={(idx) => setLightboxIndex(idx)}
      />
    </div>
  );
}
