import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  BookOpen,
  Camera,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Coffee,
  Download,
  Hash,
  KeyRound,
  Link2,
  Lock,
  Pin,
  ScanFace,
  Search,
  SearchX,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trophy,
} from 'lucide-react';
import { BrandLogo } from './components/BrandLogo';
import { SelfieUploader } from './components/SelfieUploader';
import { PhotoGrid } from './components/PhotoGrid';
import { LightboxModal } from './components/LightboxModal';
import { DonateModal } from './components/DonateModal';
import { SearchStage, SearchStepper } from './components/SearchStepper';
import {
  BatchDownloadBar,
  MAX_SHARE_PHOTOS,
  MAX_ZIP_PHOTOS,
} from './components/BatchDownloadBar';
import { useToast } from './components/ToastProvider';
import {
  AlbumDonateConfig,
  AlbumSummary,
  AlbumsResponse,
  AlbumWatermarkConfig,
  PreparedSelfie,
  SearchErrorResponse,
  SearchResponse,
  SearchResultItem,
  ViewerInfo,
} from './types';
import { prepareSelfieForUpload } from './utils/image';

const DEFAULT_THRESHOLD = 0.45;
const MAX_SEARCH_LIMIT = 500;
const PAGE_SIZE = 40;
const ALBUMS_CACHE_KEY = 'runrooe_albums_cache_v1';
const ALBUMS_CACHE_TTL_MS = 5 * 60 * 1000;
type MobileTab = 'search' | 'albums' | 'guide';
type SortMode = 'score' | 'time_asc' | 'time_desc';

interface CachedAlbumsPayload {
  savedAt: number;
  albums: AlbumSummary[];
  allowAll: boolean;
  allowBib: boolean;
}

function readAlbumsCache(): CachedAlbumsPayload | null {
  try {
    const raw = localStorage.getItem(ALBUMS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedAlbumsPayload;
    if (!parsed || !Array.isArray(parsed.albums) || typeof parsed.savedAt !== 'number') {
      return null;
    }
    if (Date.now() - parsed.savedAt > ALBUMS_CACHE_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeAlbumsCache(payload: CachedAlbumsPayload): void {
  try {
    localStorage.setItem(ALBUMS_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage (chế độ ẩn danh)
  }
}

function getThresholdLabel(val: number): string {
  if (val <= 0.36) return 'Mở rộng (nhiều ảnh hơn)';
  if (val <= 0.5) return 'Cân bằng (khuyên dùng)';
  if (val <= 0.62) return 'Chính xác cao';
  return 'Rất chặt';
}

export default function App() {
  const toast = useToast();
  const initialCache = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    if ((params.get('album') || '').trim()) return null;
    return readAlbumsCache();
  }, []);

  const [albums, setAlbums] = useState<AlbumSummary[]>(() => initialCache?.albums ?? []);
  const [allowAllAlbums, setAllowAllAlbums] = useState<boolean>(
    () => initialCache?.allowAll ?? false
  );
  const [enableBibSearch, setEnableBibSearch] = useState<boolean>(
    () => initialCache?.allowBib ?? false
  );
  const [maintenanceMode, setMaintenanceMode] = useState<boolean>(false);
  const [bibNumber, setBibNumber] = useState<string>('');
  const [albumsLoaded, setAlbumsLoaded] = useState<boolean>(() => Boolean(initialCache));
  const [selectedAlbum, setSelectedAlbum] = useState<string>(() => {
    if (!initialCache) return '';
    if (initialCache.allowAll) return 'all';
    return initialCache.albums[0]?.name || '';
  });
  const [viewer, setViewer] = useState<ViewerInfo | null>(null);
  const [unlockedAlbum, setUnlockedAlbum] = useState<AlbumSummary | null>(null);
  const [accessKey, setAccessKey] = useState<string>('');
  const [passcode, setPasscode] = useState<string>('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkErrorCode, setLinkErrorCode] = useState<string | null>(null);

  const [threshold, setThreshold] = useState<number>(DEFAULT_THRESHOLD);
  const [sortMode, setSortMode] = useState<SortMode>('score');
  const [mobileTab, setMobileTab] = useState<MobileTab>('search');
  const [mobileAlbumPickerOpen, setMobileAlbumPickerOpen] = useState<boolean>(false);
  const [mobilePrecisionOpen, setMobilePrecisionOpen] = useState<boolean>(false);
  const [albumSearchQuery, setAlbumSearchQuery] = useState<string>('');

  const [selfie, setSelfie] = useState<PreparedSelfie | null>(null);
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);
  const [hasMoreServerResults, setHasMoreServerResults] = useState<boolean>(false);
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [searchStage, setSearchStage] = useState<SearchStage>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // Chế độ chọn nhiều ảnh để tải ZIP / Lưu vào Thư viện Ảnh
  const [selectMode, setSelectMode] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [donateModalTarget, setDonateModalTarget] = useState<{
    albumLabel: string;
    donate: AlbumDonateConfig;
  } | null>(null);
  const [showPostDownloadDonateHint, setShowPostDownloadDonateHint] = useState<boolean>(false);

  const donatePromptShownRef = useRef<boolean>(false);
  const lastQueryParamsRef = useRef<{ album: string; threshold: number } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const stageTimerRef = useRef<number | null>(null);

  const isSearching = searchStage !== 'idle';

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const urlAlbum = (params.get('album') || '').trim();
    const urlKey = (params.get('key') || '').trim();
    setAccessKey(urlKey);

    const apiParams = new URLSearchParams();
    if (urlAlbum) apiParams.set('album', urlAlbum);
    if (urlKey) apiParams.set('key', urlKey);
    const endpoint = apiParams.toString() ? `/api/albums?${apiParams.toString()}` : '/api/albums';

    // Làm nóng AI Modal.com âm thầm ngay khi VĐV mở trang (giảm độ trễ cold start)
    fetch('/api/warmup', { method: 'GET' }).catch(() => {});

    fetch(endpoint, { credentials: 'include' })
      .then((res) => (res.ok ? (res.json() as Promise<AlbumsResponse>) : null))
      .then((data) => {
        if (!active || !data) return;
        const baseList = Array.isArray(data.albums) ? data.albums : [];
        const allowAll = Boolean(data.settings?.allow_all_albums);
        const allowBib = Boolean(data.settings?.enable_bib_search);
        const unlocked = data.unlocked_album ?? null;

        setViewer(data.viewer ?? null);
        setUnlockedAlbum(unlocked);
        setLinkError(data.link_error ?? null);
        setLinkErrorCode(data.link_error_code ?? null);
        setAllowAllAlbums(allowAll);
        setEnableBibSearch(allowBib);
        setMaintenanceMode(Boolean(data.settings?.maintenance_mode));

        const mergedList =
          unlocked && !baseList.some((a) => a.name === unlocked.name)
            ? [unlocked, ...baseList]
            : baseList;
        setAlbums(mergedList);

        if (!urlAlbum && !data.viewer && baseList.length > 0) {
          writeAlbumsCache({
            savedAt: Date.now(),
            albums: baseList,
            allowAll,
            allowBib,
          });
        }

        setSelectedAlbum((prev) => {
          if (unlocked) {
            return unlocked.name;
          }
          if (allowAll) {
            return prev || 'all';
          }
          if (prev && prev !== 'all' && mergedList.some((a) => a.name === prev)) {
            return prev;
          }
          return mergedList[0]?.name || '';
        });
      })
      .catch(() => {})
      .finally(() => {
        if (active) setAlbumsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (selfie?.previewUrl) URL.revokeObjectURL(selfie.previewUrl);
    };
  }, [selfie]);

  const clearStageTimer = () => {
    if (stageTimerRef.current !== null) {
      window.clearTimeout(stageTimerRef.current);
      stageTimerRef.current = null;
    }
  };

  const isViewingPasscodeAlbum = Boolean(
    unlockedAlbum &&
      unlockedAlbum.requires_passcode &&
      selectedAlbum === unlockedAlbum.name
  );

  const executeSearch = useCallback(
    async (
      targetSelfie: PreparedSelfie | null,
      targetAlbum: string,
      targetThreshold: number,
      overridePasscode?: string,
      overrideBib?: string
    ) => {
      const cleanBib = enableBibSearch
        ? (overrideBib ?? bibNumber).trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
        : '';

      if (!targetSelfie && !cleanBib) {
        toast.info(
          enableBibSearch
            ? 'Hãy chụp/chọn ảnh selfie hoặc nhập số BIB để tìm kiếm.'
            : 'Hãy chụp hoặc chọn ảnh selfie của bạn.'
        );
        return;
      }

      if (!allowAllAlbums && (!targetAlbum || targetAlbum === 'all')) {
        const msg = 'Vui lòng chọn một giải chạy cụ thể trước khi tìm ảnh.';
        setErrorMessage(msg);
        setResults([]);
        setHasMoreServerResults(false);
        setHasSearched(true);
        toast.error(msg);
        return;
      }

      const activePin = (overridePasscode ?? passcode).trim();
      const needsPin = Boolean(
        unlockedAlbum &&
          unlockedAlbum.requires_passcode &&
          targetAlbum === unlockedAlbum.name
      );
      if (needsPin && !activePin) {
        const msg = 'Giải nội bộ này yêu cầu Mã PIN. Hãy nhập Mã PIN rồi bấm tìm lại.';
        setErrorMessage(msg);
        setResults([]);
        setHasMoreServerResults(false);
        setHasSearched(true);
        toast.error(msg);
        return;
      }

      abortRef.current?.abort();
      clearStageTimer();

      const controller = new AbortController();
      abortRef.current = controller;

      setErrorMessage(null);
      setSearchStage(targetSelfie ? 'embedding' : 'matching');
      if (targetSelfie) {
        stageTimerRef.current = window.setTimeout(() => {
          setSearchStage((curr) => (curr === 'embedding' ? 'matching' : curr));
        }, 1400);
      }

      const formData = new FormData();
      if (targetSelfie) {
        formData.append('image', targetSelfie.file, targetSelfie.file.name);
      }
      if (cleanBib) {
        formData.append('bib', cleanBib);
      }
      formData.append('threshold', String(targetThreshold));
      formData.append('limit', String(MAX_SEARCH_LIMIT));
      if (targetAlbum && targetAlbum !== 'all') {
        formData.append('album', targetAlbum);
      }
      if (unlockedAlbum && targetAlbum === unlockedAlbum.name && accessKey) {
        formData.append('access_key', accessKey);
      }
      if (needsPin && activePin) {
        formData.append('passcode', activePin);
      }

      try {
        const res = await fetch('/api/search', {
          method: 'POST',
          body: formData,
          credentials: 'include',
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
          setVisibleCount(PAGE_SIZE);
          setHasMoreServerResults(false);
          setHasSearched(true);
          toast.error(errMsg);
          return;
        }

        const successData = payload as SearchResponse;
        const list = Array.isArray(successData.results) ? successData.results : [];
        setResults(list);
        setVisibleCount(PAGE_SIZE);
        setHasMoreServerResults(Boolean(successData.has_more));
        setHasSearched(true);
        lastQueryParamsRef.current = { album: targetAlbum, threshold: targetThreshold };

        if (list.length > 0) {
          toast.success(`Tìm thấy ${list.length} ảnh chạy bộ của bạn!`);
        } else {
          toast.info(
            cleanBib && !targetSelfie
              ? `Chưa tìm thấy ảnh nào gắn BIB #${cleanBib}.`
              : `Chưa tìm thấy ảnh khớp ở mức ${targetThreshold.toFixed(2)}.`
          );
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        const msg = 'Không thể kết nối máy chủ tìm kiếm. Hãy kiểm tra kết nối mạng rồi thử lại.';
        setErrorMessage(msg);
        setResults([]);
        setVisibleCount(PAGE_SIZE);
        setHasMoreServerResults(false);
        setHasSearched(true);
        toast.error(msg);
      } finally {
        clearStageTimer();
        setSearchStage('idle');
      }
    },
    [allowAllAlbums, enableBibSearch, bibNumber, unlockedAlbum, accessKey, passcode, toast]
  );

  const handleSelectFile = useCallback(
    async (rawFile: File) => {
      setErrorMessage(null);
      setLightboxIndex(null);
      setSelectMode(false);
      setSelectedIds(new Set());
      setMobileTab('search');
      setSearchStage('compressing');

      const prepared = await prepareSelfieForUpload(rawFile);
      setSelfie(prepared);
      await executeSearch(prepared, selectedAlbum, threshold);
    },
    [executeSearch, selectedAlbum, threshold]
  );

  const handleClearSelfie = useCallback(() => {
    abortRef.current?.abort();
    clearStageTimer();
    setSearchStage('idle');
    setSelfie(null);
    setResults([]);
    setVisibleCount(PAGE_SIZE);
    setHasMoreServerResults(false);
    setHasSearched(false);
    setErrorMessage(null);
    setLightboxIndex(null);
    setSelectMode(false);
    setSelectedIds(new Set());
    lastQueryParamsRef.current = null;
  }, []);

  const albumMetaByName = useMemo(() => {
    const map = new Map<string, AlbumSummary>();
    for (const a of albums) {
      map.set(a.name, a);
    }
    if (unlockedAlbum) {
      map.set(unlockedAlbum.name, unlockedAlbum);
    }
    return map;
  }, [albums, unlockedAlbum]);

  const getAlbumDisplayName = useCallback(
    (albumName: string) => {
      const found = albumMetaByName.get(albumName);
      return found?.display_name || albumName;
    },
    [albumMetaByName]
  );

  const getWatermarkForPhoto = useCallback(
    (item: SearchResultItem): AlbumWatermarkConfig | undefined => {
      const albName = item.album_name || (selectedAlbum !== 'all' ? selectedAlbum : '');
      return albName ? albumMetaByName.get(albName)?.watermark : undefined;
    },
    [albumMetaByName, selectedAlbum]
  );

  const getDonateForPhoto = useCallback(
    (item: SearchResultItem): AlbumDonateConfig | undefined => {
      const albName = item.album_name || (selectedAlbum !== 'all' ? selectedAlbum : '');
      return albName ? albumMetaByName.get(albName)?.donate : undefined;
    },
    [albumMetaByName, selectedAlbum]
  );

  const activeAlbumDonate = useMemo(() => {
    if (selectedAlbum && selectedAlbum !== 'all') {
      const meta = albumMetaByName.get(selectedAlbum);
      if (meta?.donate) {
        return {
          albumLabel: meta.display_name || meta.name,
          donate: meta.donate,
        };
      }
    }
    for (const item of results) {
      if (item.album_name) {
        const meta = albumMetaByName.get(item.album_name);
        if (meta?.donate) {
          return {
            albumLabel: meta.display_name || meta.name,
            donate: meta.donate,
          };
        }
      }
    }
    return null;
  }, [selectedAlbum, albumMetaByName, results]);

  const handleOpenDonateForPhoto = useCallback(
    (item: SearchResultItem) => {
      const albName = item.album_name || (selectedAlbum !== 'all' ? selectedAlbum : '');
      const meta = albName ? albumMetaByName.get(albName) : undefined;
      if (meta?.donate) {
        setDonateModalTarget({
          albumLabel: meta.display_name || meta.name,
          donate: meta.donate,
        });
      }
    },
    [albumMetaByName, selectedAlbum]
  );

  const handleAfterDownload = useCallback(
    (item?: SearchResultItem) => {
      if (donatePromptShownRef.current) return;
      const donate = item ? getDonateForPhoto(item) : activeAlbumDonate?.donate;
      if (!donate || donate.mode === 'header_only') return;
      donatePromptShownRef.current = true;
      setShowPostDownloadDonateHint(true);
    },
    [getDonateForPhoto, activeAlbumDonate]
  );

  const handleSelectAlbum = useCallback(
    (nextAlbum: string, fromMobileTab = false) => {
      setSelectedAlbum(nextAlbum);
      setSelectMode(false);
      setSelectedIds(new Set());
      if (fromMobileTab) {
        setMobileTab('search');
        toast.info(
          nextAlbum === 'all'
            ? 'Đang chọn: Tất cả giải chạy'
            : `Đã chọn giải: ${getAlbumDisplayName(nextAlbum)}`
        );
      }
      if (selfie || (enableBibSearch && bibNumber.trim())) {
        executeSearch(selfie, nextAlbum, threshold);
      }
    },
    [selfie, enableBibSearch, bibNumber, threshold, executeSearch, getAlbumDisplayName, toast]
  );

  const sortedResults = useMemo(() => {
    const copy = [...results];
    if (sortMode === 'time_asc') {
      copy.sort((a, b) => (a.taken_at || '9999').localeCompare(b.taken_at || '9999'));
    } else if (sortMode === 'time_desc') {
      copy.sort((a, b) => (b.taken_at || '').localeCompare(a.taken_at || ''));
    } else {
      const rank = (t?: string) => (t === 'both' ? 2 : t === 'bib' ? 1 : 0);
      copy.sort((a, b) => {
        const diff = rank(b.match_type) - rank(a.match_type);
        if (diff !== 0) return diff;
        return b.score - a.score;
      });
    }
    return copy;
  }, [results, sortMode]);

  const visibleResults = useMemo(
    () => sortedResults.slice(0, visibleCount),
    [sortedResults, visibleCount]
  );

  const handleToggleSelect = useCallback(
    (driveFileId: string) => {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(driveFileId)) {
          next.delete(driveFileId);
          return next;
        }
        if (next.size >= MAX_ZIP_PHOTOS) {
          toast.error(
            `Giới hạn tối đa ${MAX_ZIP_PHOTOS} ảnh gốc cho mỗi lần tải để đảm bảo tốc độ ổn định.`
          );
          return prev;
        }
        next.add(driveFileId);
        return next;
      });
    },
    [toast]
  );

  const handleSelectAllUpToLimit = useCallback(() => {
    const capped = sortedResults.slice(0, MAX_ZIP_PHOTOS).map((r) => r.drive_file_id);
    setSelectedIds(new Set(capped));
    if (sortedResults.length > MAX_ZIP_PHOTOS) {
      toast.info(
        `Đã tự động chọn tối đa ${MAX_ZIP_PHOTOS}/${sortedResults.length} ảnh đầu tiên. Sau khi tải xong bạn có thể chọn tiếp các ảnh còn lại.`
      );
    }
  }, [sortedResults, toast]);

  const handleExitSelectMode = useCallback(() => {
    setSelectMode(false);
    setSelectedIds(new Set());
  }, []);

  const orderedSelectedIds = useMemo(
    () =>
      sortedResults
        .filter((r) => selectedIds.has(r.drive_file_id))
        .map((r) => r.drive_file_id),
    [sortedResults, selectedIds]
  );

  const hasPendingThresholdChange = Boolean(
    selfie &&
      lastQueryParamsRef.current &&
      lastQueryParamsRef.current.threshold !== threshold
  );

  const totalPhotos = useMemo(
    () => albums.reduce((sum, a) => sum + (a.photo_count || 0), 0),
    [albums]
  );

  const formatAlbumCount = useCallback((alb: AlbumSummary, compact = false): string => {
    if (typeof alb.photo_count === 'number' && alb.photo_count > 0) {
      return `${alb.photo_count.toLocaleString('vi-VN')} ảnh`;
    }
    const fallbackFaces = alb.face_count ?? alb.count;
    if (typeof fallbackFaces === 'number' && fallbackFaces > 0) {
      return compact
        ? `${fallbackFaces.toLocaleString('vi-VN')} mặt`
        : `${fallbackFaces.toLocaleString('vi-VN')} khuôn mặt`;
    }
    return '';
  }, []);

  const selectedAlbumLabel =
    selectedAlbum === 'all'
      ? 'Tất cả giải chạy'
      : selectedAlbum
        ? getAlbumDisplayName(selectedAlbum)
        : albumsLoaded
          ? 'Chọn giải chạy'
          : 'Đang tải giải...';

  const renderBibSearchBox = () => {
    if (!enableBibSearch) return null;
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          executeSearch(selfie, selectedAlbum, threshold, undefined, bibNumber);
        }}
        className="space-y-1.5 rounded-2xl border border-[#E8E6DF] bg-[#FAF9F6] p-3"
      >
        <label className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-[#5A6270]">
          <Hash className="h-3.5 w-3.5 text-[#E94E24]" />
          <span>Tìm thêm bằng Số BIB</span>
        </label>
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            maxLength={12}
            value={bibNumber}
            onChange={(e) => setBibNumber(e.target.value.toUpperCase())}
            placeholder="VD: 1234 hoặc A0888"
            className="min-w-0 flex-1 rounded-xl border border-[#E8E6DF] bg-white px-3 py-2 text-xs font-bold uppercase tracking-wide text-[#111418] focus:border-[#E94E24] focus:outline-none"
          />
          <button
            type="submit"
            disabled={isSearching || (!bibNumber.trim() && !selfie)}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-[#111418] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#262B33] disabled:opacity-45"
          >
            <Search className="h-3.5 w-3.5" />
            <span>Tìm</span>
          </button>
        </div>
        <p className="text-[10px] leading-snug text-[#5A6270]">
          Tìm riêng theo số BIB hoặc kết hợp cùng ảnh selfie để không sót ảnh đeo kính/ngược sáng.
        </p>
      </form>
    );
  };

  // Khối chọn giải chạy + thanh trượt độ chính xác dùng chung
  const renderThresholdControl = () => (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-[#5A6270]">
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#E94E24]" />
          Độ chính xác
        </span>
        <span className="rounded-md bg-[#FFF1EC] px-2 py-0.5 text-xs font-bold tabular-nums text-[#CC3D16]">
          {threshold.toFixed(2)}
        </span>
      </div>

      <input
        type="range"
        min={0.3}
        max={0.75}
        step={0.05}
        value={threshold}
        onChange={(e) => setThreshold(Number(e.target.value))}
        aria-label="Thanh trượt độ chính xác"
        className="threshold-slider w-full"
      />

      <div className="flex items-center justify-between text-[11px] text-[#5A6270]">
        <span>0.30</span>
        <span className="font-semibold text-[#111418]">{getThresholdLabel(threshold)}</span>
        <span>0.75</span>
      </div>

      {hasPendingThresholdChange && (
        <button
          type="button"
          disabled={isSearching}
          onClick={() => selfie && executeSearch(selfie, selectedAlbum, threshold)}
          className="mt-1 w-full cursor-pointer rounded-xl bg-[#111418] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#262B33] disabled:opacity-60"
        >
          Áp dụng mức {threshold.toFixed(2)} &amp; tìm lại
        </button>
      )}
    </div>
  );

  const renderAccessBanner = () => (
    <>
      {linkError && (
        <div
          role="alert"
          className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 p-4 text-xs text-amber-950"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div className="space-y-0.5">
              <p className="font-extrabold">Không thể mở giải từ đường dẫn</p>
              <p className="leading-relaxed text-amber-900">{linkError}</p>
            </div>
          </div>
          {linkErrorCode === 'AUTH_REQUIRED' && (
            <a
              href="/admin"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#111418] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#262B33]"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Đăng nhập nội bộ</span>
            </a>
          )}
        </div>
      )}

      {unlockedAlbum &&
        unlockedAlbum.visibility === 'unlisted' &&
        selectedAlbum === unlockedAlbum.name && (
          <div className="rounded-2xl border border-[#E94E24]/30 bg-[#FFF8F5] p-4 shadow-[0_1px_2px_rgba(17,20,24,0.03)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF1EC] px-2.5 py-0.5 text-[11px] font-extrabold text-[#CC3D16]">
                  <Link2 className="h-3 w-3" />
                  Giải nội bộ (Link riêng)
                </span>
                <span className="text-xs font-extrabold text-[#111418]">
                  {unlockedAlbum.name}
                </span>
              </div>
              {isViewingPasscodeAlbum && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                  <KeyRound className="h-3 w-3" />
                  Yêu cầu Mã PIN
                </span>
              )}
            </div>

            {isViewingPasscodeAlbum && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (selfie) {
                    executeSearch(selfie, selectedAlbum, threshold, passcode);
                  } else {
                    toast.info('Đã lưu Mã PIN — hãy chụp hoặc chọn ảnh selfie để tìm kiếm.');
                  }
                }}
                className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center"
              >
                <div className="relative flex-1">
                  <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#5A6270]" />
                  <input
                    type="password"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Nhập Mã PIN / mật khẩu giải để mở khóa tìm ảnh..."
                    className="w-full rounded-xl border border-[#E8E6DF] bg-white py-2 pr-3 pl-9 text-xs font-semibold text-[#111418] focus:border-[#E94E24] focus:outline-none"
                  />
                </div>
                {selfie && (
                  <button
                    type="submit"
                    disabled={isSearching || !passcode.trim()}
                    className="cursor-pointer rounded-xl bg-[#E94E24] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#CC3D16] disabled:opacity-50"
                  >
                    Xác nhận &amp; tìm ảnh
                  </button>
                )}
              </form>
            )}
          </div>
        )}

      {viewer && albums.some((a) => a.visibility === 'private') && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E8E6DF] bg-white px-3.5 py-2 text-[11px] text-[#5A6270]">
          <span className="flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-[#E94E24]" />
            <span>
              Đang đăng nhập nội bộ <strong className="text-[#111418]">@{viewer.username}</strong>{' '}
              — hiển thị thêm các giải Riêng tư của bạn.
            </span>
          </span>
          <a href="/admin" className="shrink-0 font-bold text-[#E94E24] hover:underline">
            Quản trị →
          </a>
        </div>
      )}
    </>
  );

  // Nội dung khu vực kết quả ảnh (dùng chung Desktop Right + Mobile Tab Tìm ảnh)
  const renderGalleryContent = () => (
    <div className={`space-y-4 ${selectMode ? 'pb-36 lg:pb-28' : ''}`}>
      {renderAccessBanner()}
      <SearchStepper stage={searchStage} />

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

      {isSearching && <PhotoGrid results={[]} isSearching={true} onSelectPhoto={() => {}} />}

      {!isSearching && hasSearched && !errorMessage && (
        <section aria-label="Kết quả ảnh chạy bộ" className="space-y-3.5">
          {/* Toolbar kết quả + Chọn nhiều ảnh + Sắp xếp */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#E8E6DF] bg-white px-4 py-3 shadow-[0_1px_2px_rgba(17,20,24,0.03)]">
            <div>
              <h2 className="text-sm font-extrabold text-[#111418] sm:text-base">
                {sortedResults.length > 0 ? (
                  <>
                    Tìm thấy{' '}
                    <span className="tabular-nums text-[#E94E24]">{sortedResults.length}</span>{' '}
                    ảnh chạy bộ của bạn
                  </>
                ) : (
                  'Chưa tìm thấy ảnh khớp'
                )}
              </h2>
              <p className="text-[11px] text-[#5A6270]">
                Giải: <strong className="text-[#111418]">{selectedAlbumLabel}</strong> • Mức{' '}
                <span className="tabular-nums">{threshold.toFixed(2)}</span>
                {sortedResults.length > visibleResults.length && (
                  <>
                    {' '}
                    • Đang hiển thị{' '}
                    <strong className="tabular-nums text-[#111418]">
                      {visibleResults.length}/{sortedResults.length}
                    </strong>
                  </>
                )}
                {hasMoreServerResults && (
                  <> • (Đạt trần {MAX_SEARCH_LIMIT} ảnh khớp nhất)</>
                )}
              </p>
            </div>

            {sortedResults.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {activeAlbumDonate && (
                  <button
                    type="button"
                    onClick={() => setDonateModalTarget(activeAlbumDonate)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 transition hover:bg-amber-100"
                  >
                    <Coffee className="h-3.5 w-3.5 text-amber-700" />
                    <span>Mời cà phê</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (selectMode) {
                      handleExitSelectMode();
                    } else {
                      setSelectMode(true);
                    }
                  }}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    selectMode
                      ? 'bg-[#111418] text-white'
                      : 'border border-[#E94E24]/35 bg-[#FFF1EC] text-[#CC3D16] hover:bg-[#E94E24] hover:text-white'
                  }`}
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                  <span>{selectMode ? 'Hủy chọn' : 'Chọn nhiều ảnh'}</span>
                </button>

                {sortedResults.length > 1 && (
                  <div className="flex items-center gap-1.5">
                    <ArrowUpDown className="h-3.5 w-3.5 text-[#5A6270]" />
                    <select
                      aria-label="Sắp xếp kết quả"
                      value={sortMode}
                      onChange={(e) => {
                        setSortMode(e.target.value as SortMode);
                        setVisibleCount(PAGE_SIZE);
                      }}
                      className="cursor-pointer rounded-lg border border-[#E8E6DF] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-semibold text-[#111418] focus:border-[#E94E24] focus:outline-none"
                    >
                      <option value="score">Độ khớp cao nhất</option>
                      <option value="time_asc">Thời gian: Sớm → Muộn</option>
                      <option value="time_desc">Thời gian: Mới nhất</option>
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Gợi ý nhẹ Mời cà phê sau khi VĐV tải ảnh lần đầu (không chặn luồng tải) */}
          {showPostDownloadDonateHint && activeAlbumDonate && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-200 bg-gradient-to-r from-[#FFF8EB] to-[#FFF4EE] px-4 py-3 text-xs text-[#111418]">
              <div className="flex items-center gap-2">
                <Coffee className="h-4 w-4 shrink-0 text-[#E94E24]" />
                <span>
                  Thích ảnh đẹp từ giải <strong>{activeAlbumDonate.albumLabel}</strong>? Mời ekip
                  nhiếp ảnh gia một ly cà phê tiếp sức nhé!
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDonateModalTarget(activeAlbumDonate);
                    setShowPostDownloadDonateHint(false);
                  }}
                  className="cursor-pointer rounded-lg bg-[#E94E24] px-3 py-1.5 text-[11px] font-extrabold text-white transition hover:bg-[#CC3D16]"
                >
                  Mở mã VietQR
                </button>
                <button
                  type="button"
                  onClick={() => setShowPostDownloadDonateHint(false)}
                  className="cursor-pointer rounded-lg border border-[#E8E6DF] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#5A6270] hover:bg-[#F8F7F4]"
                >
                  Để sau
                </button>
              </div>
            </div>
          )}

          {/* Cảnh báo giới hạn số lượng ảnh tải tối đa khi bật chế độ Chọn nhiều */}
          {selectMode && sortedResults.length > 0 && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-950">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <p className="leading-relaxed">
                <strong>Lưu ý giới hạn tải:</strong> Chạm vào từng ảnh để chọn. Tải file{' '}
                <strong>ZIP</strong> tối đa <strong>{MAX_ZIP_PHOTOS} ảnh gốc/lần</strong> (~120 MB
                để đảm bảo tải ổn định); tính năng{' '}
                <strong>Lưu thẳng vào Thư viện Ảnh</strong> trên điện thoại hỗ trợ tối đa{' '}
                <strong>{MAX_SHARE_PHOTOS} ảnh/lần</strong>.
              </p>
            </div>
          )}

          {sortedResults.length > 0 ? (
            <>
              <PhotoGrid
                results={visibleResults}
                isSearching={false}
                selectMode={selectMode}
                selectedIds={selectedIds}
                accessKey={accessKey}
                getWatermark={getWatermarkForPhoto}
                onToggleSelect={handleToggleSelect}
                onSelectPhoto={(idx) => setLightboxIndex(idx)}
                onAfterDownload={handleAfterDownload}
              />

              {visibleCount < sortedResults.length && (
                <div className="flex flex-col items-center justify-between gap-2.5 rounded-2xl border border-[#E8E6DF] bg-white px-4 py-3.5 sm:flex-row">
                  <p className="text-xs text-[#5A6270]">
                    Đang hiển thị{' '}
                    <strong className="tabular-nums text-[#111418]">{visibleResults.length}</strong>{' '}
                    / <strong className="tabular-nums text-[#111418]">{sortedResults.length}</strong>{' '}
                    ảnh (còn{' '}
                    <span className="tabular-nums font-semibold text-[#E94E24]">
                      {sortedResults.length - visibleResults.length}
                    </span>{' '}
                    ảnh)
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, sortedResults.length))
                      }
                      className="cursor-pointer rounded-xl bg-[#E94E24] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#CC3D16]"
                    >
                      Xem thêm{' '}
                      {Math.min(PAGE_SIZE, sortedResults.length - visibleResults.length)} ảnh
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisibleCount(sortedResults.length)}
                      className="cursor-pointer rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3.5 py-2 text-xs font-bold text-[#111418] transition hover:bg-[#F1EFE9]"
                    >
                      Hiển thị tất cả ({sortedResults.length})
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="rounded-2xl border border-[#E8E6DF] bg-white px-5 py-12 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#F8F7F4] text-[#5A6270]">
                <SearchX className="h-6 w-6" />
              </div>
              <p className="text-base font-extrabold text-[#111418]">
                Không tìm thấy ảnh khớp ở mức {threshold.toFixed(2)}
              </p>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#5A6270] sm:text-sm">
                Hãy thử kéo độ chính xác xuống khoảng{' '}
                <strong className="text-[#111418]">0.35 – 0.40</strong> hoặc chụp lại một tấm
                selfie nhìn thẳng, tháo kính râm.
              </p>
              {threshold > 0.35 && selfie && (
                <button
                  type="button"
                  onClick={() => {
                    const relaxed = 0.35;
                    setThreshold(relaxed);
                    executeSearch(selfie, selectedAlbum, relaxed);
                  }}
                  className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#111418] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#262B33]"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>Tìm lại với độ chính xác 0.35</span>
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {/* Trạng thái chào mừng khi chưa tìm kiếm */}
      {!hasSearched && !isSearching && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#E8E6DF] bg-white p-5 shadow-[0_1px_3px_rgba(17,20,24,0.04)] sm:p-7">
            <div className="max-w-xl space-y-2">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#E94E24]">
                RunROOE • Tìm ảnh chạy bộ AI
              </p>
              <h2 className="text-2xl font-extrabold tracking-tight text-[#111418] sm:text-3xl">
                Chụp 1 tấm selfie, nhận ngay toàn bộ khoảnh khắc về đích
              </h2>
              <p className="text-sm leading-relaxed text-[#5A6270]">
                Hệ thống tự động nhận diện khuôn mặt trong kho ảnh giải chạy và trả link tải ảnh gốc
                chất lượng cao trực tiếp từ Google Drive — hoàn toàn miễn phí, không cần đăng nhập.
              </p>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] p-3.5">
                <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-[#FFF1EC] text-[#E94E24]">
                  <Camera className="h-4 w-4" />
                </div>
                <p className="text-xs font-extrabold text-[#111418]">1. Chụp rõ mặt</p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#5A6270]">
                  Nhìn thẳng camera, tháo kính râm hoặc khẩu trang để AI nhận diện chuẩn nhất.
                </p>
              </div>

              <div className="rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] p-3.5">
                <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-[#FFF1EC] text-[#E94E24]">
                  <Sparkles className="h-4 w-4" />
                </div>
                <p className="text-xs font-extrabold text-[#111418]">2. Lọc trong 3 giây</p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#5A6270]">
                  Ảnh selfie tự nén siêu nhẹ để xử lý nhanh và không hề bị lưu lại trên máy chủ.
                </p>
              </div>

              <div className="rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] p-3.5">
                <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-[#FFF1EC] text-[#E94E24]">
                  <Download className="h-4 w-4" />
                </div>
                <p className="text-xs font-extrabold text-[#111418]">3. Tải ảnh gốc Full HD</p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#5A6270]">
                  Bấm vào ảnh để phóng to kiểm tra và tải bản gốc nguyên chất lượng từ Google Drive.
                </p>
              </div>
            </div>
          </div>

          {/* Danh sách nhanh giải chạy (cả Mobile & Desktop) */}
          {albums.length > 0 && (
            <div className="rounded-2xl border border-[#E8E6DF] bg-white p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#111418]">
                  <Trophy className="h-4 w-4 text-[#E94E24]" />
                  <span>Các giải chạy đã sẵn sàng ({albums.length})</span>
                </h3>
                {totalPhotos > 0 && (
                  <span className="text-xs font-semibold tabular-nums text-[#5A6270]">
                    Tổng {totalPhotos.toLocaleString('vi-VN')} ảnh
                  </span>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {albums.map((alb) => {
                  const active = selectedAlbum === alb.name;
                  const countText = formatAlbumCount(alb);
                  return (
                    <button
                      key={alb.name}
                      type="button"
                      onClick={() => handleSelectAlbum(alb.name)}
                      className={`group flex cursor-pointer flex-col overflow-hidden rounded-2xl border text-left transition ${
                        active
                          ? 'border-[#E94E24] bg-[#FFF1EC]/60 ring-1 ring-[#E94E24]/30'
                          : 'border-[#E8E6DF] bg-[#FAF9F6] hover:border-[#D5D2C9] hover:bg-white'
                      }`}
                    >
                      {alb.cover_image_url && (
                        <div className="aspect-[16/9] w-full overflow-hidden bg-[#EFECE4]">
                          <img
                            src={alb.cover_image_url}
                            alt={alb.display_name || alb.name}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                          />
                        </div>
                      )}
                      <div className="flex w-full items-center justify-between gap-2 p-3.5">
                        <div className="min-w-0">
                          <p className="flex items-center gap-1 truncate text-xs font-extrabold text-[#111418]">
                            {alb.is_pinned && <Pin className="h-3 w-3 shrink-0 text-[#E94E24]" />}
                            <span className="truncate">{alb.display_name || alb.name}</span>
                          </p>
                          <p className="mt-0.5 text-[11px] tabular-nums text-[#5A6270]">
                            {alb.event_date ? `${alb.event_date}${countText ? ' • ' : ''}` : ''}
                            {countText}
                          </p>
                        </div>
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                            active
                              ? 'bg-[#E94E24] text-white'
                              : 'bg-white text-[#5A6270] border border-[#E8E6DF]'
                          }`}
                        >
                          {active ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );

  const selectedAlbumMeta =
    selectedAlbum && selectedAlbum !== 'all' ? albumMetaByName.get(selectedAlbum) : undefined;
  const filteredSidebarAlbums = useMemo(() => {
    const q = albumSearchQuery.trim().toLowerCase();
    if (!q) return albums;
    return albums.filter((a) =>
      `${a.display_name || ''} ${a.name} ${a.event_date || ''}`.toLowerCase().includes(q)
    );
  }, [albums, albumSearchQuery]);

  if (maintenanceMode && !viewer) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[#F8F7F4] px-4 py-12 text-[#111418]">
        <div className="w-full max-w-md rounded-3xl border border-[#E8E6DF] bg-white p-7 text-center shadow-[0_12px_36px_rgba(17,20,24,0.06)]">
          <div className="mx-auto mb-4 flex justify-center">
            <BrandLogo subtitle="Tìm ảnh chạy bộ miễn phí" />
          </div>
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-extrabold text-[#111418]">
            Hệ thống đang bảo trì nâng cấp
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#5A6270]">
            RunROOE đang tạm bảo trì để nâng cấp tốc độ tìm ảnh và bổ sung giải chạy mới. Vui lòng
            quay lại sau ít phút!
          </p>
          <div className="mt-6 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full cursor-pointer rounded-xl bg-[#E94E24] px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-[#CC3D16]"
            >
              Tải lại trang
            </button>
            <a
              href="/admin"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-4 py-2.5 text-xs font-bold text-[#5A6270] hover:text-[#111418]"
            >
              <Shield className="h-3.5 w-3.5" />
              <span>Đăng nhập Quản trị / Nhiếp ảnh gia</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[#F8F7F4] text-[#111418]">
      {/* ================= DESKTOP SHELL (Fixed Left Sidebar + Right Gallery) ================= */}
      <div className="hidden lg:flex lg:min-h-dvh">
        <aside className="sticky top-0 flex h-dvh w-[348px] shrink-0 flex-col border-r border-[#E8E6DF] bg-white">
          <div className="flex h-16 items-center justify-between border-b border-[#E8E6DF] px-5">
            <a href="/" className="focus:outline-none">
              <BrandLogo subtitle="Tìm ảnh chạy bộ miễn phí" />
            </a>
            {albums.length > 0 && (
              <span className="rounded-full bg-[#F8F7F4] px-2.5 py-1 text-[11px] font-bold tabular-nums text-[#111418]">
                {albums.length} giải
              </span>
            )}
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
            <SelfieUploader
              selfie={selfie}
              isSearching={isSearching}
              compact={true}
              onSelectFile={handleSelectFile}
              onClear={handleClearSelfie}
              onRetrySearch={() =>
                (selfie || bibNumber.trim()) && executeSearch(selfie, selectedAlbum, threshold)
              }
            />

            {renderBibSearchBox()}

            {/* Chọn giải chạy trên Desktop Sidebar */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-[#5A6270]">
                  <Trophy className="h-3.5 w-3.5 text-[#E94E24]" />
                  <span>Giải chạy / Album</span>
                </p>
                {albums.length > 0 && (
                  <span className="text-[11px] font-semibold tabular-nums text-[#5A6270]">
                    {albums.length} giải
                  </span>
                )}
              </div>

              {albums.length >= 6 && (
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#5A6270]" />
                  <input
                    type="text"
                    value={albumSearchQuery}
                    onChange={(e) => setAlbumSearchQuery(e.target.value)}
                    placeholder="Tìm nhanh tên giải..."
                    className="w-full rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] py-1.5 pr-3 pl-8 text-xs text-[#111418] focus:border-[#E94E24] focus:bg-white focus:outline-none"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                {!albumsLoaded && albums.length === 0 ? (
                  <>
                    {[0, 1, 2].map((i) => (
                      <div
                        key={i}
                        className="flex items-center gap-2.5 rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] p-2.5"
                      >
                        <div className="skeleton-shimmer h-9 w-12 shrink-0 rounded-lg" />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="skeleton-shimmer h-3 w-3/4 rounded" />
                          <div className="skeleton-shimmer h-2.5 w-1/3 rounded" />
                        </div>
                      </div>
                    ))}
                  </>
                ) : (
                  <>
                    {allowAllAlbums && (
                      <button
                        type="button"
                        onClick={() => handleSelectAlbum('all')}
                        className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs font-bold transition ${
                          selectedAlbum === 'all'
                            ? 'bg-[#111418] text-white'
                            : 'border border-[#E8E6DF] bg-[#FAF9F6] text-[#111418] hover:bg-[#F1EFE9]'
                        }`}
                      >
                        <span>Tất cả giải chạy</span>
                        {totalPhotos > 0 && (
                          <span
                            className={`tabular-nums text-[11px] ${
                              selectedAlbum === 'all' ? 'text-neutral-300' : 'text-[#5A6270]'
                            }`}
                          >
                            {totalPhotos.toLocaleString('vi-VN')} ảnh
                          </span>
                        )}
                      </button>
                    )}

                    {filteredSidebarAlbums.map((alb) => {
                      const isActive = selectedAlbum === alb.name;
                      return (
                        <button
                          key={alb.name}
                          type="button"
                          onClick={() => handleSelectAlbum(alb.name)}
                          className={`flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition ${
                            isActive
                              ? 'bg-[#FFF1EC] font-bold text-[#CC3D16] ring-1 ring-[#E94E24]/40'
                              : 'border border-[#E8E6DF] bg-white text-[#111418] hover:bg-[#FAF9F6]'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            {alb.cover_image_url && (
                              <img
                                src={alb.cover_image_url}
                                alt={alb.display_name || alb.name}
                                referrerPolicy="no-referrer"
                                loading="lazy"
                                className="h-9 w-12 shrink-0 rounded-lg border border-[#E8E6DF] object-cover"
                              />
                            )}
                            <span className="min-w-0">
                              <span className="flex min-w-0 items-center gap-1.5">
                                {alb.is_pinned && (
                                  <Pin className="h-3 w-3 shrink-0 text-[#E94E24]" />
                                )}
                                {alb.visibility === 'private' && (
                                  <Lock className="h-3.5 w-3.5 shrink-0 text-[#5A6270]" />
                                )}
                                {alb.visibility === 'unlisted' && (
                                  <Link2 className="h-3.5 w-3.5 shrink-0 text-[#E94E24]" />
                                )}
                                <span className="truncate">{alb.display_name || alb.name}</span>
                              </span>
                              {alb.event_date && (
                                <span className="block text-[10px] font-normal tabular-nums text-[#5A6270]">
                                  {alb.event_date}
                                </span>
                              )}
                            </span>
                          </span>
                          {formatAlbumCount(alb, true) && (
                            <span className="shrink-0 text-[11px] tabular-nums text-[#5A6270]">
                              {formatAlbumCount(alb, true)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </>
                )}
              </div>
            </div>

            <div className="border-t border-[#E8E6DF] pt-4">{renderThresholdControl()}</div>
          </div>

          <div className="flex items-center justify-between border-t border-[#E8E6DF] bg-[#FAF9F6] px-5 py-3 text-[11px] text-[#5A6270]">
            <a
              href="mailto:lienhe@1a.com.vn"
              className="hover:text-[#111418] hover:underline"
            >
              lienhe@1a.com.vn
            </a>
            <a
              href="/admin"
              className="inline-flex items-center gap-1 font-bold text-[#111418] hover:text-[#E94E24]"
            >
              <Shield className="h-3.5 w-3.5" />
              <span>Quản trị</span>
            </a>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-6 py-6 xl:px-8">{renderGalleryContent()}</main>
      </div>

      {/* ================= MOBILE SHELL (Top Bar + Card Content + 3-Tab Bottom Nav) ================= */}
      <div className="flex min-h-dvh flex-col lg:hidden">
        <header className="sticky top-0 z-30 border-b border-[#E8E6DF] bg-[#F8F7F4]/92 backdrop-blur-md">
          <div className="flex h-14 items-center justify-between gap-2 px-4">
            <a href="/" className="focus:outline-none">
              <BrandLogo size="sm" subtitle="Tìm ảnh chạy bộ" />
            </a>
            <button
              type="button"
              onClick={() => setMobileTab('albums')}
              className="inline-flex max-w-[180px] cursor-pointer items-center gap-1.5 rounded-full border border-[#E8E6DF] bg-white px-3 py-1.5 text-[11px] font-bold text-[#111418] shadow-[0_1px_2px_rgba(17,20,24,0.03)]"
            >
              <Trophy className="h-3.5 w-3.5 shrink-0 text-[#E94E24]" />
              <span className="truncate">
                {albumsLoaded || albums.length > 0 ? selectedAlbumLabel : 'Đang tải...'}
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#5A6270]" />
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 pt-4 pb-24">
          {mobileTab === 'search' && (
            <div className="space-y-3.5">
              {/* Bước 1 trên Mobile: Chọn Giải chạy / Album rõ ràng ngay đầu trang */}
              <div className="overflow-hidden rounded-2xl border border-[#E8E6DF] bg-white shadow-[0_1px_3px_rgba(17,20,24,0.04)]">
                <div className="flex items-center justify-between border-b border-[#F1EFE9] bg-[#FAF9F6] px-3.5 py-2">
                  <span className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-[#5A6270]">
                    <Trophy className="h-3.5 w-3.5 text-[#E94E24]" />
                    <span>Giải chạy / Album</span>
                  </span>
                  {albums.length > 0 && (
                    <span className="text-[11px] font-semibold tabular-nums text-[#5A6270]">
                      {albums.length} giải
                    </span>
                  )}
                </div>

                {!albumsLoaded && albums.length === 0 ? (
                  <div className="flex items-center gap-3 p-3.5">
                    <div className="skeleton-shimmer h-11 w-14 shrink-0 rounded-xl" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="skeleton-shimmer h-3.5 w-2/3 rounded" />
                      <div className="skeleton-shimmer h-2.5 w-1/3 rounded" />
                    </div>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setMobileAlbumPickerOpen((o) => !o)}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 p-3.5 text-left transition hover:bg-[#FAF9F6]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {selectedAlbumMeta?.cover_image_url ? (
                          <img
                            src={selectedAlbumMeta.cover_image_url}
                            alt={selectedAlbumLabel}
                            referrerPolicy="no-referrer"
                            className="h-11 w-14 shrink-0 rounded-xl border border-[#E8E6DF] object-cover"
                          />
                        ) : (
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FFF1EC] text-[#E94E24]">
                            <Trophy className="h-5 w-5" />
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-extrabold text-[#111418]">
                            {selectedAlbumLabel}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] tabular-nums text-[#5A6270]">
                            {selectedAlbum === 'all'
                              ? `${albums.length} giải${totalPhotos > 0 ? ` • ${totalPhotos.toLocaleString('vi-VN')} ảnh` : ''}`
                              : selectedAlbumMeta
                                ? [
                                    selectedAlbumMeta.event_date,
                                    formatAlbumCount(selectedAlbumMeta),
                                  ]
                                    .filter(Boolean)
                                    .join(' • ') || 'Đã sẵn sàng tìm ảnh'
                                : 'Chạm để chọn giải chạy'}
                          </p>
                        </div>
                      </div>

                      <span className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#E94E24]/30 bg-[#FFF1EC] px-2.5 py-1.5 text-[11px] font-bold text-[#CC3D16]">
                        <span>Đổi giải</span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 transition-transform ${
                            mobileAlbumPickerOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </span>
                    </button>

                    {mobileAlbumPickerOpen && (
                      <div className="space-y-1.5 border-t border-[#E8E6DF] bg-[#FAF9F6] p-3">
                        {albums.length >= 6 && (
                          <div className="relative mb-2">
                            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#5A6270]" />
                            <input
                              type="text"
                              value={albumSearchQuery}
                              onChange={(e) => setAlbumSearchQuery(e.target.value)}
                              placeholder="Tìm nhanh tên giải..."
                              className="w-full rounded-xl border border-[#E8E6DF] bg-white py-2 pr-3 pl-8 text-xs text-[#111418] focus:border-[#E94E24] focus:outline-none"
                            />
                          </div>
                        )}

                        {allowAllAlbums && (
                          <button
                            type="button"
                            onClick={() => {
                              handleSelectAlbum('all');
                              setMobileAlbumPickerOpen(false);
                            }}
                            className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs font-bold transition ${
                              selectedAlbum === 'all'
                                ? 'bg-[#111418] text-white'
                                : 'border border-[#E8E6DF] bg-white text-[#111418]'
                            }`}
                          >
                            <span>Tất cả giải chạy</span>
                            {totalPhotos > 0 && (
                              <span
                                className={`tabular-nums text-[11px] ${
                                  selectedAlbum === 'all' ? 'text-neutral-300' : 'text-[#5A6270]'
                                }`}
                              >
                                {totalPhotos.toLocaleString('vi-VN')} ảnh
                              </span>
                            )}
                          </button>
                        )}

                        <div className="max-h-72 space-y-1.5 overflow-y-auto">
                          {filteredSidebarAlbums.map((alb) => {
                            const isActive = selectedAlbum === alb.name;
                            const countText = formatAlbumCount(alb, true);
                            return (
                              <button
                                key={alb.name}
                                type="button"
                                onClick={() => {
                                  handleSelectAlbum(alb.name);
                                  setMobileAlbumPickerOpen(false);
                                }}
                                className={`flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                                  isActive
                                    ? 'border-[#E94E24] bg-[#FFF1EC] font-bold text-[#CC3D16]'
                                    : 'border-[#E8E6DF] bg-white font-semibold text-[#111418]'
                                }`}
                              >
                                <span className="flex min-w-0 items-center gap-2.5">
                                  {alb.cover_image_url && (
                                    <img
                                      src={alb.cover_image_url}
                                      alt={alb.display_name || alb.name}
                                      referrerPolicy="no-referrer"
                                      loading="lazy"
                                      className="h-9 w-12 shrink-0 rounded-lg border border-[#E8E6DF] object-cover"
                                    />
                                  )}
                                  <span className="min-w-0">
                                    <span className="flex items-center gap-1 truncate">
                                      {alb.is_pinned && (
                                        <Pin className="h-3 w-3 shrink-0 text-[#E94E24]" />
                                      )}
                                      <span className="truncate">
                                        {alb.display_name || alb.name}
                                      </span>
                                    </span>
                                    {alb.event_date && (
                                      <span className="block text-[10px] font-normal tabular-nums text-[#5A6270]">
                                        {alb.event_date}
                                      </span>
                                    )}
                                  </span>
                                </span>
                                {countText && (
                                  <span className="shrink-0 text-[11px] tabular-nums text-[#5A6270]">
                                    {countText}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              <SelfieUploader
                selfie={selfie}
                isSearching={isSearching}
                onSelectFile={handleSelectFile}
                onClear={handleClearSelfie}
                onRetrySearch={() =>
                  (selfie || bibNumber.trim()) && executeSearch(selfie, selectedAlbum, threshold)
                }
              />

              {renderBibSearchBox()}

              {/* Tùy chỉnh Độ chính xác nhận diện (tách riêng, rõ ràng, không còn ghi "Bộ lọc") */}
              <div className="rounded-2xl border border-[#E8E6DF] bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(17,20,24,0.03)]">
                <button
                  type="button"
                  onClick={() => setMobilePrecisionOpen((o) => !o)}
                  className="flex w-full cursor-pointer items-center justify-between text-xs font-bold text-[#111418]"
                >
                  <span className="flex items-center gap-2">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[#E94E24]" />
                    <span>Độ chính xác nhận diện</span>
                    <span className="rounded bg-[#FFF1EC] px-1.5 py-0.5 text-[11px] tabular-nums text-[#CC3D16]">
                      {threshold.toFixed(2)}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5A6270]">
                    <span>Tùy chỉnh</span>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${
                        mobilePrecisionOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </span>
                </button>

                {mobilePrecisionOpen && (
                  <div className="mt-3 border-t border-[#E8E6DF] pt-3">
                    {renderThresholdControl()}
                  </div>
                )}
              </div>

              {renderGalleryContent()}
            </div>
          )}

          {mobileTab === 'albums' && (
            <div className="space-y-3">
              <div>
                <h1 className="text-lg font-extrabold text-[#111418]">Chọn giải chạy / Album</h1>
                <p className="text-xs text-[#5A6270]">
                  {allowAllAlbums
                    ? 'Chọn một giải chạy để lọc nhanh hơn hoặc chọn "Tất cả giải chạy".'
                    : 'Chọn giải chạy bạn đã tham gia để tìm toàn bộ ảnh của mình.'}
                </p>
              </div>

              {allowAllAlbums && (
                <button
                  type="button"
                  onClick={() => handleSelectAlbum('all', true)}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-2xl border p-4 text-left transition ${
                    selectedAlbum === 'all'
                      ? 'border-[#111418] bg-[#111418] text-white'
                      : 'border-[#E8E6DF] bg-white text-[#111418]'
                  }`}
                >
                  <div>
                    <p className="text-sm font-extrabold">Tất cả giải chạy</p>
                    <p
                      className={`mt-0.5 text-xs tabular-nums ${
                        selectedAlbum === 'all' ? 'text-neutral-300' : 'text-[#5A6270]'
                      }`}
                    >
                      {albums.length} giải
                      {totalPhotos > 0 ? ` • ${totalPhotos.toLocaleString('vi-VN')} ảnh` : ''}
                    </p>
                  </div>
                  {selectedAlbum === 'all' && <Check className="h-5 w-5 text-[#E94E24]" />}
                </button>
              )}

              {albums.map((alb) => {
                const active = selectedAlbum === alb.name;
                const countText = formatAlbumCount(alb);
                return (
                  <button
                    key={alb.name}
                    type="button"
                    onClick={() => handleSelectAlbum(alb.name, true)}
                    className={`flex w-full cursor-pointer flex-col overflow-hidden rounded-2xl border text-left shadow-[0_1px_2px_rgba(17,20,24,0.04)] transition ${
                      active
                        ? 'border-[#E94E24] bg-[#FFF1EC]/60'
                        : 'border-[#E8E6DF] bg-white'
                    }`}
                  >
                    {alb.cover_image_url && (
                      <div className="aspect-[16/9] w-full overflow-hidden bg-[#EFECE4]">
                        <img
                          src={alb.cover_image_url}
                          alt={alb.display_name || alb.name}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    )}
                    <div className="flex w-full items-center justify-between p-4">
                      <div className="min-w-0 pr-3">
                        <p className="flex items-center gap-1.5 truncate text-sm font-extrabold text-[#111418]">
                          {alb.is_pinned && <Pin className="h-3.5 w-3.5 shrink-0 text-[#E94E24]" />}
                          {alb.visibility === 'private' && (
                            <Lock className="h-3.5 w-3.5 shrink-0 text-[#5A6270]" />
                          )}
                          {alb.visibility === 'unlisted' && (
                            <Link2 className="h-3.5 w-3.5 shrink-0 text-[#E94E24]" />
                          )}
                          <span className="truncate">{alb.display_name || alb.name}</span>
                        </p>
                        <p className="mt-0.5 text-xs tabular-nums text-[#5A6270]">
                          {alb.event_date ? `${alb.event_date}${countText ? ' • ' : ''}` : ''}
                          {countText}
                        </p>
                      </div>
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                          active ? 'bg-[#E94E24] text-white' : 'bg-[#F8F7F4] text-[#5A6270]'
                        }`}
                      >
                        {active ? (
                          <Check className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {mobileTab === 'guide' && (
            <div className="space-y-3">
              <div>
                <h1 className="text-lg font-extrabold text-[#111418]">Hướng dẫn tìm ảnh chuẩn</h1>
                <p className="text-xs text-[#5A6270]">
                  Mẹo giúp RunROOE tìm đủ toàn bộ ảnh chạy bộ của bạn trong 3 giây.
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="rounded-2xl border border-[#E8E6DF] bg-white p-4">
                  <div className="mb-1.5 flex items-center gap-2 text-sm font-extrabold text-[#111418]">
                    <Camera className="h-4 w-4 text-[#E94E24]" />
                    Chụp selfie nhìn thẳng, bỏ kính râm
                  </div>
                  <p className="text-xs leading-relaxed text-[#5A6270]">
                    Ảnh chụp rõ 2 mắt và không bị ngược sáng sẽ giúp AI trích xuất đặc trưng khuôn
                    mặt chính xác nhất.
                  </p>
                </div>

                <div className="rounded-2xl border border-[#E8E6DF] bg-white p-4">
                  <div className="mb-1.5 flex items-center gap-2 text-sm font-extrabold text-[#111418]">
                    <SlidersHorizontal className="h-4 w-4 text-[#E94E24]" />
                    Cách chỉnh thanh Độ chính xác
                  </div>
                  <p className="text-xs leading-relaxed text-[#5A6270]">
                    Mặc định <strong>0.45</strong> là mức cân bằng. Nếu bạn đeo mũ lưỡi trai hoặc
                    chạy góc nghiêng bị thiếu ảnh, hãy giảm xuống <strong>0.35 – 0.40</strong>.
                  </p>
                </div>

                <div className="rounded-2xl border border-[#E8E6DF] bg-white p-4">
                  <div className="mb-1.5 flex items-center gap-2 text-sm font-extrabold text-[#111418]">
                    <Sun className="h-4 w-4 text-[#E94E24]" />
                    Tải ảnh gốc không giảm chất lượng
                  </div>
                  <p className="text-xs leading-relaxed text-[#5A6270]">
                    Ảnh xem trên lưới là bản nén siêu nhẹ. Hãy bấm vào ảnh → bấm nút{' '}
                    <strong>&ldquo;Tải ảnh gốc&rdquo;</strong> để tải file chất lượng nguyên bản từ
                    Google Drive.
                  </p>
                </div>

                <a
                  href="/admin"
                  className="flex items-center justify-between rounded-2xl border border-[#E8E6DF] bg-white p-4 text-xs font-bold text-[#111418]"
                >
                  <span className="flex items-center gap-2">
                    <Shield className="h-4 w-4 text-[#E94E24]" />
                    Dành cho BTC / Nhiếp ảnh gia (Trang quản trị)
                  </span>
                  <ChevronRight className="h-4 w-4 text-[#5A6270]" />
                </a>
              </div>
            </div>
          )}
        </main>

        {/* Mobile Fixed Bottom Navigation (3 Tabs) */}
        <nav
          aria-label="Điều hướng chính"
          className="fixed right-0 bottom-0 left-0 z-40 border-t border-[#E8E6DF] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md"
        >
          <div className="grid h-16 grid-cols-3">
            <button
              type="button"
              onClick={() => setMobileTab('search')}
              className={`flex cursor-pointer flex-col items-center justify-center gap-1 text-[11px] font-bold transition ${
                mobileTab === 'search' ? 'text-[#E94E24]' : 'text-[#5A6270]'
              }`}
            >
              <ScanFace className="h-5 w-5" />
              <span>Tìm ảnh</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileTab('albums')}
              className={`flex cursor-pointer flex-col items-center justify-center gap-1 text-[11px] font-bold transition ${
                mobileTab === 'albums' ? 'text-[#E94E24]' : 'text-[#5A6270]'
              }`}
            >
              <Trophy className="h-5 w-5" />
              <span>Giải chạy ({albums.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileTab('guide')}
              className={`flex cursor-pointer flex-col items-center justify-center gap-1 text-[11px] font-bold transition ${
                mobileTab === 'guide' ? 'text-[#E94E24]' : 'text-[#5A6270]'
              }`}
            >
              <BookOpen className="h-5 w-5" />
              <span>Hướng dẫn</span>
            </button>
          </div>
        </nav>
      </div>

      {selectMode && sortedResults.length > 0 && !isSearching && (
        <BatchDownloadBar
          selectedIds={orderedSelectedIds}
          totalAvailable={sortedResults.length}
          albumLabel={selectedAlbum === 'all' ? 'RunROOE' : selectedAlbum}
          accessKey={accessKey}
          getWatermarkByFileId={(fileId) => {
            const found = sortedResults.find((r) => r.drive_file_id === fileId);
            return found ? getWatermarkForPhoto(found) : undefined;
          }}
          onAfterDownload={() => handleAfterDownload()}
          onSelectAll={handleSelectAllUpToLimit}
          onClearSelection={() => setSelectedIds(new Set())}
          onExitSelectMode={handleExitSelectMode}
        />
      )}

      <LightboxModal
        results={sortedResults}
        currentIndex={lightboxIndex}
        accessKey={accessKey}
        getWatermark={getWatermarkForPhoto}
        getDonate={getDonateForPhoto}
        onOpenDonate={handleOpenDonateForPhoto}
        onAfterDownload={handleAfterDownload}
        onClose={() => setLightboxIndex(null)}
        onNavigate={(idx) => setLightboxIndex(idx)}
      />

      <DonateModal
        isOpen={Boolean(donateModalTarget)}
        albumLabel={donateModalTarget?.albumLabel || ''}
        donate={donateModalTarget?.donate || null}
        onClose={() => setDonateModalTarget(null)}
      />
    </div>
  );
}
