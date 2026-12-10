import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  ExternalLink,
  FolderPlus,
  Globe,
  Hash,
  ImagePlus,
  Images,
  KeyRound,
  LayoutDashboard,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Pin,
  Plus,
  QrCode,
  RefreshCw,
  ScanFace,
  Search,
  Settings2,
  Shield,
  SlidersHorizontal,
  Trash2,
  Trophy,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useToast } from '../components/ToastProvider';
import { compressCoverImageToDataUrl } from '../utils/image';
import { QrPosterModal } from './QrPosterModal';
import {
  AdminAlbum,
  AdminAlbumSource,
  AdminAppSettings,
  AdminCapabilities,
  AdminMeResponse,
  AdminRole,
  AdminUser,
  AlbumVisibility,
  PineconeQuotaInfo,
  PrivateAlbumScope,
} from './types';

type AdminTab = 'overview' | 'albums' | 'users' | 'password';
type AlbumStatusFilter = 'all' | 'active' | 'done' | 'error';
type AddMode = 'new' | 'existing';

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    ...init,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Yêu cầu thất bại (${res.status}).`);
  }
  return data;
}

function countValidDriveLinks(raw: string): number {
  const tokens = raw
    .split(/[\r\n,;\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  for (const t of tokens) {
    const m1 = t.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
    const m2 = t.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
    const id = m1?.[1] || m2?.[1] || (/^[a-zA-Z0-9_-]{15,80}$/.test(t) ? t : null);
    if (id) seen.add(id);
  }
  return seen.size;
}

function StatusBadge({ status }: { status: 'queued' | 'indexing' | 'done' | 'error' }) {
  if (status === 'done') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F7F0] px-2.5 py-0.5 text-[11px] font-bold text-[#0D9459]">
        <CheckCircle2 className="h-3 w-3" />
        Hoàn tất
      </span>
    );
  }
  if (status === 'indexing' || status === 'queued') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF1EC] px-2.5 py-0.5 text-[11px] font-bold text-[#CC3D16]">
        <Loader2 className="h-3 w-3 animate-spin" />
        {status === 'queued' ? 'Đang chờ' : 'Đang quét'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-700">
      <AlertCircle className="h-3 w-3" />
      Lỗi
    </span>
  );
}

function VisibilityBadge({ album }: { album: AdminAlbum }) {
  if (album.visibility === 'unlisted') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
        <Link2 className="h-2.5 w-2.5" />
        Link riêng{album.access_passcode ? ' • PIN' : ''}
      </span>
    );
  }
  if (album.visibility === 'private') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#111418] px-2 py-0.5 text-[10px] font-bold text-white">
        <Lock className="h-2.5 w-2.5" />
        {album.private_scope === 'owner_only' ? 'Riêng tư (Chỉ tôi)' : 'Riêng tư (Nội bộ)'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F7F0] px-2 py-0.5 text-[10px] font-bold text-[#0D9459]">
      <Globe className="h-2.5 w-2.5" />
      Công khai
    </span>
  );
}

export function AdminPage() {
  const toast = useToast();
  const formSectionRef = useRef<HTMLElement>(null);

  const [loading, setLoading] = useState(true);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [user, setUser] = useState<AdminUser | null>(null);
  const [capabilities, setCapabilities] = useState<AdminCapabilities>({
    d1Ready: true,
    modalIndexerReady: true,
    driveApiKeyReady: true,
  });
  const [activeTab, setActiveTab] = useState<AdminTab>('albums');

  // Auth / Bootstrap form state
  const [authUsername, setAuthUsername] = useState('');
  const [authDisplayName, setAuthDisplayName] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Albums & Multi-Drive Sources state
  const [albums, setAlbums] = useState<AdminAlbum[]>([]);
  const [albumsLoading, setAlbumsLoading] = useState(false);
  const [albumQuery, setAlbumQuery] = useState('');
  const [albumStatusFilter, setAlbumStatusFilter] = useState<AlbumStatusFilter>('all');
  const [expandedAlbumIds, setExpandedAlbumIds] = useState<Set<number>>(() => new Set());

  const [addMode, setAddMode] = useState<AddMode>('new');
  const [targetAlbumId, setTargetAlbumId] = useState<string>('');
  const [driveUrlsInput, setDriveUrlsInput] = useState('');
  const [albumName, setAlbumName] = useState('');
  const [sourceLabel, setSourceLabel] = useState('');
  const [albumSubmitting, setAlbumSubmitting] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Users state (super_admin) + search
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [userQuery, setUserQuery] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<AdminRole>('photographer');
  const [userSubmitting, setUserSubmitting] = useState(false);

  // Change own password state
  const [curPwd, setCurPwd] = useState('');
  const [nextPwd, setNextPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdSubmitting, setPwdSubmitting] = useState(false);

  const detectedLinksCount = useMemo(
    () => countValidDriveLinks(driveUrlsInput),
    [driveUrlsInput]
  );

  const [appSettings, setAppSettings] = useState<AdminAppSettings>({
    allow_all_albums: false,
    enable_bib_search: false,
  });
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [pineconeQuota, setPineconeQuota] = useState<PineconeQuotaInfo | null>(null);
  const [qrAlbum, setQrAlbum] = useState<AdminAlbum | null>(null);

  // Thông tin bổ sung & chế độ hiển thị khi tạo giải mới
  const [newEventDate, setNewEventDate] = useState('');
  const [newIsPinned, setNewIsPinned] = useState(false);
  const [newCoverImage, setNewCoverImage] = useState('');
  const [newCoverBusy, setNewCoverBusy] = useState(false);
  const [newVisibility, setNewVisibility] = useState<AlbumVisibility>('public');
  const [newAccessPasscode, setNewAccessPasscode] = useState('');
  const [newPrivateScope, setNewPrivateScope] = useState<PrivateAlbumScope>('all_accounts');

  // Modal cài đặt giải chạy (tên hiển thị, ngày, ghim, ảnh bìa, chế độ hiển thị)
  const [editingVisAlbum, setEditingVisAlbum] = useState<AdminAlbum | null>(null);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editEventDate, setEditEventDate] = useState('');
  const [editIsPinned, setEditIsPinned] = useState(false);
  const [editCoverImage, setEditCoverImage] = useState('');
  const [editCoverDirty, setEditCoverDirty] = useState(false);
  const [editCoverBusy, setEditCoverBusy] = useState(false);
  const [editVis, setEditVis] = useState<AlbumVisibility>('public');
  const [editPasscode, setEditPasscode] = useState('');
  const [editScope, setEditScope] = useState<PrivateAlbumScope>('all_accounts');
  const [visSaving, setVisSaving] = useState(false);

  const loadSession = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<AdminMeResponse>('/api/admin/me');
      setNeedsBootstrap(data.needsBootstrap);
      setUser(data.authenticated ? data.user : null);
      setCapabilities(data.capabilities);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const data = await apiFetch<{ settings: AdminAppSettings }>('/api/admin/settings');
      if (data.settings) {
        setAppSettings(data.settings);
      }
    } catch {
      // Giữ mặc định nếu chưa tải được
    }
  }, []);

  const loadAlbums = useCallback(
    async (silent = false) => {
      if (!silent) setAlbumsLoading(true);
      try {
        const data = await apiFetch<{
          albums: AdminAlbum[];
          pinecone_quota?: PineconeQuotaInfo;
        }>('/api/admin/albums');
        setAlbums(data.albums || []);
        if (data.pinecone_quota) {
          setPineconeQuota(data.pinecone_quota);
        }
      } catch (err) {
        if (!silent) {
          toast.error(err instanceof Error ? err.message : 'Không tải được danh sách giải chạy.');
        }
      } finally {
        if (!silent) setAlbumsLoading(false);
      }
    },
    [toast]
  );

  const loadUsers = useCallback(async () => {
    try {
      const data = await apiFetch<{ users: AdminUser[] }>('/api/admin/users');
      setUsers(data.users || []);
    } catch {
      // Photographer không có quyền xem danh sách user
    }
  }, []);

  const handleToggleSetting = async (key: 'allow_all_albums' | 'enable_bib_search') => {
    if (!user || user.role !== 'super_admin' || settingsSaving) return;
    const nextValue = !appSettings[key];
    setSettingsSaving(true);
    try {
      const res = await apiFetch<{ ok: boolean; settings: AdminAppSettings }>(
        '/api/admin/settings',
        {
          method: 'PATCH',
          body: JSON.stringify({ [key]: nextValue }),
        }
      );
      setAppSettings(res.settings);
      if (key === 'allow_all_albums') {
        toast.success(
          res.settings.allow_all_albums
            ? 'Đã BẬT tùy chọn "Tất cả giải chạy" trên trang tìm ảnh.'
            : 'Đã ẨN (Tắt) tùy chọn "Tất cả giải chạy" — VĐV sẽ chọn từng giải cụ thể.'
        );
      } else {
        toast.success(
          res.settings.enable_bib_search
            ? 'Đã BẬT tìm kiếm bổ sung bằng Số BIB (OCR sẽ tự chạy khi quét ảnh mới hoặc bấm "Quét BIB").'
            : 'Đã TẮT tìm kiếm bằng Số BIB trên trang chủ và bỏ qua bước OCR khi quét.'
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không cập nhật được cài đặt.');
    } finally {
      setSettingsSaving(false);
    }
  };

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (!user) return;
    loadAlbums();
    loadSettings();
    if (user.role === 'super_admin') {
      loadUsers();
    }
  }, [user, loadAlbums, loadSettings, loadUsers]);

  // Tự động cập nhật tiến trình mỗi 4 giây khi có giải hoặc nguồn Drive đang quét
  const hasActiveJob = albums.some(
    (a) =>
      a.status === 'queued' ||
      a.status === 'indexing' ||
      (a.sources || []).some((s) => s.status === 'queued' || s.status === 'indexing')
  );
  useEffect(() => {
    if (!user || !hasActiveJob) return;
    const id = window.setInterval(() => {
      loadAlbums(true);
    }, 4000);
    return () => window.clearInterval(id);
  }, [user, hasActiveJob, loadAlbums]);

  const toggleExpand = (albumId: number) => {
    setExpandedAlbumIds((prev) => {
      const next = new Set(prev);
      if (next.has(albumId)) next.delete(albumId);
      else next.add(albumId);
      return next;
    });
  };

  const handleOpenAddLinksForAlbum = (alb: AdminAlbum) => {
    setActiveTab('albums');
    setAddMode('existing');
    setTargetAlbumId(String(alb.id));
    setExpandedAlbumIds((prev) => new Set(prev).add(alb.id));
    window.setTimeout(() => {
      formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    toast.info(`Đã chọn thêm link Drive vào giải "${alb.album_name}".`);
  };

  const handleBootstrapOrLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const endpoint = needsBootstrap ? '/api/admin/bootstrap' : '/api/admin/login';
      const payload = needsBootstrap
        ? {
            username: authUsername,
            display_name: authDisplayName || authUsername,
            password: authPassword,
          }
        : { username: authUsername, password: authPassword };

      const res = await apiFetch<{ ok: boolean; user: AdminUser }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setUser(res.user);
      setNeedsBootstrap(false);
      setAuthPassword('');
      toast.success(`Chào mừng ${res.user.display_name} quay lại RunROOE Admin!`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await apiFetch('/api/admin/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
    setAlbums([]);
    setUsers([]);
    toast.info('Đã đăng xuất khỏi trang quản trị.');
  };

  const handleStartIndexing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addMode === 'existing' && !targetAlbumId) {
      toast.error('Vui lòng chọn giải chạy muốn thêm link Google Drive.');
      return;
    }

    setAlbumSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        drive_urls: driveUrlsInput,
      };
      if (addMode === 'existing') {
        payload.album_id = Number(targetAlbumId);
      } else {
        if (albumName.trim()) {
          payload.album_name = albumName.trim();
        }
        if (newEventDate) {
          payload.event_date = newEventDate;
        }
        if (newIsPinned) {
          payload.is_pinned = true;
        }
        if (newCoverImage.trim()) {
          payload.cover_image = newCoverImage.trim();
        }
        payload.visibility = newVisibility;
        if (newVisibility === 'unlisted' && newAccessPasscode.trim()) {
          payload.access_passcode = newAccessPasscode.trim();
        }
        if (newVisibility === 'private') {
          payload.private_scope = newPrivateScope;
        }
      }
      if (detectedLinksCount === 1 && sourceLabel.trim()) {
        payload.source_label = sourceLabel.trim();
      }

      const res = await apiFetch<{
        ok: boolean;
        album: AdminAlbum;
        triggered_sources: number;
        skipped_busy: number;
      }>('/api/admin/albums', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setDriveUrlsInput('');
      setAlbumName('');
      setSourceLabel('');
      setNewEventDate('');
      setNewIsPinned(false);
      setNewCoverImage('');
      setNewAccessPasscode('');
      setExpandedAlbumIds((prev) => new Set(prev).add(res.album.id));
      toast.success(
        `Đã kích hoạt quét ${res.triggered_sources} link Drive cho giải "${res.album.album_name}"!`
      );
      await loadAlbums(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể kích hoạt quét link Drive.');
    } finally {
      setAlbumSubmitting(false);
    }
  };

  const handlePickCoverFile = async (file: File | undefined, mode: 'new' | 'edit') => {
    if (!file) return;
    if (mode === 'new') setNewCoverBusy(true);
    else setEditCoverBusy(true);
    try {
      const dataUrl = await compressCoverImageToDataUrl(file);
      if (mode === 'new') {
        setNewCoverImage(dataUrl);
      } else {
        setEditCoverImage(dataUrl);
        setEditCoverDirty(true);
      }
      toast.success('Đã nén ảnh bìa thành công!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể xử lý file ảnh bìa.');
    } finally {
      if (mode === 'new') setNewCoverBusy(false);
      else setEditCoverBusy(false);
    }
  };

  const buildShareLink = (album: AdminAlbum): string => {
    const base = (capabilities.publicAppUrl || window.location.origin).replace(/\/+$/, '');
    const params = new URLSearchParams();
    params.set('album', album.album_name);
    if (album.visibility === 'unlisted' && album.access_token) {
      params.set('key', album.access_token);
    }
    return `${base}/?${params.toString()}`;
  };

  const handleCopyShareLink = async (album: AdminAlbum) => {
    const url = buildShareLink(album);
    try {
      await navigator.clipboard.writeText(url);
      toast.success(
        album.visibility === 'unlisted' && album.access_passcode
          ? `Đã sao chép link riêng! (Nhớ gửi kèm Mã PIN: ${album.access_passcode})`
          : 'Đã sao chép đường link truy cập giải chạy!'
      );
    } catch {
      window.prompt('Sao chép đường link truy cập giải chạy:', url);
    }
  };

  const handleOpenVisibilityModal = (album: AdminAlbum) => {
    setEditingVisAlbum(album);
    setEditDisplayName(album.display_name || album.album_name);
    setEditEventDate(album.event_date || '');
    setEditIsPinned(Boolean(album.is_pinned));
    setEditCoverImage(album.cover_image_url || '');
    setEditCoverDirty(false);
    setEditVis(album.visibility || 'public');
    setEditPasscode(album.access_passcode || '');
    setEditScope(album.private_scope || 'all_accounts');
  };

  const handleSaveVisibility = async (regenerateToken = false) => {
    if (!editingVisAlbum || visSaving) return;
    setVisSaving(true);
    try {
      const patchPayload: Record<string, unknown> = {
        display_name: editDisplayName.trim(),
        event_date: editEventDate.trim(),
        is_pinned: editIsPinned,
        visibility: editVis,
        access_passcode: editVis === 'unlisted' ? editPasscode.trim() : '',
        private_scope: editScope,
        regenerate_token: regenerateToken,
      };
      if (editCoverDirty) {
        patchPayload.cover_image = editCoverImage.trim();
      }

      const res = await apiFetch<{
        ok: boolean;
        display_name: string;
        event_date: string;
        is_pinned: boolean;
        cover_image_url?: string;
        visibility: AlbumVisibility;
        access_token: string;
        access_passcode: string;
        private_scope: PrivateAlbumScope;
      }>(`/api/admin/albums/${editingVisAlbum.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patchPayload),
      });

      const updated: AdminAlbum = {
        ...editingVisAlbum,
        display_name: res.display_name,
        event_date: res.event_date,
        is_pinned: res.is_pinned,
        cover_image_url: res.cover_image_url ?? editingVisAlbum.cover_image_url,
        visibility: res.visibility,
        access_token: res.access_token,
        access_passcode: res.access_passcode,
        private_scope: res.private_scope,
      };
      setAlbums((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));

      if (regenerateToken) {
        setEditingVisAlbum(updated);
        toast.success('Đã tạo link bí mật mới — link cũ đã bị vô hiệu hóa.');
      } else {
        setEditingVisAlbum(null);
        toast.success(
          `Đã lưu cài đặt cho giải "${updated.display_name || updated.album_name}".`
        );
        await loadAlbums(true);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không cập nhật được cài đặt giải chạy.');
    } finally {
      setVisSaving(false);
    }
  };

  const handleRescanBibs = async (album: AdminAlbum) => {
    if (
      !window.confirm(
        `Quét nhận diện Số BIB (OCR) cho toàn bộ ảnh của giải "${album.display_name || album.album_name}"? Quá trình chạy nền trên Modal và không tạo trùng ảnh.`
      )
    ) {
      return;
    }
    const key = `bib-${album.id}`;
    setBusyKey(key);
    try {
      const res = await apiFetch<{ ok: boolean; triggered_sources: number }>(
        `/api/admin/albums/${album.id}`,
        {
          method: 'POST',
          body: JSON.stringify({ rescan_bibs: true }),
        }
      );
      toast.success(
        `Đã kích hoạt quét OCR Số BIB cho ${res.triggered_sources} nguồn Drive của giải "${album.display_name || album.album_name}"!`
      );
      await loadAlbums(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể kích hoạt quét Số BIB.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleResyncAlbum = async (album: AdminAlbum, source?: AdminAlbumSource) => {
    const key = source ? `src-${source.id}` : `alb-${album.id}`;
    setBusyKey(key);
    try {
      const res = await apiFetch<{ ok: boolean; triggered_sources: number }>(
        `/api/admin/albums/${album.id}`,
        {
          method: 'POST',
          body: JSON.stringify(source ? { source_id: source.id } : {}),
        }
      );
      toast.success(
        source
          ? `Đang quét bổ sung nguồn "${source.source_label || source.drive_folder_id}"!`
          : `Đang quét bổ sung ${res.triggered_sources} nguồn Drive của giải "${album.album_name}"!`
      );
      await loadAlbums(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể quét bổ sung.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteAlbum = async (album: AdminAlbum) => {
    const confirmed = window.confirm(
      `Xóa TOÀN BỘ giải "${album.album_name}" (${album.sources.length} nguồn Drive) khỏi Pinecone và trang tìm ảnh?\n(Ảnh gốc trên Google Drive sẽ KHÔNG bị ảnh hưởng.)`
    );
    if (!confirmed) return;

    setBusyKey(`alb-${album.id}`);
    try {
      await apiFetch(`/api/admin/albums/${album.id}`, { method: 'DELETE' });
      toast.success(`Đã xóa toàn bộ giải "${album.album_name}".`);
      await loadAlbums(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Xóa giải chạy thất bại.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteSource = async (album: AdminAlbum, source: AdminAlbumSource) => {
    const confirmed = window.confirm(
      `Xóa riêng nguồn Drive "${source.source_label || source.drive_folder_id}" khỏi giải "${album.album_name}"?\n(Hệ thống sẽ gỡ đúng các khuôn mặt thuộc link này trên Pinecone, giữ nguyên các link khác.)`
    );
    if (!confirmed) return;

    setBusyKey(`src-${source.id}`);
    try {
      const res = await apiFetch<{ ok: boolean; deleted_vectors: number }>(
        `/api/admin/albums/${album.id}?source_id=${source.id}`,
        { method: 'DELETE' }
      );
      toast.success(
        `Đã gỡ nguồn Drive "${source.source_label}" (xóa ${res.deleted_vectors} vector khuôn mặt).`
      );
      await loadAlbums(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Xóa nguồn Drive thất bại.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserSubmitting(true);
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          username: newUsername,
          display_name: newDisplayName || newUsername,
          password: newPassword,
          role: newRole,
        }),
      });
      setNewUsername('');
      setNewDisplayName('');
      setNewPassword('');
      setNewRole('photographer');
      toast.success('Đã tạo tài khoản mới thành công.');
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tạo được tài khoản.');
    } finally {
      setUserSubmitting(false);
    }
  };

  const handleToggleUserActive = async (target: AdminUser) => {
    try {
      const nextActive = target.is_active !== 1;
      await apiFetch(`/api/admin/users/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: nextActive }),
      });
      toast.info(
        nextActive
          ? `Đã mở khóa tài khoản @${target.username}.`
          : `Đã khóa tài khoản @${target.username}.`
      );
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không cập nhật được trạng thái.');
    }
  };

  const handleResetUserPassword = async (target: AdminUser) => {
    const pwd = window.prompt(`Nhập mật khẩu mới (>= 8 ký tự) cho "@${target.username}":`);
    if (!pwd) return;
    if (pwd.length < 8) {
      toast.error('Mật khẩu mới phải dài tối thiểu 8 ký tự.');
      return;
    }
    try {
      await apiFetch(`/api/admin/users/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ password: pwd }),
      });
      toast.success(`Đã đặt lại mật khẩu cho @${target.username}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Đặt lại mật khẩu thất bại.');
    }
  };

  const handleDeleteUser = async (target: AdminUser) => {
    if (!window.confirm(`Xóa tài khoản "@${target.username}"?`)) return;
    try {
      await apiFetch(`/api/admin/users/${target.id}`, { method: 'DELETE' });
      toast.success(`Đã xóa tài khoản @${target.username}.`);
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Xóa tài khoản thất bại.');
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nextPwd !== confirmPwd) {
      toast.error('Mật khẩu xác nhận không khớp.');
      return;
    }
    setPwdSubmitting(true);
    try {
      await apiFetch('/api/admin/change-password', {
        method: 'POST',
        body: JSON.stringify({ current_password: curPwd, new_password: nextPwd }),
      });
      setCurPwd('');
      setNextPwd('');
      setConfirmPwd('');
      toast.success('Đổi mật khẩu thành công!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Đổi mật khẩu thất bại.');
    } finally {
      setPwdSubmitting(false);
    }
  };

  const filteredAlbums = useMemo(() => {
    const q = albumQuery.trim().toLowerCase();
    return albums.filter((a) => {
      if (albumStatusFilter === 'active' && a.status !== 'queued' && a.status !== 'indexing') {
        return false;
      }
      if (albumStatusFilter === 'done' && a.status !== 'done') return false;
      if (albumStatusFilter === 'error' && a.status !== 'error') return false;
      if (!q) return true;
      return (
        a.album_name.toLowerCase().includes(q) ||
        a.created_by.toLowerCase().includes(q) ||
        (a.sources || []).some(
          (s) =>
            s.source_label.toLowerCase().includes(q) ||
            s.drive_folder_id.toLowerCase().includes(q)
        )
      );
    });
  }, [albums, albumQuery, albumStatusFilter]);

  const filteredUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.username.toLowerCase().includes(q) || u.display_name.toLowerCase().includes(q)
    );
  }, [users, userQuery]);

  const kpis = useMemo(() => {
    const totalSources = albums.reduce((s, a) => s + (a.sources?.length || 0), 0);
    const totalPhotos = albums.reduce((s, a) => s + (a.total_photos || a.indexed_photos || 0), 0);
    const totalFaces = albums.reduce((s, a) => s + Math.max(a.pinecone_faces, a.indexed_faces), 0);
    const activeJobs = albums.filter((a) => a.status === 'queued' || a.status === 'indexing').length;
    return { totalSources, totalPhotos, totalFaces, activeJobs };
  }, [albums]);

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F8F7F4] text-sm text-[#5A6270]">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#E94E24]" />
        Đang tải trang quản trị RunROOE...
      </div>
    );
  }

  // Chưa gắn D1 hoặc chưa đăng nhập
  if (!capabilities.d1Ready || !user) {
    return (
      <div className="flex min-h-dvh flex-col bg-[#F8F7F4] text-[#111418]">
        <header className="border-b border-[#E8E6DF] bg-white/90 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
            <a href="/" className="focus:outline-none">
              <BrandLogo size="sm" badge="Admin" />
            </a>
            <a
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8E6DF] bg-[#FAF9F6] px-3 py-1.5 text-xs font-bold text-[#111418] hover:bg-[#F1EFE9]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Trang tìm ảnh</span>
            </a>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-4 py-10">
          {!capabilities.d1Ready ? (
            <div className="w-full max-w-xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-950">
              <div className="flex items-start gap-3">
                <Database className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                <div className="space-y-2">
                  <h1 className="text-base font-extrabold">
                    Cần gắn Cloudflare D1 (`ADMIN_DB`) để bật trang Admin
                  </h1>
                  <p className="leading-relaxed text-amber-900">
                    Khai báo <code>[[d1_databases]]</code> với binding <code>ADMIN_DB</code> trong{' '}
                    <code>web/wrangler.toml</code> và deploy lại Cloudflare Pages.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="w-full max-w-md rounded-2xl border border-[#E8E6DF] bg-white p-6 shadow-[0_8px_30px_rgba(17,20,24,0.06)]">
              <div className="mb-5 space-y-1">
                <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF1EC] text-[#E94E24]">
                  <Shield className="h-5 w-5" />
                </div>
                <h1 className="text-xl font-extrabold text-[#111418]">
                  {needsBootstrap ? 'Khởi tạo Super Admin đầu tiên' : 'Đăng nhập RunROOE Admin'}
                </h1>
                <p className="text-xs leading-relaxed text-[#5A6270]">
                  {needsBootstrap
                    ? 'Tạo tài khoản quản trị cấp cao đầu tiên để quản lý link Google Drive và đội ngũ nhiếp ảnh gia.'
                    : 'Đăng nhập bằng tài khoản quản trị hoặc nhiếp ảnh gia đã được cấp.'}
                </p>
              </div>

              {authError && (
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <span>{authError}</span>
                </div>
              )}

              <form onSubmit={handleBootstrapOrLogin} className="space-y-3.5">
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#111418]">
                    Tên đăng nhập
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={authUsername}
                    onChange={(e) => setAuthUsername(e.target.value)}
                    placeholder="vd: admin"
                    className="w-full rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
                  />
                </div>

                {needsBootstrap && (
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#111418]">
                      Tên hiển thị
                    </label>
                    <input
                      type="text"
                      value={authDisplayName}
                      onChange={(e) => setAuthDisplayName(e.target.value)}
                      placeholder="vd: Quản trị viên ROOE"
                      className="w-full rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-bold text-[#111418]">
                    Mật khẩu {needsBootstrap && '(tối thiểu 8 ký tự)'}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={needsBootstrap ? 8 : 1}
                    autoComplete={needsBootstrap ? 'new-password' : 'current-password'}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#E94E24] px-4 py-3 text-sm font-bold text-white shadow-[0_5px_16px_rgba(233,78,36,0.28)] transition hover:bg-[#CC3D16] disabled:opacity-60"
                >
                  {authSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{needsBootstrap ? 'Tạo Super Admin & Đăng nhập' : 'Đăng nhập'}</span>
                </button>
              </form>
            </div>
          )}
        </main>
      </div>
    );
  }

  const navItems: Array<{
    key: AdminTab;
    label: string;
    short: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }> = [
    { key: 'overview', label: 'Tổng quan', short: 'Tổng quan', icon: LayoutDashboard },
    { key: 'albums', label: 'Album & Link Drive', short: 'Album', icon: FolderPlus, count: albums.length },
    ...(user.role === 'super_admin'
      ? [{ key: 'users' as AdminTab, label: 'Tài khoản', short: 'Tài khoản', icon: Users, count: users.length }]
      : []),
    { key: 'password', label: 'Mật khẩu', short: 'Mật khẩu', icon: KeyRound },
  ];

  // Danh sách các nguồn Drive con khi mở rộng 1 giải chạy (dùng chung Desktop + Mobile)
  const renderSourcesList = (alb: AdminAlbum) => {
    const sources = alb.sources || [];
    if (sources.length === 0) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[#D8D5CC] bg-[#FAF9F6] px-3.5 py-3 text-xs text-[#5A6270]">
          <span>Giải chạy này được đồng bộ từ Pinecone và chưa gắn link Google Drive nào.</span>
          <button
            type="button"
            onClick={() => handleOpenAddLinksForAlbum(alb)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#E94E24] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#CC3D16]"
          >
            <Plus className="h-3 w-3" />
            Gắn link Drive ngay
          </button>
        </div>
      );
    }

    return (
      <div className="space-y-2">
        {sources.map((src) => {
          const spct =
            src.total_photos > 0
              ? Math.min(100, Math.round((src.processed_photos / src.total_photos) * 100))
              : 0;
          const isSrcBusy = busyKey === `src-${src.id}`;

          return (
            <div
              key={src.id}
              className="flex flex-col gap-2.5 rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link2 className="h-3.5 w-3.5 shrink-0 text-[#E94E24]" />
                  <span className="truncate text-xs font-extrabold text-[#111418]">
                    {src.source_label || src.drive_folder_id}
                  </span>
                  <StatusBadge status={src.status} />
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] tabular-nums text-[#5A6270]">
                  <span>{src.indexed_faces.toLocaleString('vi-VN')} mặt</span>
                  {src.total_photos > 0 && (
                    <span>
                      {src.processed_photos}/{src.total_photos} ảnh ({spct}%)
                    </span>
                  )}
                  <span>bởi @{src.created_by}</span>
                </div>

                {(src.status === 'indexing' || src.status === 'queued') && (
                  <div className="mt-1 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-[#E8E6DF]">
                    <div
                      className="h-full rounded-full bg-[#E94E24] transition-all"
                      style={{ width: `${Math.max(8, spct)}%` }}
                    />
                  </div>
                )}

                {src.status === 'error' && src.error_message && (
                  <p className="text-[11px] text-red-700">{src.error_message}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <a
                  href={src.drive_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E8E6DF] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111418] hover:bg-[#F1EFE9]"
                >
                  <ExternalLink className="h-3 w-3 text-[#5A6270]" />
                  Drive
                </a>

                {src.status !== 'indexing' && src.status !== 'queued' && (
                  <button
                    type="button"
                    disabled={isSrcBusy}
                    onClick={() => handleResyncAlbum(alb, src)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E8E6DF] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111418] hover:bg-[#FFF1EC] hover:text-[#CC3D16] disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3 w-3 ${isSrcBusy ? 'animate-spin' : ''}`} />
                    Quét lại
                  </button>
                )}

                {user.role === 'super_admin' && (
                  <button
                    type="button"
                    disabled={isSrcBusy}
                    onClick={() => handleDeleteSource(alb, src)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3" />
                    Xóa nguồn
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderDisplaySettingsCard = () => {
    const allowAll = appSettings.allow_all_albums;
    const allowBib = appSettings.enable_bib_search;
    const isSuperAdmin = user.role === 'super_admin';
    return (
      <section className="divide-y divide-[#E8E6DF] rounded-2xl border border-[#E8E6DF] bg-white px-4 shadow-[0_1px_2px_rgba(17,20,24,0.03)] sm:px-5">
        {/* Công tắc 1: Tùy chọn "Tất cả giải chạy" */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[#E94E24]" />
              <h2 className="text-sm font-extrabold text-[#111418]">
                Tùy chọn &ldquo;Tất cả giải chạy&rdquo; trên trang tìm ảnh
              </h2>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  allowAll
                    ? 'bg-[#E8F7F0] text-[#0D9459]'
                    : 'bg-[#F1EFE9] text-[#5A6270]'
                }`}
              >
                {allowAll ? 'Đang hiển thị (Bật)' : 'Đang ẩn (Tắt)'}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[#5A6270]">
              Khi <strong>Tắt (mặc định)</strong>, VĐV chọn trực tiếp từng giải chạy để tìm nhanh và
              chính xác hơn (tối đa 500 ảnh/lần).
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={allowAll}
            aria-label="Bật hoặc tắt tùy chọn Tất cả giải chạy"
            disabled={!isSuperAdmin || settingsSaving}
            onClick={() => handleToggleSetting('allow_all_albums')}
            className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full transition focus:outline-none focus:ring-2 focus:ring-[#E94E24]/40 disabled:cursor-not-allowed disabled:opacity-55 ${
              allowAll ? 'bg-[#E94E24]' : 'bg-[#D5D2C9]'
            } ${isSuperAdmin ? 'cursor-pointer' : ''}`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                allowAll ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Công tắc 2: Tìm kiếm bổ sung bằng Số BIB (OCR + Kết hợp khuôn mặt) */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Hash className="h-4 w-4 text-[#E94E24]" />
              <h2 className="text-sm font-extrabold text-[#111418]">
                Tìm kiếm bổ sung bằng Số BIB (kết hợp khuôn mặt)
              </h2>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  allowBib
                    ? 'bg-[#E8F7F0] text-[#0D9459]'
                    : 'bg-[#F1EFE9] text-[#5A6270]'
                }`}
              >
                {allowBib ? 'Đang bật (OCR + Tìm BIB)' : 'Đang tắt'}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[#5A6270]">
              Khi <strong>Bật</strong>, trang chủ hiện thêm ô nhập Số BIB (tìm riêng hoặc gộp cùng
              selfie) và Modal sẽ tự chạy OCR đọc số áo khi quét giải mới (hoặc bấm nút{' '}
              <strong>Quét BIB</strong> cho giải cũ).
              {!isSuperAdmin && ' (Chỉ Super Admin được đổi cài đặt này.)'}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={allowBib}
            aria-label="Bật hoặc tắt tìm kiếm bằng Số BIB"
            disabled={!isSuperAdmin || settingsSaving}
            onClick={() => handleToggleSetting('enable_bib_search')}
            className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full transition focus:outline-none focus:ring-2 focus:ring-[#E94E24]/40 disabled:cursor-not-allowed disabled:opacity-55 ${
              allowBib ? 'bg-[#E94E24]' : 'bg-[#D5D2C9]'
            } ${isSuperAdmin ? 'cursor-pointer' : ''}`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                allowBib ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </section>
    );
  };

  const renderPineconeQuotaCard = () => {
    const totalVectors = pineconeQuota?.total_vectors ?? kpis.totalFaces;
    const capacity = pineconeQuota?.estimated_capacity ?? 350_000;
    const pct = Math.min(100, Math.round((totalVectors / capacity) * 1000) / 10);
    const remaining = Math.max(0, capacity - totalVectors);
    const totalBibs = pineconeQuota?.total_bibs ?? 0;

    const barColor =
      pct >= 90 ? 'bg-red-600' : pct >= 70 ? 'bg-amber-500' : 'bg-[#0D9459]';
    const badgeClass =
      pct >= 90
        ? 'bg-red-100 text-red-700'
        : pct >= 70
          ? 'bg-amber-100 text-amber-900'
          : 'bg-[#E8F7F0] text-[#0D9459]';
    const statusText =
      pct >= 90 ? 'Sắp đầy — nên dọn giải cũ' : pct >= 70 ? 'Đã dùng khá nhiều' : 'Rất rộng rãi (0đ)';

    return (
      <section className="rounded-2xl border border-[#E8E6DF] bg-white p-4 shadow-[0_1px_2px_rgba(17,20,24,0.03)] sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[#E94E24]" />
            <h2 className="text-sm font-extrabold text-[#111418]">
              Đồng hồ hạn mức Pinecone Free (2 GB)
            </h2>
          </div>
          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeClass}`}>
            {statusText} • {pct.toFixed(1)}%
          </span>
        </div>

        <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#EFECE4]">
          <div
            className={`h-full rounded-full transition-all ${barColor}`}
            style={{ width: `${Math.max(pct, totalVectors > 0 ? 1.5 : 0)}%` }}
          />
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A6270]">
          <span className="tabular-nums">
            Đã dùng:{' '}
            <strong className="text-[#111418]">{totalVectors.toLocaleString('vi-VN')}</strong> / ~
            {capacity.toLocaleString('vi-VN')} vector khuôn mặt
          </span>
          <span className="tabular-nums">
            Còn trống ~<strong className="text-[#0D9459]">{remaining.toLocaleString('vi-VN')}</strong>{' '}
            mặt{totalBibs > 0 ? ` • ${totalBibs.toLocaleString('vi-VN')} thẻ BIB trên D1` : ''}
          </span>
        </div>
      </section>
    );
  };

  const renderMainContent = () => (
    <div className="space-y-5">
      {!capabilities.driveApiKeyReady && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <p className="font-bold">Chưa có secret `GOOGLE_DRIVE_API_KEY`</p>
            <p className="mt-0.5 text-amber-900">
              Cần nạp <code>GOOGLE_DRIVE_API_KEY</code> trên Cloudflare Pages để bấm quét tự động
              link Google Drive từ trang quản trị.
            </p>
          </div>
        </div>
      )}

      {/* ================= TAB: TỔNG QUAN ================= */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-xl font-extrabold text-[#111418]">Tổng quan hệ thống RunROOE</h1>
            <p className="text-xs text-[#5A6270]">
              Theo dõi kho ảnh chạy bộ, các nguồn Google Drive và trạng thái hạ tầng.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#E8E6DF] bg-white p-4">
              <div className="flex items-center justify-between text-[#5A6270]">
                <span className="text-[11px] font-bold uppercase">Giải / Nguồn Drive</span>
                <Trophy className="h-4 w-4 text-[#E94E24]" />
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#111418]">
                {albums.length}{' '}
                <span className="text-sm font-semibold text-[#5A6270]">
                  / {kpis.totalSources} link
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-[#5A6270]">
                {kpis.activeJobs > 0 ? `${kpis.activeJobs} đang quét` : 'Đều sẵn sàng'}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E8E6DF] bg-white p-4">
              <div className="flex items-center justify-between text-[#5A6270]">
                <span className="text-[11px] font-bold uppercase">Ảnh đã quét</span>
                <Images className="h-4 w-4 text-[#E94E24]" />
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#111418]">
                {kpis.totalPhotos.toLocaleString('vi-VN')}
              </p>
              <p className="mt-0.5 text-[11px] text-[#5A6270]">Lưu gốc trên Google Drive</p>
            </div>

            <div className="rounded-2xl border border-[#E8E6DF] bg-white p-4">
              <div className="flex items-center justify-between text-[#5A6270]">
                <span className="text-[11px] font-bold uppercase">Khuôn mặt</span>
                <ScanFace className="h-4 w-4 text-[#0D9459]" />
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#111418]">
                {kpis.totalFaces.toLocaleString('vi-VN')}
              </p>
              <p className="mt-0.5 text-[11px] text-[#5A6270]">Vector 512d trên Pinecone</p>
            </div>

            <div className="rounded-2xl border border-[#E8E6DF] bg-white p-4">
              <div className="flex items-center justify-between text-[#5A6270]">
                <span className="text-[11px] font-bold uppercase">Tên miền</span>
                <Globe className="h-4 w-4 text-[#111418]" />
              </div>
              <p className="mt-2 truncate text-sm font-extrabold text-[#111418]">
                photo.1a.com.vn
              </p>
              <p className="mt-1 text-[11px] text-[#5A6270]">
                {capabilities.canonicalRedirect ? 'Redirect 301 đang bật' : 'Chờ xác thực CNAME'}
              </p>
            </div>
          </div>

          {renderPineconeQuotaCard()}

          {renderDisplaySettingsCard()}

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-2xl border border-[#E8E6DF] bg-white p-5">
              <h2 className="mb-3 text-sm font-extrabold text-[#111418]">Trạng thái hạ tầng</h2>
              <div className="divide-y divide-[#E8E6DF] text-xs">
                {[
                  { label: 'Cloudflare D1 (ADMIN_DB)', ok: capabilities.d1Ready },
                  { label: 'Modal.com Background Indexer', ok: capabilities.modalIndexerReady },
                  { label: 'Google Drive API Key', ok: capabilities.driveApiKeyReady },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between py-2.5">
                    <span className="font-semibold text-[#111418]">{row.label}</span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        row.ok ? 'bg-[#E8F7F0] text-[#0D9459]' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {row.ok ? 'Hoạt động' : 'Chưa cấu hình'}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-[#E8E6DF] bg-white p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-[#111418]">Giải chạy gần nhất</h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('albums')}
                  className="cursor-pointer text-xs font-bold text-[#E94E24] hover:underline"
                >
                  Quản lý tất cả →
                </button>
              </div>
              {albums.length === 0 ? (
                <p className="text-xs text-[#5A6270]">Chưa có giải chạy nào.</p>
              ) : (
                <div className="divide-y divide-[#E8E6DF] text-xs">
                  {albums.slice(0, 4).map((a) => (
                    <div key={a.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate font-bold text-[#111418]">{a.album_name}</p>
                        <p className="text-[11px] tabular-nums text-[#5A6270]">
                          {a.sources?.length || 0} nguồn Drive •{' '}
                          {Math.max(a.pinecone_faces, a.indexed_faces).toLocaleString('vi-VN')} mặt
                        </p>
                      </div>
                      <StatusBadge status={a.status} />
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* ================= TAB: ALBUM & NHIỀU LINK GOOGLE DRIVE ================= */}
      {activeTab === 'albums' && (
        <div className="space-y-5">
          {renderDisplaySettingsCard()}

          {/* Form nạp 1 hoặc nhiều link Drive (tạo giải mới hoặc ghép vào giải có sẵn) */}
          <section
            ref={formSectionRef}
            className="rounded-2xl border border-[#E8E6DF] bg-white p-4 shadow-[0_1px_3px_rgba(17,20,24,0.04)] sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 className="text-base font-extrabold text-[#111418] sm:text-lg">
                  Nạp Link Google Drive vào Giải chạy
                </h1>
                <p className="mt-0.5 text-xs text-[#5A6270]">
                  Hỗ trợ dán <strong>1 hoặc nhiều link Drive (mỗi dòng 1 link)</strong> cho cùng 1
                  giải chạy — VĐV tìm 1 lần ra ảnh của mọi nhiếp ảnh gia.
                </p>
              </div>

              <div className="inline-flex rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setAddMode('new')}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 transition ${
                    addMode === 'new'
                      ? 'bg-[#111418] text-white'
                      : 'text-[#5A6270] hover:text-[#111418]'
                  }`}
                >
                  Tạo giải mới
                </button>
                <button
                  type="button"
                  disabled={albums.length === 0}
                  onClick={() => {
                    setAddMode('existing');
                    if (!targetAlbumId && albums[0]) setTargetAlbumId(String(albums[0].id));
                  }}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 transition disabled:opacity-40 ${
                    addMode === 'existing'
                      ? 'bg-[#E94E24] text-white'
                      : 'text-[#5A6270] hover:text-[#111418]'
                  }`}
                >
                  Thêm vào giải đã có
                </button>
              </div>
            </div>

            <form onSubmit={handleStartIndexing} className="mt-4 space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                {addMode === 'new' ? (
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#111418]">
                      Tên giải chạy (để trống = tự lấy tên thư mục Drive đầu tiên)
                    </label>
                    <input
                      type="text"
                      value={albumName}
                      onChange={(e) => setAlbumName(e.target.value)}
                      placeholder="VD: VnExpress Marathon 2026"
                      className="w-full rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#111418]">
                      Chọn giải chạy muốn gộp thêm link *
                    </label>
                    <select
                      required
                      value={targetAlbumId}
                      onChange={(e) => setTargetAlbumId(e.target.value)}
                      className="w-full rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3.5 py-2.5 text-sm font-semibold text-[#111418] focus:border-[#E94E24] focus:bg-white focus:outline-none"
                    >
                      <option value="">-- Chọn giải chạy --</option>
                      {albums.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.album_name} ({a.sources?.length || 0} nguồn Drive)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-bold text-[#111418]">
                    Tên nguồn / Nhiếp ảnh gia (tùy chọn khi dán 1 link)
                  </label>
                  <input
                    type="text"
                    disabled={detectedLinksCount > 1}
                    value={sourceLabel}
                    onChange={(e) => setSourceLabel(e.target.value)}
                    placeholder={
                      detectedLinksCount > 1
                        ? 'Tự lấy tên từng thư mục Drive khi dán nhiều link'
                        : 'VD: Trạm KM10 — NAG Tiến (để trống = tự lấy tên Drive)'
                    }
                    className="w-full rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none disabled:opacity-55"
                  />
                </div>
              </div>

              {addMode === 'new' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-[#111418]">
                      <Calendar className="h-3.5 w-3.5 text-[#E94E24]" />
                      Ngày diễn ra giải (tùy chọn — dùng sắp xếp giải mới nhất lên đầu)
                    </label>
                    <input
                      type="date"
                      value={newEventDate}
                      onChange={(e) => setNewEventDate(e.target.value)}
                      className="w-full rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3.5 py-2 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div className="flex items-end pb-1.5">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3.5 py-2 text-xs font-bold text-[#111418] hover:bg-white">
                      <input
                        type="checkbox"
                        checked={newIsPinned}
                        onChange={(e) => setNewIsPinned(e.target.checked)}
                        className="h-4 w-4 accent-[#E94E24]"
                      />
                      <Pin className="h-3.5 w-3.5 text-[#E94E24]" />
                      <span>Ghim giải này lên đầu trang chủ</span>
                    </label>
                  </div>

                  {/* Ảnh bìa giải chạy */}
                  <div className="sm:col-span-2 rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-1.5 text-xs font-extrabold text-[#111418]">
                        <ImagePlus className="h-3.5 w-3.5 text-[#E94E24]" />
                        <span>Ảnh bìa giải chạy (tùy chọn — hiển thị trên thẻ giải ở trang chủ)</span>
                      </label>
                      {newCoverImage && (
                        <button
                          type="button"
                          onClick={() => setNewCoverImage('')}
                          className="cursor-pointer text-[11px] font-bold text-red-600 hover:underline"
                        >
                          Xóa ảnh bìa
                        </button>
                      )}
                    </div>

                    <div className="mt-2.5 flex flex-col gap-3 sm:flex-row sm:items-center">
                      {newCoverImage ? (
                        <img
                          src={newCoverImage}
                          alt="Xem trước ảnh bìa"
                          referrerPolicy="no-referrer"
                          className="h-20 w-36 shrink-0 rounded-xl border border-[#E8E6DF] object-cover"
                        />
                      ) : (
                        <div className="flex h-20 w-36 shrink-0 items-center justify-center rounded-xl border border-dashed border-[#D5D2C9] bg-white text-[11px] font-semibold text-[#5A6270]">
                          Chưa có ảnh bìa
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E94E24]/35 bg-[#FFF1EC] px-3 py-1.5 text-xs font-bold text-[#CC3D16] hover:bg-[#E94E24] hover:text-white">
                            {newCoverBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <ImagePlus className="h-3.5 w-3.5" />
                            )}
                            <span>{newCoverBusy ? 'Đang nén...' : 'Chọn ảnh từ máy'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="sr-only"
                              disabled={newCoverBusy}
                              onChange={(e) => {
                                handlePickCoverFile(e.target.files?.[0], 'new');
                                e.target.value = '';
                              }}
                            />
                          </label>
                          <span className="text-[11px] text-[#5A6270]">
                            Tự nén siêu nhẹ WebP/JPG (~50KB) • hoặc dán link ảnh:
                          </span>
                        </div>

                        <input
                          type="url"
                          value={newCoverImage.startsWith('data:') ? '' : newCoverImage}
                          onChange={(e) => setNewCoverImage(e.target.value)}
                          placeholder="Hoặc dán link ảnh https://... hoặc link file Google Drive"
                          className="w-full rounded-xl border border-[#E8E6DF] bg-white px-3 py-1.5 text-xs text-[#111418] focus:border-[#E94E24] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {addMode === 'new' && (
                <div className="rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] p-3.5 space-y-3">
                  <div>
                    <p className="text-xs font-extrabold text-[#111418]">Chế độ hiển thị giải chạy</p>
                    <p className="mt-0.5 text-[11px] text-[#5A6270]">
                      Chọn phạm vi truy cập ngay khi tạo (có thể đổi bất cứ lúc nào mà không cần quét lại).
                    </p>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-3">
                    {(
                      [
                        {
                          key: 'public',
                          title: 'Công khai',
                          desc: 'Hiện trên trang chủ photo.1a.com.vn',
                          icon: Globe,
                        },
                        {
                          key: 'unlisted',
                          title: 'Nội bộ (Link riêng)',
                          desc: 'Ẩn trang chủ, dùng link bí mật (+PIN)',
                          icon: Link2,
                        },
                        {
                          key: 'private',
                          title: 'Riêng tư (Tài khoản)',
                          desc: 'Chỉ tài khoản nội bộ đã đăng nhập',
                          icon: Lock,
                        },
                      ] as const
                    ).map((opt) => {
                      const Icon = opt.icon;
                      const active = newVisibility === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setNewVisibility(opt.key)}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
                            active
                              ? 'border-[#E94E24] bg-white ring-1 ring-[#E94E24]/30'
                              : 'border-[#E8E6DF] bg-white/60 hover:bg-white'
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                              active
                                ? 'bg-[#FFF1EC] text-[#E94E24]'
                                : 'bg-[#F1EFE9] text-[#5A6270]'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-[#111418]">{opt.title}</p>
                            <p className="mt-0.5 text-[11px] leading-snug text-[#5A6270]">
                              {opt.desc}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {newVisibility === 'unlisted' && (
                    <div>
                      <label className="mb-1 block text-xs font-bold text-[#111418]">
                        Mã PIN / Mật khẩu giải (tùy chọn — để trống = chỉ cần link riêng)
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        value={newAccessPasscode}
                        onChange={(e) => setNewAccessPasscode(e.target.value)}
                        placeholder="VD: DAR2026 (bỏ trống nếu không cần mã PIN)"
                        className="w-full rounded-xl border border-[#E8E6DF] bg-white px-3.5 py-2 text-xs font-semibold text-[#111418] focus:border-[#E94E24] focus:outline-none sm:max-w-sm"
                      />
                    </div>
                  )}

                  {newVisibility === 'private' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-[#111418]">Phạm vi tài khoản:</span>
                      <button
                        type="button"
                        onClick={() => setNewPrivateScope('all_accounts')}
                        className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                          newPrivateScope === 'all_accounts'
                            ? 'bg-[#111418] text-white'
                            : 'border border-[#E8E6DF] bg-white text-[#5A6270]'
                        }`}
                      >
                        Mọi tài khoản nội bộ
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewPrivateScope('owner_only')}
                        className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                          newPrivateScope === 'owner_only'
                            ? 'bg-[#111418] text-white'
                            : 'border border-[#E8E6DF] bg-white text-[#5A6270]'
                        }`}
                      >
                        Chỉ tôi &amp; Super Admin
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-bold text-[#111418]">
                    Danh sách Link thư mục Google Drive * (mỗi dòng 1 link, tối đa 15 link/lần)
                  </label>
                  {detectedLinksCount > 0 && (
                    <span className="rounded-full bg-[#E8F7F0] px-2.5 py-0.5 text-[11px] font-bold text-[#0D9459]">
                      Phát hiện {detectedLinksCount} link hợp lệ
                    </span>
                  )}
                </div>
                <textarea
                  required
                  rows={3}
                  value={driveUrlsInput}
                  onChange={(e) => setDriveUrlsInput(e.target.value)}
                  placeholder={
                    'https://drive.google.com/drive/folders/1AbCdEf...\nhttps://drive.google.com/drive/folders/2XyZaBc...'
                  }
                  className="w-full rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3.5 py-2.5 font-mono text-xs leading-relaxed focus:border-[#E94E24] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={albumSubmitting || detectedLinksCount === 0}
                  className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#E94E24] px-5 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#CC3D16] disabled:cursor-not-allowed disabled:opacity-55 sm:text-sm"
                >
                  {albumSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FolderPlus className="h-4 w-4" />
                  )}
                  <span>
                    {detectedLinksCount > 1
                      ? `Quét song song ${detectedLinksCount} link Drive`
                      : 'Bắt đầu quét ngay'}
                  </span>
                </button>
              </div>
            </form>
          </section>

          {/* Thanh Tìm kiếm + Bộ lọc trạng thái */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5A6270]" />
              <input
                type="text"
                value={albumQuery}
                onChange={(e) => setAlbumQuery(e.target.value)}
                placeholder="Tìm tên giải chạy, tên nguồn Drive..."
                className="w-full rounded-xl border border-[#E8E6DF] bg-white py-2 pr-3 pl-9 text-xs font-medium text-[#111418] focus:border-[#E94E24] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  { id: 'active', label: 'Đang quét' },
                  { id: 'done', label: 'Hoàn tất' },
                  { id: 'error', label: 'Lỗi' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setAlbumStatusFilter(f.id)}
                  className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    albumStatusFilter === f.id
                      ? 'bg-[#111418] text-white'
                      : 'border border-[#E8E6DF] bg-white text-[#5A6270] hover:text-[#111418]'
                  }`}
                >
                  {f.label}
                </button>
              ))}

              <button
                type="button"
                onClick={() => loadAlbums()}
                aria-label="Làm mới danh sách"
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#E8E6DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#111418] hover:bg-[#F1EFE9]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${albumsLoading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Làm mới</span>
              </button>
            </div>
          </div>

          {filteredAlbums.length === 0 ? (
            <div className="rounded-2xl border border-[#E8E6DF] bg-white p-10 text-center text-sm text-[#5A6270]">
              Không tìm thấy giải chạy phù hợp bộ lọc hiện tại.
            </div>
          ) : (
            <>
              {/* DESKTOP: Bảng dữ liệu mở rộng được từng nguồn Drive con */}
              <div className="hidden overflow-hidden rounded-2xl border border-[#E8E6DF] bg-white shadow-[0_1px_3px_rgba(17,20,24,0.04)] lg:block">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E8E6DF] bg-[#FAF9F6] text-[11px] font-extrabold uppercase tracking-wide text-[#5A6270]">
                    <tr>
                      <th className="px-4 py-3">Giải chạy / Nguồn Drive</th>
                      <th className="px-4 py-3">Trạng thái &amp; Tiến độ</th>
                      <th className="px-4 py-3">Tổng số liệu</th>
                      <th className="px-4 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E6DF]">
                    {filteredAlbums.map((alb) => {
                      const pct =
                        alb.total_photos > 0
                          ? Math.min(100, Math.round((alb.processed_photos / alb.total_photos) * 100))
                          : 0;
                      const faces = Math.max(alb.pinecone_faces, alb.indexed_faces);
                      const isBusy = busyKey === `alb-${alb.id}`;
                      const isExpanded = expandedAlbumIds.has(alb.id);
                      const sourceCount = alb.sources?.length || 0;

                      return (
                        <Fragment key={alb.id}>
                          <tr className="hover:bg-[#FAF9F6]/70">
                            <td className="px-4 py-3.5">
                              <button
                                type="button"
                                onClick={() => toggleExpand(alb.id)}
                                className="flex cursor-pointer items-center gap-2 text-left"
                              >
                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[#E8E6DF] bg-[#FAF9F6] text-[#5A6270]">
                                  {isExpanded ? (
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  ) : (
                                    <ChevronRight className="h-3.5 w-3.5" />
                                  )}
                                </span>
                                {alb.cover_image_url && (
                                  <img
                                    src={alb.cover_image_url}
                                    alt={alb.display_name || alb.album_name}
                                    referrerPolicy="no-referrer"
                                    loading="lazy"
                                    className="h-10 w-14 shrink-0 rounded-lg border border-[#E8E6DF] object-cover"
                                  />
                                )}
                                <div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {alb.is_pinned && (
                                      <span
                                        title="Đã ghim lên đầu trang chủ"
                                        className="inline-flex items-center gap-0.5 rounded-full bg-[#FFF1EC] px-2 py-0.5 text-[10px] font-bold text-[#CC3D16]"
                                      >
                                        <Pin className="h-2.5 w-2.5" />
                                        Ghim
                                      </span>
                                    )}
                                    <p className="font-extrabold text-[#111418]">
                                      {alb.display_name || alb.album_name}
                                    </p>
                                    <VisibilityBadge album={alb} />
                                  </div>
                                  <p className="mt-0.5 text-[11px] text-[#5A6270]">
                                    <span className="font-semibold text-[#E94E24]">
                                      {sourceCount} nguồn Drive
                                    </span>
                                    {alb.event_date ? ` • ${alb.event_date}` : ''}
                                    {alb.display_name && alb.display_name !== alb.album_name
                                      ? ` • NS: ${alb.album_name}`
                                      : ''}{' '}
                                    • @{alb.created_by}
                                  </p>
                                </div>
                              </button>
                            </td>

                            <td className="px-4 py-3.5">
                              <div className="space-y-1.5">
                                <StatusBadge status={alb.status} />
                                {(alb.status === 'indexing' || alb.status === 'queued') && (
                                  <div className="w-36">
                                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE4]">
                                      <div
                                        className="h-full rounded-full bg-[#E94E24] transition-all"
                                        style={{ width: `${Math.max(8, pct)}%` }}
                                      />
                                    </div>
                                    {alb.total_photos > 0 && (
                                      <p className="mt-0.5 text-[10px] tabular-nums text-[#5A6270]">
                                        {alb.processed_photos}/{alb.total_photos} ảnh ({pct}%)
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>

                            <td className="px-4 py-3.5 tabular-nums">
                              <p className="font-bold text-[#111418]">
                                {faces.toLocaleString('vi-VN')} mặt
                              </p>
                              <p className="text-[11px] text-[#5A6270]">
                                {alb.total_photos > 0
                                  ? `${alb.total_photos.toLocaleString('vi-VN')} ảnh`
                                  : 'Sẵn sàng'}
                                {alb.bib_count > 0
                                  ? ` • ${alb.bib_count.toLocaleString('vi-VN')} BIB`
                                  : ''}
                              </p>
                            </td>

                            <td className="px-4 py-3.5 text-right">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setQrAlbum(alb)}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E8E6DF] bg-[#FAF9F6] px-2.5 py-1.5 text-[11px] font-bold text-[#111418] hover:bg-[#F1EFE9]"
                                >
                                  <QrCode className="h-3 w-3 text-[#E94E24]" />
                                  Mã QR
                                </button>

                                {alb.visibility === 'unlisted' && alb.access_token && (
                                  <button
                                    type="button"
                                    onClick={() => handleCopyShareLink(alb)}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                                  >
                                    <Copy className="h-3 w-3" />
                                    Copy link
                                  </button>
                                )}

                                {(user.role === 'super_admin' ||
                                  alb.created_by === user.username) && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenVisibilityModal(alb)}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E8E6DF] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#111418] hover:bg-[#F1EFE9]"
                                  >
                                    <Settings2 className="h-3 w-3" />
                                    Cài đặt
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleOpenAddLinksForAlbum(alb)}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E94E24]/35 bg-[#FFF1EC] px-2.5 py-1.5 text-[11px] font-bold text-[#CC3D16] hover:bg-[#E94E24] hover:text-white"
                                >
                                  <Plus className="h-3 w-3" />
                                  Thêm link
                                </button>

                                {appSettings.enable_bib_search &&
                                  sourceCount > 0 &&
                                  alb.status !== 'indexing' &&
                                  alb.status !== 'queued' && (
                                    <button
                                      type="button"
                                      disabled={busyKey === `bib-${alb.id}`}
                                      onClick={() => handleRescanBibs(alb)}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-300 bg-amber-50/80 px-2.5 py-1.5 text-[11px] font-bold text-amber-950 hover:bg-amber-100 disabled:opacity-50"
                                    >
                                      <Hash className="h-3 w-3" />
                                      Quét BIB
                                    </button>
                                  )}

                                {sourceCount > 0 &&
                                  alb.status !== 'indexing' &&
                                  alb.status !== 'queued' && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleResyncAlbum(alb)}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E8E6DF] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#111418] hover:bg-[#F1EFE9] disabled:opacity-50"
                                    >
                                      <RefreshCw
                                        className={`h-3 w-3 ${isBusy ? 'animate-spin' : ''}`}
                                      />
                                      Quét cả giải
                                    </button>
                                  )}

                                {user.role === 'super_admin' && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleDeleteAlbum(alb)}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-200 bg-red-50/70 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    Xóa giải
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-[#FDFCFA]">
                              <td colSpan={4} className="px-5 py-3.5">
                                {renderSourcesList(alb)}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* MOBILE: Card mở rộng được từng nguồn Drive con */}
              <div className="space-y-3 lg:hidden">
                {filteredAlbums.map((alb) => {
                  const pct =
                    alb.total_photos > 0
                      ? Math.min(100, Math.round((alb.processed_photos / alb.total_photos) * 100))
                      : 0;
                  const faces = Math.max(alb.pinecone_faces, alb.indexed_faces);
                  const isBusy = busyKey === `alb-${alb.id}`;
                  const isExpanded = expandedAlbumIds.has(alb.id);
                  const sourceCount = alb.sources?.length || 0;

                  return (
                    <div
                      key={alb.id}
                      className="rounded-2xl border border-[#E8E6DF] bg-white p-4 shadow-[0_1px_2px_rgba(17,20,24,0.04)]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => toggleExpand(alb.id)}
                          className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 text-left"
                        >
                          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border border-[#E8E6DF] bg-[#FAF9F6] text-[#5A6270]">
                            {isExpanded ? (
                              <ChevronDown className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5" />
                            )}
                          </span>
                          {alb.cover_image_url && (
                            <img
                              src={alb.cover_image_url}
                              alt={alb.display_name || alb.album_name}
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              className="h-10 w-14 shrink-0 rounded-lg border border-[#E8E6DF] object-cover"
                            />
                          )}
                          <div className="min-w-0">
                            <h3 className="flex items-center gap-1 truncate text-sm font-extrabold text-[#111418]">
                              {alb.is_pinned && (
                                <Pin className="h-3.5 w-3.5 shrink-0 text-[#E94E24]" />
                              )}
                              <span className="truncate">
                                {alb.display_name || alb.album_name}
                              </span>
                            </h3>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <VisibilityBadge album={alb} />
                              <span className="text-[11px] tabular-nums text-[#5A6270]">
                                <strong className="text-[#E94E24]">{sourceCount} link</strong> •{' '}
                                <strong className="text-[#111418]">
                                  {faces.toLocaleString('vi-VN')}
                                </strong>{' '}
                                mặt
                                {alb.bib_count > 0 ? ` • ${alb.bib_count} BIB` : ''}
                              </span>
                            </div>
                          </div>
                        </button>
                        <StatusBadge status={alb.status} />
                      </div>

                      {(alb.status === 'indexing' || alb.status === 'queued') && (
                        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#EFECE4]">
                          <div
                            className="h-full rounded-full bg-[#E94E24] transition-all"
                            style={{ width: `${Math.max(8, pct)}%` }}
                          />
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#E8E6DF] pt-3">
                        <button
                          type="button"
                          onClick={() => setQrAlbum(alb)}
                          className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3 py-2 text-xs font-bold text-[#111418]"
                        >
                          <QrCode className="h-3.5 w-3.5 text-[#E94E24]" />
                          QR
                        </button>

                        {alb.visibility === 'unlisted' && alb.access_token && (
                          <button
                            type="button"
                            onClick={() => handleCopyShareLink(alb)}
                            className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs font-bold text-amber-900"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            Copy link
                          </button>
                        )}

                        {(user.role === 'super_admin' || alb.created_by === user.username) && (
                          <button
                            type="button"
                            onClick={() => handleOpenVisibilityModal(alb)}
                            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3 py-2 text-xs font-bold text-[#111418]"
                          >
                            <Settings2 className="h-3.5 w-3.5" />
                            Cài đặt
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleOpenAddLinksForAlbum(alb)}
                          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#E94E24]/35 bg-[#FFF1EC] px-2.5 py-2 text-xs font-bold text-[#CC3D16]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Thêm link
                        </button>

                        {appSettings.enable_bib_search &&
                          sourceCount > 0 &&
                          alb.status !== 'indexing' &&
                          alb.status !== 'queued' && (
                            <button
                              type="button"
                              disabled={busyKey === `bib-${alb.id}`}
                              onClick={() => handleRescanBibs(alb)}
                              className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950"
                            >
                              <Hash className="h-3.5 w-3.5" />
                              Quét BIB
                            </button>
                          )}

                        {sourceCount > 0 &&
                          alb.status !== 'indexing' &&
                          alb.status !== 'queued' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleResyncAlbum(alb)}
                              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#E8E6DF] bg-white py-2 text-xs font-bold text-[#111418]"
                            >
                              <RefreshCw
                                className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`}
                              />
                              Quét lại
                            </button>
                          )}

                        {user.role === 'super_admin' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteAlbum(alb)}
                            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Xóa
                          </button>
                        )}
                      </div>

                      {isExpanded && (
                        <div className="mt-3 border-t border-[#E8E6DF] pt-3">
                          {renderSourcesList(alb)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* ================= TAB: TÀI KHOẢN (CHỈ SUPER ADMIN) ================= */}
      {activeTab === 'users' && user.role === 'super_admin' && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-[#E8E6DF] bg-white p-4 sm:p-5">
            <h1 className="text-base font-extrabold text-[#111418]">
              Thêm tài khoản Nhiếp ảnh gia / Admin
            </h1>
            <form onSubmit={handleCreateUser} className="mt-4 grid gap-3 sm:grid-cols-12">
              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-bold">Tên đăng nhập *</label>
                <input
                  type="text"
                  required
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="vd: tien_photo"
                  className="w-full rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3 py-2 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-bold">Tên hiển thị</label>
                <input
                  type="text"
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  placeholder="vd: Trương Ngọc Tiến"
                  className="w-full rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3 py-2 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold">Mật khẩu *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder=">= 8 ký tự"
                  className="w-full rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3 py-2 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold">Vai trò</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as AdminRole)}
                  className="w-full rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3 py-2 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
                >
                  <option value="photographer">Nhiếp ảnh gia</option>
                  <option value="super_admin">Super Admin</option>
                </select>
              </div>
              <div className="flex items-end sm:col-span-2">
                <button
                  type="submit"
                  disabled={userSubmitting}
                  className="flex h-[38px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#111418] px-3 text-xs font-bold text-white hover:bg-[#262B33] disabled:opacity-60"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Tạo</span>
                </button>
              </div>
            </form>
          </section>

          <div className="relative max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5A6270]" />
            <input
              type="text"
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
              placeholder="Tìm tên đăng nhập hoặc họ tên..."
              className="w-full rounded-xl border border-[#E8E6DF] bg-white py-2 pr-3 pl-9 text-xs font-medium text-[#111418] focus:border-[#E94E24] focus:outline-none"
            />
          </div>

          <div className="hidden overflow-hidden rounded-2xl border border-[#E8E6DF] bg-white lg:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E8E6DF] bg-[#FAF9F6] text-[11px] font-extrabold uppercase text-[#5A6270]">
                <tr>
                  <th className="px-4 py-3">Tài khoản</th>
                  <th className="px-4 py-3">Vai trò</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E6DF]">
                {filteredUsers.map((u) => {
                  const isSelf = u.id === user.id;
                  return (
                    <tr key={u.id} className="hover:bg-[#FAF9F6]/60">
                      <td className="px-4 py-3">
                        <p className="font-bold text-[#111418]">
                          {u.display_name}{' '}
                          {isSelf && (
                            <span className="ml-1 text-[10px] font-bold text-[#E94E24]">(Bạn)</span>
                          )}
                        </p>
                        <p className="text-[11px] text-[#5A6270]">@{u.username}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            u.role === 'super_admin'
                              ? 'bg-[#111418] text-white'
                              : 'bg-[#F1EFE9] text-[#111418]'
                          }`}
                        >
                          {u.role === 'super_admin' ? 'Super Admin' : 'Nhiếp ảnh gia'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-semibold ${
                            u.is_active === 1 ? 'text-[#0D9459]' : 'text-red-600'
                          }`}
                        >
                          {u.is_active === 1 ? 'Đang hoạt động' : 'Đã khóa'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleResetUserPassword(u)}
                            className="cursor-pointer rounded-lg border border-[#E8E6DF] bg-white px-2.5 py-1 text-[11px] font-semibold hover:bg-[#F1EFE9]"
                          >
                            Đặt lại MK
                          </button>
                          {!isSelf && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleToggleUserActive(u)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E8E6DF] bg-white px-2.5 py-1 text-[11px] font-semibold hover:bg-[#F1EFE9]"
                              >
                                {u.is_active === 1 ? (
                                  <>
                                    <Lock className="h-3 w-3" /> Khóa
                                  </>
                                ) : (
                                  <>
                                    <Unlock className="h-3 w-3" /> Mở
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteUser(u)}
                                className="cursor-pointer rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                              >
                                Xóa
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 lg:hidden">
            {filteredUsers.map((u) => {
              const isSelf = u.id === user.id;
              return (
                <div
                  key={u.id}
                  className="rounded-2xl border border-[#E8E6DF] bg-white p-4 shadow-[0_1px_2px_rgba(17,20,24,0.04)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-[#111418]">
                        {u.display_name}{' '}
                        {isSelf && <span className="text-xs text-[#E94E24]">(Bạn)</span>}
                      </p>
                      <p className="text-xs text-[#5A6270]">@{u.username}</p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        u.role === 'super_admin'
                          ? 'bg-[#111418] text-white'
                          : 'bg-[#F1EFE9] text-[#111418]'
                      }`}
                    >
                      {u.role === 'super_admin' ? 'Super Admin' : 'Nhiếp ảnh gia'}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2 border-t border-[#E8E6DF] pt-3">
                    <button
                      type="button"
                      onClick={() => handleResetUserPassword(u)}
                      className="flex-1 cursor-pointer rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] py-2 text-xs font-bold text-[#111418]"
                    >
                      Đặt lại MK
                    </button>
                    {!isSelf && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleToggleUserActive(u)}
                          className="flex-1 cursor-pointer rounded-xl border border-[#E8E6DF] bg-white py-2 text-xs font-bold text-[#111418]"
                        >
                          {u.is_active === 1 ? 'Khóa' : 'Mở khóa'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(u)}
                          className="cursor-pointer rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700"
                        >
                          Xóa
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ================= TAB: ĐỔI MẬT KHẨU ================= */}
      {activeTab === 'password' && (
        <section className="max-w-md rounded-2xl border border-[#E8E6DF] bg-white p-5 shadow-[0_1px_3px_rgba(17,20,24,0.04)]">
          <h1 className="text-base font-extrabold text-[#111418]">Đổi mật khẩu cá nhân</h1>
          <p className="mt-1 text-xs text-[#5A6270]">
            Đang đăng nhập với tài khoản <strong>@{user.username}</strong>.
          </p>

          <form onSubmit={handleChangeOwnPassword} className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-bold">Mật khẩu hiện tại</label>
              <input
                type="password"
                required
                value={curPwd}
                onChange={(e) => setCurPwd(e.target.value)}
                className="w-full rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">
                Mật khẩu mới (tối thiểu 8 ký tự)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={nextPwd}
                onChange={(e) => setNextPwd(e.target.value)}
                className="w-full rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Nhập lại mật khẩu mới</label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmPwd}
                onChange={(e) => setConfirmPwd(e.target.value)}
                className="w-full rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={pwdSubmitting}
              className="w-full cursor-pointer rounded-xl bg-[#E94E24] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#CC3D16] disabled:opacity-60"
            >
              {pwdSubmitting ? 'Đang lưu...' : 'Cập nhật mật khẩu'}
            </button>
          </form>
        </section>
      )}
    </div>
  );

  return (
    <div className="min-h-dvh bg-[#F8F7F4] text-[#111418]">
      {/* ================= DESKTOP ADMIN SHELL ================= */}
      <div className="hidden lg:flex lg:min-h-dvh">
        <aside className="sticky top-0 flex h-dvh w-[260px] shrink-0 flex-col border-r border-[#E8E6DF] bg-white">
          <div className="flex h-16 items-center border-b border-[#E8E6DF] px-5">
            <a href="/" className="focus:outline-none">
              <BrandLogo size="sm" badge="Admin" subtitle="photo.1a.com.vn" />
            </a>
          </div>

          <div className="border-b border-[#E8E6DF] px-5 py-3.5">
            <p className="truncate text-xs font-extrabold text-[#111418]">{user.display_name}</p>
            <p className="mt-0.5 text-[11px] font-semibold text-[#5A6270]">
              @{user.username} • {user.role === 'super_admin' ? 'Super Admin' : 'Nhiếp ảnh gia'}
            </p>
          </div>

          <nav className="flex-1 space-y-1 p-3">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-xs font-bold transition ${
                    active
                      ? 'bg-[#111418] text-white'
                      : 'text-[#5A6270] hover:bg-[#F8F7F4] hover:text-[#111418]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] tabular-nums ${
                        active ? 'bg-white/15 text-white' : 'bg-[#F1EFE9] text-[#5A6270]'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="space-y-1.5 border-t border-[#E8E6DF] p-3">
            <a
              href="/"
              className="flex w-full items-center gap-2 rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3 py-2 text-xs font-bold text-[#111418] hover:bg-[#F1EFE9]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Về trang tìm ảnh</span>
            </a>
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-7 py-6">{renderMainContent()}</main>
      </div>

      {/* ================= MOBILE ADMIN SHELL ================= */}
      <div className="flex min-h-dvh flex-col lg:hidden">
        <header className="sticky top-0 z-30 border-b border-[#E8E6DF] bg-[#F8F7F4]/92 backdrop-blur-md">
          <div className="flex h-14 items-center justify-between px-4">
            <a href="/" className="focus:outline-none">
              <BrandLogo size="sm" badge="Admin" />
            </a>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E8E6DF] bg-white px-2.5 py-1.5 text-xs font-bold text-[#111418]"
            >
              <LogOut className="h-3.5 w-3.5 text-red-600" />
              <span>Thoát</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 pt-4 pb-24">{renderMainContent()}</main>

        <nav
          aria-label="Điều hướng quản trị"
          className="fixed right-0 bottom-0 left-0 z-40 border-t border-[#E8E6DF] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md"
        >
          <div className={`grid h-16 ${navItems.length === 4 ? 'grid-cols-4' : 'grid-cols-3'}`}>
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`flex cursor-pointer flex-col items-center justify-center gap-1 text-[11px] font-bold transition ${
                    active ? 'text-[#E94E24]' : 'text-[#5A6270]'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span>{item.short}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* ================= MODAL: CÀI ĐẶT GIẢI CHẠY (TÊN HIỂN THỊ, GHIM, CHẾ ĐỘ HIỂN THỊ) ================= */}
      {editingVisAlbum && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#0D1014]/60 p-4 backdrop-blur-xs"
        >
          <div className="my-auto max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E8E6DF] bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-extrabold text-[#111418]">Cài đặt giải chạy</h2>
                <p className="mt-0.5 truncate text-[11px] font-mono text-[#5A6270]">
                  Namespace Pinecone: {editingVisAlbum.album_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingVisAlbum(null)}
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#E8E6DF] text-[#5A6270] hover:bg-[#F8F7F4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Tên hiển thị + Ngày chạy + Ghim */}
            <div className="mt-4 space-y-3 rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] p-3.5">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#111418]">
                  Tên hiển thị cho VĐV (đổi tự do không ảnh hưởng dữ liệu Pinecone)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={editDisplayName}
                  onChange={(e) => setEditDisplayName(e.target.value)}
                  placeholder={editingVisAlbum.album_name}
                  className="w-full rounded-xl border border-[#E8E6DF] bg-white px-3 py-2 text-xs font-semibold text-[#111418] focus:border-[#E94E24] focus:outline-none"
                />
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#111418]">
                    Ngày diễn ra giải
                  </label>
                  <input
                    type="date"
                    value={editEventDate}
                    onChange={(e) => setEditEventDate(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E6DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#111418] focus:border-[#E94E24] focus:outline-none"
                  />
                </div>
                <div className="flex items-end">
                  <label className="inline-flex w-full cursor-pointer items-center gap-2 rounded-xl border border-[#E8E6DF] bg-white px-3 py-2 text-xs font-bold text-[#111418]">
                    <input
                      type="checkbox"
                      checked={editIsPinned}
                      onChange={(e) => setEditIsPinned(e.target.checked)}
                      className="h-4 w-4 accent-[#E94E24]"
                    />
                    <Pin className="h-3.5 w-3.5 text-[#E94E24]" />
                    <span>Ghim lên đầu</span>
                  </label>
                </div>
              </div>

              {/* Đổi / Xóa ảnh bìa */}
              <div className="border-t border-[#E8E6DF] pt-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-[#111418]">
                    <ImagePlus className="h-3.5 w-3.5 text-[#E94E24]" />
                    <span>Ảnh bìa giải chạy</span>
                  </label>
                  {editCoverImage && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditCoverImage('');
                        setEditCoverDirty(true);
                      }}
                      className="cursor-pointer text-[11px] font-bold text-red-600 hover:underline"
                    >
                      Gỡ ảnh bìa
                    </button>
                  )}
                </div>

                <div className="mt-2 flex items-center gap-3">
                  {editCoverImage ? (
                    <img
                      src={editCoverImage}
                      alt="Ảnh bìa"
                      referrerPolicy="no-referrer"
                      className="h-16 w-28 shrink-0 rounded-xl border border-[#E8E6DF] object-cover"
                    />
                  ) : (
                    <div className="flex h-16 w-28 shrink-0 items-center justify-center rounded-xl border border-dashed border-[#D5D2C9] bg-white text-[10px] font-semibold text-[#5A6270]">
                      Chưa có bìa
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E94E24]/35 bg-[#FFF1EC] px-2.5 py-1.5 text-[11px] font-bold text-[#CC3D16] hover:bg-[#E94E24] hover:text-white">
                      {editCoverBusy ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <ImagePlus className="h-3 w-3" />
                      )}
                      <span>{editCoverBusy ? 'Đang nén...' : 'Tải ảnh mới'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        disabled={editCoverBusy}
                        onChange={(e) => {
                          handlePickCoverFile(e.target.files?.[0], 'edit');
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <input
                      type="url"
                      value={
                        editCoverImage.startsWith('data:') || editCoverImage.startsWith('/api/')
                          ? ''
                          : editCoverImage
                      }
                      onChange={(e) => {
                        setEditCoverImage(e.target.value);
                        setEditCoverDirty(true);
                      }}
                      placeholder="Hoặc dán link ảnh https:// / Google Drive"
                      className="w-full rounded-lg border border-[#E8E6DF] bg-white px-2.5 py-1.5 text-[11px] text-[#111418] focus:border-[#E94E24] focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>

            <p className="mt-4 text-xs font-extrabold text-[#111418]">Chế độ hiển thị &amp; truy cập</p>
            <div className="mt-2 space-y-2.5">
              {(
                [
                  {
                    key: 'public',
                    title: 'Công khai',
                    desc: 'Hiển thị bình thường trên photo.1a.com.vn cho mọi VĐV.',
                    icon: Globe,
                  },
                  {
                    key: 'unlisted',
                    title: 'Nội bộ (Link riêng + Mã PIN tùy chọn)',
                    desc: 'Ẩn khỏi trang chủ. Chỉ ai có link bí mật (và PIN nếu đặt) mới tìm được ảnh.',
                    icon: Link2,
                  },
                  {
                    key: 'private',
                    title: 'Riêng tư (Chỉ tài khoản nội bộ)',
                    desc: 'Ẩn hoàn toàn. Bắt buộc đăng nhập tài khoản quản trị/nhiếp ảnh gia mới tìm được.',
                    icon: Lock,
                  },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = editVis === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setEditVis(opt.key)}
                    className={`flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3 text-left transition ${
                      active
                        ? 'border-[#E94E24] bg-[#FFF8F5] ring-1 ring-[#E94E24]/30'
                        : 'border-[#E8E6DF] bg-[#FAF9F6] hover:bg-white'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        active ? 'bg-[#E94E24] text-white' : 'bg-white text-[#5A6270]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-xs font-extrabold text-[#111418]">{opt.title}</p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-[#5A6270]">
                        {opt.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {editVis === 'unlisted' && (
              <div className="mt-4 space-y-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#111418]">
                    Mã PIN / Mật khẩu giải (để trống = không cần PIN)
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={editPasscode}
                    onChange={(e) => setEditPasscode(e.target.value)}
                    placeholder="VD: DAR2026"
                    className="w-full rounded-xl border border-[#E8E6DF] bg-white px-3 py-2 text-xs font-semibold text-[#111418] focus:border-[#E94E24] focus:outline-none"
                  />
                </div>

                {editingVisAlbum.access_token && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold text-amber-950">Link bí mật hiện tại:</p>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        readOnly
                        value={buildShareLink({
                          ...editingVisAlbum,
                          visibility: 'unlisted',
                        })}
                        className="min-w-0 flex-1 rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-[#111418]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyShareLink({
                            ...editingVisAlbum,
                            visibility: 'unlisted',
                            access_passcode: editPasscode.trim(),
                          })
                        }
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-[#111418] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B33]"
                      >
                        <Copy className="h-3 w-3" />
                        Copy
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={visSaving}
                      onClick={() => handleSaveVisibility(true)}
                      className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-bold text-amber-900 underline hover:text-[#E94E24] disabled:opacity-50"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Tạo lại link bí mật mới (hủy link cũ)
                    </button>
                  </div>
                )}
              </div>
            )}

            {editVis === 'private' && (
              <div className="mt-4 space-y-2 rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] p-3.5">
                <p className="text-xs font-bold text-[#111418]">Ai được phép xem &amp; tìm giải này?</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setEditScope('all_accounts')}
                    className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      editScope === 'all_accounts'
                        ? 'bg-[#111418] text-white'
                        : 'border border-[#E8E6DF] bg-white text-[#5A6270]'
                    }`}
                  >
                    Mọi tài khoản nội bộ
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditScope('owner_only')}
                    className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      editScope === 'owner_only'
                        ? 'bg-[#111418] text-white'
                        : 'border border-[#E8E6DF] bg-white text-[#5A6270]'
                    }`}
                  >
                    Chỉ người tạo (@{editingVisAlbum.created_by}) &amp; Super Admin
                  </button>
                </div>
              </div>
            )}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingVisAlbum(null)}
                className="cursor-pointer rounded-xl border border-[#E8E6DF] bg-white px-4 py-2 text-xs font-bold text-[#111418] hover:bg-[#FAF9F6]"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={visSaving}
                onClick={() => handleSaveVisibility(false)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#E94E24] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#CC3D16] disabled:opacity-55"
              >
                {visSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Lưu thay đổi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: TẢI ẢNH MÃ QR (PNG) ================= */}
      <QrPosterModal
        album={qrAlbum}
        shareUrl={qrAlbum ? buildShareLink(qrAlbum) : ''}
        onClose={() => setQrAlbum(null)}
        onCopyLink={() => qrAlbum && handleCopyShareLink(qrAlbum)}
      />
    </div>
  );
}
