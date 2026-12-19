import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Coffee,
  Copy,
  Crown,
  Database,
  ExternalLink,
  FolderPlus,
  Globe,
  Hash,
  HelpCircle,
  History,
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
  SlidersHorizontal,
  Stamp,
  Trash2,
  Trophy,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useToast } from '../components/ToastProvider';
import { apiFetch } from '../utils/api';
import { compressCoverImageToDataUrl } from '../utils/image';
import { compressWatermarkLogoToDataUrl } from '../utils/watermark';
import { QrPosterModal } from './QrPosterModal';
import {
  StatusBadge,
  VisibilityBadge,
  countValidDriveLinks,
} from './components/AdminBadges';
import { AdminAuthView } from './components/AdminAuthView';
import { AdminAuditTab } from './components/AdminAuditTab';
import { AdminGuideTab } from './components/AdminGuideTab';
import { AdminUsersTab } from './components/AdminUsersTab';
import { AdminPasswordTab } from './components/AdminPasswordTab';
import { AlbumEditModal } from './components/AlbumEditModal';
import {
  AdminAlbum,
  AdminAlbumSource,
  AdminAppSettings,
  AdminCapabilities,
  AdminMeResponse,
  AdminRole,
  AdminUser,
  AlbumVisibility,
  AuditLogEntry,
  CollaboratorOption,
  PhotographerTier,
  PineconeQuotaInfo,
  PrivateAlbumScope,
  WatermarkPosition,
} from './types';

type AdminTab = 'overview' | 'albums' | 'guide' | 'users' | 'audit' | 'password';
type AlbumStatusFilter = 'all' | 'active' | 'done' | 'error';
type AddMode = 'new' | 'existing';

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
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<AdminRole>('photographer');
  const [newTier, setNewTier] = useState<PhotographerTier>('free');
  const [newExpiresAt, setNewExpiresAt] = useState('');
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
    enable_watermark: true,
    enable_donate: true,
    enable_tiers: true,
    require_approval: false,
    enable_auto_expire: false,
    maintenance_mode: false,
  });
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [pineconeQuota, setPineconeQuota] = useState<PineconeQuotaInfo | null>(null);
  const [qrAlbum, setQrAlbum] = useState<AdminAlbum | null>(null);
  const [guideModalOpen, setGuideModalOpen] = useState(false);

  // Thông tin bổ sung & chế độ hiển thị khi tạo giải mới
  const [newEventDate, setNewEventDate] = useState('');
  const [newIsPinned, setNewIsPinned] = useState(false);
  const [newCoverImage, setNewCoverImage] = useState('');
  const [newCoverBusy, setNewCoverBusy] = useState(false);
  const [newVisibility, setNewVisibility] = useState<AlbumVisibility>('public');
  const [newAccessPasscode, setNewAccessPasscode] = useState('');
  const [newPrivateScope, setNewPrivateScope] = useState<PrivateAlbumScope>('all_accounts');

  // Modal cài đặt giải chạy (tên hiển thị, ngày, ghim, ảnh bìa, watermark, donate, chế độ hiển thị)
  const [editingVisAlbum, setEditingVisAlbum] = useState<AdminAlbum | null>(null);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editEventDate, setEditEventDate] = useState('');
  const [editIsPinned, setEditIsPinned] = useState(false);
  const [editCoverImage, setEditCoverImage] = useState('');
  const [editCoverDirty, setEditCoverDirty] = useState(false);
  const [editCoverBusy, setEditCoverBusy] = useState(false);
  const [editWatermarkEnabled, setEditWatermarkEnabled] = useState(false);
  const [editWatermarkImage, setEditWatermarkImage] = useState('');
  const [editWatermarkDirty, setEditWatermarkDirty] = useState(false);
  const [editWatermarkBusy, setEditWatermarkBusy] = useState(false);
  const [editWatermarkPosition, setEditWatermarkPosition] =
    useState<WatermarkPosition>('bottom-right');
  const [editWatermarkOpacity, setEditWatermarkOpacity] = useState(85);
  const [editWatermarkScale, setEditWatermarkScale] = useState(18);
  const [editDonateEnabled, setEditDonateEnabled] = useState(false);
  const [editDonateBankCode, setEditDonateBankCode] = useState('');
  const [editDonateAccountNo, setEditDonateAccountNo] = useState('');
  const [editDonateAccountName, setEditDonateAccountName] = useState('');
  const [editDonateMessage, setEditDonateMessage] = useState('');
  const [editVis, setEditVis] = useState<AlbumVisibility>('public');
  const [editPasscode, setEditPasscode] = useState('');
  const [editScope, setEditScope] = useState<PrivateAlbumScope>('all_accounts');
  const [editOwner, setEditOwner] = useState('');
  const [editCollaborators, setEditCollaborators] = useState<string[]>([]);
  const [collaboratorOptions, setCollaboratorOptions] = useState<CollaboratorOption[]>([]);
  const [visSaving, setVisSaving] = useState(false);

  // Nhật ký thao tác (chỉ Super Admin)
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditQuery, setAuditQuery] = useState('');

  const loadSession = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await apiFetch<AdminMeResponse>('/api/admin/me');
      setNeedsBootstrap(data.needsBootstrap);
      setUser(data.authenticated ? data.user : null);
      setCapabilities(data.capabilities);
    } catch {
      if (!silent) setUser(null);
    } finally {
      if (!silent) setLoading(false);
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

  const loadCollaborators = useCallback(async () => {
    try {
      const data = await apiFetch<{ collaborators: CollaboratorOption[] }>(
        '/api/admin/collaborators'
      );
      setCollaboratorOptions(data.collaborators || []);
    } catch {
      setCollaboratorOptions([]);
    }
  }, []);

  const loadAuditLogs = useCallback(async () => {
    setAuditLoading(true);
    try {
      const data = await apiFetch<{ logs: AuditLogEntry[] }>('/api/admin/audit-logs?limit=200');
      setAuditLogs(data.logs || []);
    } catch {
      // Chỉ Super Admin mới có quyền xem nhật ký
    } finally {
      setAuditLoading(false);
    }
  }, []);

  const handleToggleSetting = async (key: keyof AdminAppSettings) => {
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
      const labelMap: Record<keyof AdminAppSettings, [string, string]> = {
        allow_all_albums: [
          'Đã BẬT tùy chọn "Tất cả giải chạy".',
          'Đã ẨN (Tắt) tùy chọn "Tất cả giải chạy".',
        ],
        enable_bib_search: [
          'Đã BẬT tìm kiếm bổ sung bằng Số BIB.',
          'Đã TẮT tìm kiếm bằng Số BIB.',
        ],
        enable_watermark: [
          'Đã BẬT đóng Logo / Watermark toàn hệ thống.',
          'Đã TẮT đóng Logo / Watermark toàn hệ thống.',
        ],
        enable_donate: [
          'Đã BẬT "Mời cà phê" (VietQR) toàn hệ thống.',
          'Đã TẮT "Mời cà phê" (VietQR) toàn hệ thống.',
        ],
        enable_tiers: [
          'Đã BẬT chế độ Phân hạng NAG (Free / Pro / Event).',
          'Đã TẮT chế độ Phân hạng — toàn bộ NAG được dùng full tính năng không giới hạn.',
        ],
        require_approval: [
          'Đã BẬT bắt buộc duyệt giải mới (chờ Super Admin duyệt trước khi hiện trang chủ).',
          'Đã TẮT bắt buộc duyệt — giải mới tự động hiển thị ngay.',
        ],
        enable_auto_expire: [
          'Đã BẬT tự động ẩn các giải quá ngày hết hạn khỏi trang chủ.',
          'Đã TẮT tự động ẩn giải quá hạn.',
        ],
        maintenance_mode: [
          'Đã BẬT Chế độ bảo trì — trang chủ hiển thị thông báo tạm ngưng (chỉ /admin vào được).',
          'Đã TẮT Chế độ bảo trì — trang chủ hoạt động bình thường trở lại.',
        ],
      };
      toast.success(res.settings[key] ? labelMap[key][0] : labelMap[key][1]);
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
    loadCollaborators();
    if (user.role === 'super_admin') {
      loadUsers();
      loadAuditLogs();
    }
  }, [user, loadAlbums, loadSettings, loadCollaborators, loadUsers, loadAuditLogs]);

  useEffect(() => {
    if (activeTab === 'audit' && user?.role === 'super_admin') {
      loadAuditLogs();
    }
  }, [activeTab, user, loadAuditLogs]);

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
      void loadSession(true);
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
    setCapabilities((prev) => ({
      ...prev,
      modalIndexerReady: false,
      driveApiKeyReady: false,
    }));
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

  const handlePickWatermarkFile = async (file: File | undefined) => {
    if (!file) return;
    setEditWatermarkBusy(true);
    try {
      const dataUrl = await compressWatermarkLogoToDataUrl(file);
      setEditWatermarkImage(dataUrl);
      setEditWatermarkDirty(true);
      toast.success('Đã nén logo Watermark giữ nền trong suốt!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể đọc file logo Watermark.');
    } finally {
      setEditWatermarkBusy(false);
    }
  };

  const handleOpenVisibilityModal = (album: AdminAlbum) => {
    setEditingVisAlbum(album);
    setEditDisplayName(album.display_name || album.album_name);
    setEditEventDate(album.event_date || '');
    setEditIsPinned(Boolean(album.is_pinned));
    setEditCoverImage(album.cover_image_url || '');
    setEditCoverDirty(false);
    setEditWatermarkEnabled(Boolean(album.watermark_enabled));
    setEditWatermarkImage(album.watermark_image_url || '');
    setEditWatermarkDirty(false);
    setEditWatermarkPosition(album.watermark_position || 'bottom-right');
    setEditWatermarkOpacity(album.watermark_opacity ?? 85);
    setEditWatermarkScale(album.watermark_scale ?? 18);
    setEditDonateEnabled(Boolean(album.donate_enabled));
    setEditDonateBankCode(album.donate_bank_code || '');
    setEditDonateAccountNo(album.donate_account_no || '');
    setEditDonateAccountName(album.donate_account_name || '');
    setEditDonateMessage(album.donate_message || '');
    setEditVis(album.visibility || 'public');
    setEditPasscode(album.access_passcode || '');
    setEditScope(album.private_scope || 'all_accounts');
    setEditOwner(album.created_by || '');
    setEditCollaborators(album.collaborators || []);
  };

  const handleToggleCollaborator = (username: string) => {
    const uname = username.trim().toLowerCase();
    setEditCollaborators((prev) =>
      prev.includes(uname) ? prev.filter((u) => u !== uname) : [...prev, uname]
    );
  };

  const handleSaveVisibility = async (regenerateToken = false) => {
    if (!editingVisAlbum || visSaving) return;
    setVisSaving(true);
    try {
      const patchPayload: Record<string, unknown> = {
        display_name: editDisplayName.trim(),
        event_date: editEventDate.trim(),
        is_pinned: editIsPinned,
        watermark_enabled: editWatermarkEnabled,
        watermark_position: editWatermarkPosition,
        watermark_opacity: editWatermarkOpacity,
        watermark_scale: editWatermarkScale,
        donate_enabled: editDonateEnabled,
        donate_bank_code: editDonateBankCode.trim(),
        donate_account_no: editDonateAccountNo.trim(),
        donate_account_name: editDonateAccountName.trim(),
        donate_message: editDonateMessage.trim(),
        visibility: editVis,
        access_passcode: editVis === 'unlisted' ? editPasscode.trim() : '',
        private_scope: editScope,
        regenerate_token: regenerateToken,
        collaborators: editCollaborators,
      };
      if (user?.role === 'super_admin' && editOwner.trim()) {
        patchPayload.created_by = editOwner.trim();
      }
      if (editCoverDirty) {
        patchPayload.cover_image = editCoverImage.trim();
      }
      if (editWatermarkDirty) {
        patchPayload.watermark_image = editWatermarkImage.trim();
      }

      const res = await apiFetch<{
        ok: boolean;
        display_name: string;
        event_date: string;
        is_pinned: boolean;
        cover_image_url?: string;
        watermark_enabled?: boolean;
        watermark_image_url?: string;
        watermark_position?: WatermarkPosition;
        watermark_opacity?: number;
        watermark_scale?: number;
        donate_enabled?: boolean;
        donate_bank_code?: string;
        donate_account_no?: string;
        donate_account_name?: string;
        donate_message?: string;
        visibility: AlbumVisibility;
        access_token: string;
        access_passcode: string;
        private_scope: PrivateAlbumScope;
        created_by?: string;
        collaborators?: string[];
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
        watermark_enabled: res.watermark_enabled ?? editWatermarkEnabled,
        watermark_image_url: res.watermark_image_url ?? editingVisAlbum.watermark_image_url,
        watermark_position: res.watermark_position ?? editWatermarkPosition,
        watermark_opacity: res.watermark_opacity ?? editWatermarkOpacity,
        watermark_scale: res.watermark_scale ?? editWatermarkScale,
        donate_enabled: res.donate_enabled ?? editDonateEnabled,
        donate_bank_code: res.donate_bank_code ?? editDonateBankCode,
        donate_account_no: res.donate_account_no ?? editDonateAccountNo,
        donate_account_name: res.donate_account_name ?? editDonateAccountName,
        donate_message: res.donate_message ?? editDonateMessage,
        visibility: res.visibility,
        access_token: res.access_token,
        access_passcode: res.access_passcode,
        private_scope: res.private_scope,
        created_by: res.created_by ?? editingVisAlbum.created_by,
        collaborators: res.collaborators ?? editCollaborators,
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

  const handleApproveAlbum = async (album: AdminAlbum) => {
    if (user?.role !== 'super_admin') return;
    const key = `approve:${album.id}`;
    setBusyKey(key);
    try {
      await apiFetch(`/api/admin/albums/${album.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ approval_status: 'active' }),
      });
      setAlbums((prev) =>
        prev.map((a) => (a.id === album.id ? { ...a, approval_status: 'active' } : a))
      );
      toast.success(`Đã duyệt giải "${album.display_name || album.album_name}" — đã hiển thị trên trang chủ!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không duyệt được giải.');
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
          email: newEmail,
          password: newPassword,
          role: newRole,
          tier: newRole === 'super_admin' ? 'event' : newTier,
          expires_at: newExpiresAt,
        }),
      });
      setNewUsername('');
      setNewDisplayName('');
      setNewEmail('');
      setNewPassword('');
      setNewRole('photographer');
      setNewTier('free');
      setNewExpiresAt('');
      toast.success('Đã tạo tài khoản mới kèm API Key riêng.');
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tạo được tài khoản.');
    } finally {
      setUserSubmitting(false);
    }
  };

  const handleEditUserEmail = async (target: AdminUser) => {
    const nextEmail = window.prompt(
      `Nhập email đăng nhập / khôi phục cho "@${target.username}" (để trống nếu muốn gỡ email):`,
      target.email || ''
    );
    if (nextEmail === null) return;
    try {
      await apiFetch(`/api/admin/users/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ email: nextEmail.trim() }),
      });
      toast.success(
        nextEmail.trim()
          ? `Đã cập nhật email cho @${target.username}: ${nextEmail.trim()}.`
          : `Đã gỡ email khỏi @${target.username}.`
      );
      if (target.id === user?.id) {
        setUser((prev) => (prev ? { ...prev, email: nextEmail.trim().toLowerCase() } : prev));
      }
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không cập nhật được email.');
    }
  };

  const handleChangeUserTier = async (target: AdminUser, nextTier: PhotographerTier) => {
    try {
      await apiFetch(`/api/admin/users/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ tier: nextTier }),
      });
      toast.success(`Đã đổi hạng @${target.username} sang ${nextTier.toUpperCase()}.`);
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không đổi được hạng NAG.');
    }
  };

  const handleChangeUserExpiry = async (target: AdminUser, nextExpiresAt: string) => {
    try {
      await apiFetch(`/api/admin/users/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ expires_at: nextExpiresAt }),
      });
      toast.success(
        nextExpiresAt
          ? `Đã cập nhật hạn dùng @${target.username}: ${nextExpiresAt}.`
          : `Đã bỏ giới hạn ngày hết hạn cho @${target.username}.`
      );
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không cập nhật được ngày hết hạn.');
    }
  };

  const handleRegenerateApiKey = async (target: AdminUser) => {
    if (!window.confirm(`Tạo lại API Key mới cho @${target.username}? Key cũ sẽ không còn hiệu lực.`)) {
      return;
    }
    try {
      await apiFetch(`/api/admin/users/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ regenerate_api_key: true }),
      });
      toast.success(`Đã cấp API Key mới cho @${target.username}.`);
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tạo lại được API Key.');
    }
  };

  const handleCopyApiKey = async (apiKey: string) => {
    try {
      await navigator.clipboard.writeText(apiKey);
      toast.success('Đã sao chép API Key!');
    } catch {
      window.prompt('Sao chép API Key:', apiKey);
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
        u.username.toLowerCase().includes(q) ||
        u.display_name.toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q)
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
      <div className="flex min-h-dvh items-center justify-center bg-[#F8F7F4] text-sm text-[#4B5360]">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#C93B14]" />
        Đang tải trang quản trị RunROOE...
      </div>
    );
  }

  // Chưa gắn D1 hoặc chưa đăng nhập
  if (!capabilities.d1Ready || !user) {
    return (
      <AdminAuthView
        d1Ready={capabilities.d1Ready}
        needsBootstrap={needsBootstrap}
        authUsername={authUsername}
        authDisplayName={authDisplayName}
        authPassword={authPassword}
        authError={authError}
        authSubmitting={authSubmitting}
        onUsernameChange={setAuthUsername}
        onDisplayNameChange={setAuthDisplayName}
        onPasswordChange={setAuthPassword}
        onSubmit={handleBootstrapOrLogin}
      />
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
    { key: 'guide', label: 'Hướng dẫn', short: 'Hướng dẫn', icon: BookOpen },
    ...(user.role === 'super_admin'
      ? [
          { key: 'users' as AdminTab, label: 'Tài khoản', short: 'Tài khoản', icon: Users, count: users.length },
          { key: 'audit' as AdminTab, label: 'Nhật ký', short: 'Nhật ký', icon: History },
        ]
      : []),
    { key: 'password', label: 'Bảo mật & Email', short: 'Bảo mật', icon: KeyRound },
  ];

  // Danh sách các nguồn Drive con khi mở rộng 1 giải chạy (dùng chung Desktop + Mobile)
  const renderSourcesList = (alb: AdminAlbum) => {
    const sources = alb.sources || [];
    if (sources.length === 0) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[#D8D5CC] bg-[#FAF9F6] px-3.5 py-3 text-xs text-[#4B5360]">
          <span>Giải chạy này được đồng bộ từ Pinecone và chưa gắn link Google Drive nào.</span>
          <button
            type="button"
            onClick={() => handleOpenAddLinksForAlbum(alb)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#C93B14] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#B8330F]"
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
              className="flex flex-col gap-2.5 rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link2 className="h-3.5 w-3.5 shrink-0 text-[#C93B14]" />
                  <span className="truncate text-xs font-extrabold text-[#111418]">
                    {src.source_label || src.drive_folder_id}
                  </span>
                  <StatusBadge status={src.status} />
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] tabular-nums text-[#4B5360]">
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
                      className="h-full rounded-full bg-[#C93B14] transition-all"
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
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DFDCD3] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111418] hover:bg-[#F1EFE9]"
                >
                  <ExternalLink className="h-3 w-3 text-[#4B5360]" />
                  Drive
                </a>

                {src.status !== 'indexing' &&
                  src.status !== 'queued' &&
                  (user.role === 'super_admin' ||
                    alb.created_by === user.username ||
                    src.created_by === user.username) && (
                    <button
                      type="button"
                      disabled={isSrcBusy}
                      onClick={() => handleResyncAlbum(alb, src)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#DFDCD3] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111418] hover:bg-[#FFF1EC] hover:text-[#B8330F] disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3 w-3 ${isSrcBusy ? 'animate-spin' : ''}`} />
                      Quét lại
                    </button>
                  )}

                {(user.role === 'super_admin' || src.created_by === user.username) && (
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
    const isSuperAdmin = user.role === 'super_admin';
    const switches: Array<{
      key: keyof AdminAppSettings;
      icon: typeof SlidersHorizontal;
      title: string;
      onBadge: string;
      offBadge: string;
      desc: string;
      danger?: boolean;
    }> = [
      {
        key: 'enable_tiers',
        icon: Crown,
        title: 'Bật chế độ Phân hạng NAG (enable_tiers)',
        onBadge: 'Đang bật (Free / Pro / Event)',
        offBadge: 'Đang tắt (Full không giới hạn)',
        desc: 'Khi TẮT, toàn bộ Nhiếp ảnh gia được dùng full tính năng không giới hạn (tiện chạy thử nghiệm / miễn phí toàn bộ).',
      },
      {
        key: 'require_approval',
        icon: CheckCircle2,
        title: 'Bắt buộc duyệt giải mới (require_approval)',
        onBadge: 'Đang bật (Chờ duyệt)',
        offBadge: 'Đang tắt (Tự động duyệt)',
        desc: 'Khi BẬT, giải mới do Nhiếp ảnh gia tạo sẽ ở trạng thái Chờ duyệt và chỉ hiện trên trang chủ sau khi Super Admin bấm Duyệt.',
      },
      {
        key: 'enable_donate',
        icon: Coffee,
        title: 'Bật "Mời cà phê" VietQR (enable_donate)',
        onBadge: 'Đang bật',
        offBadge: 'Đang tắt toàn web',
        desc: 'Tắt/bật toàn bộ tính năng tạo mã VietQR động trên trang tìm ảnh (tự ẩn nếu giải để trống số tài khoản).',
      },
      {
        key: 'enable_watermark',
        icon: Stamp,
        title: 'Bật đóng Logo / Watermark (enable_watermark)',
        onBadge: 'Đang bật',
        offBadge: 'Đang tắt toàn web',
        desc: 'Tắt/bật tính năng ghép logo bằng Canvas khi VĐV xem và tải ảnh gốc (ảnh trên Google Drive luôn sạch 100%).',
      },
      {
        key: 'enable_auto_expire',
        icon: Clock,
        title: 'Tự động ẩn giải quá hạn (enable_auto_expire)',
        onBadge: 'Đang bật',
        offBadge: 'Đang tắt',
        desc: 'Khi BẬT, tự động ẩn các giải đã qua ngày hết hạn (30/90/180 ngày theo hạng NAG) khỏi trang chủ.',
      },
      {
        key: 'maintenance_mode',
        icon: Wrench,
        title: 'Chế độ bảo trì (maintenance_mode)',
        onBadge: 'ĐANG BẢO TRÌ',
        offBadge: 'Hoạt động bình thường',
        desc: 'Khi BẬT, trang chủ hiển thị thông báo bảo trì tạm thời cho VĐV (chỉ trang /admin vẫn truy cập được).',
        danger: true,
      },
      {
        key: 'allow_all_albums',
        icon: SlidersHorizontal,
        title: 'Tùy chọn "Tất cả giải chạy" trên trang tìm ảnh',
        onBadge: 'Đang hiển thị',
        offBadge: 'Đang ẩn',
        desc: 'Khi TẮT (mặc định), VĐV chọn trực tiếp từng giải chạy để tìm nhanh và chính xác hơn.',
      },
      {
        key: 'enable_bib_search',
        icon: Hash,
        title: 'Tìm kiếm bổ sung bằng Số BIB (OCR)',
        onBadge: 'Đang bật',
        offBadge: 'Đang tắt',
        desc: 'Khi BẬT, trang chủ hiện thêm ô nhập Số BIB và Modal chạy OCR đọc số áo khi quét ảnh.',
      },
    ];

    const activeCount = switches.filter((sw) => appSettings[sw.key]).length;

    return (
      <section className="overflow-hidden rounded-2xl border border-[#DFDCD3] bg-white shadow-[0_1px_2px_rgba(17,20,24,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DFDCD3] bg-[#FAF9F6] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <Settings2 className="h-4 w-4 shrink-0 text-[#C93B14]" aria-hidden="true" />
            <h2 className="text-sm font-extrabold text-[#111418]">
              Cài đặt hệ thống (Feature Flags — Super Admin)
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[#E8F7F0] px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-[#097947]">
              {activeCount}/{switches.length} đang bật
            </span>
            <span className="hidden text-[11px] font-medium text-[#4B5360] sm:inline">
              • Áp dụng ngay cho toàn web
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 p-4 md:grid-cols-2 sm:p-5">
          {switches.map((sw) => {
            const Icon = sw.icon;
            const checked = appSettings[sw.key];
            return (
              <div
                key={sw.key}
                className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3.5 transition-colors ${
                  sw.danger && checked
                    ? 'border-red-200 bg-red-50/50'
                    : checked
                      ? 'border-[#DFDCD3] bg-white'
                      : 'border-[#DFDCD3] bg-[#FAF9F6]/70'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2">
                    <span
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                        sw.danger && checked
                          ? 'bg-red-100 text-[#B91C1C]'
                          : checked
                            ? 'bg-[#E8F7F0] text-[#097947]'
                            : 'bg-[#F2F0EA] text-[#4B5360]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-xs font-extrabold leading-snug text-[#111418] sm:text-[13px]">
                        {sw.title}
                      </h3>
                      <span
                        className={`mt-1 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          checked
                            ? sw.danger
                              ? 'bg-red-100 text-[#B91C1C]'
                              : 'bg-[#E8F7F0] text-[#097947]'
                            : 'bg-[#F2F0EA] text-[#4B5360]'
                        }`}
                      >
                        {checked ? sw.onBadge : sw.offBadge}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    aria-label={sw.title}
                    disabled={!isSuperAdmin || settingsSaving}
                    onClick={() => handleToggleSetting(sw.key)}
                    className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
                      checked
                        ? sw.danger
                          ? 'bg-[#B91C1C]'
                          : 'bg-[#097947]'
                        : 'bg-[#C8C4B8]'
                    } ${isSuperAdmin ? 'cursor-pointer' : ''}`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                        checked ? 'translate-x-5.5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>

                <p className="text-xs leading-relaxed text-[#4B5360]">{sw.desc}</p>
              </div>
            );
          })}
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
      pct >= 90 ? 'bg-red-600' : pct >= 70 ? 'bg-amber-500' : 'bg-[#097947]';
    const badgeClass =
      pct >= 90
        ? 'bg-red-100 text-red-700'
        : pct >= 70
          ? 'bg-amber-100 text-amber-900'
          : 'bg-[#E8F7F0] text-[#097947]';
    const statusText =
      pct >= 90 ? 'Sắp đầy — nên dọn giải cũ' : pct >= 70 ? 'Đã dùng khá nhiều' : 'Rất rộng rãi (0đ)';

    return (
      <section className="rounded-2xl border border-[#DFDCD3] bg-white p-4 shadow-[0_1px_2px_rgba(17,20,24,0.03)] sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[#C93B14]" />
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

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#4B5360]">
          <span className="tabular-nums">
            Đã dùng:{' '}
            <strong className="text-[#111418]">{totalVectors.toLocaleString('vi-VN')}</strong> / ~
            {capacity.toLocaleString('vi-VN')} vector khuôn mặt
          </span>
          <span className="tabular-nums">
            Còn trống ~<strong className="text-[#097947]">{remaining.toLocaleString('vi-VN')}</strong>{' '}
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

      {user.role === 'super_admin' && appSettings.maintenance_mode && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-[#B91C1C]">
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>Chế độ bảo trì đang BẬT</strong> — Trang chủ đang tạm ẩn với VĐV.
            </span>
          </div>
          <button
            type="button"
            disabled={settingsSaving}
            onClick={() => handleToggleSetting('maintenance_mode')}
            className="cursor-pointer rounded-lg bg-[#B91C1C] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-red-800 disabled:opacity-60"
          >
            Tắt bảo trì ngay
          </button>
        </div>
      )}

      {/* ================= TAB: TỔNG QUAN ================= */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-xl font-extrabold text-[#111418]">Tổng quan hệ thống RunROOE</h1>
            <p className="text-xs text-[#4B5360]">
              Theo dõi kho ảnh chạy bộ, các nguồn Google Drive và trạng thái hạ tầng.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#DFDCD3] bg-white p-4">
              <div className="flex items-center justify-between text-[#4B5360]">
                <span className="text-[11px] font-bold uppercase">Giải / Nguồn Drive</span>
                <Trophy className="h-4 w-4 text-[#C93B14]" />
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#111418]">
                {albums.length}{' '}
                <span className="text-sm font-semibold text-[#4B5360]">
                  / {kpis.totalSources} link
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-[#4B5360]">
                {kpis.activeJobs > 0 ? `${kpis.activeJobs} đang quét` : 'Đều sẵn sàng'}
              </p>
            </div>

            <div className="rounded-2xl border border-[#DFDCD3] bg-white p-4">
              <div className="flex items-center justify-between text-[#4B5360]">
                <span className="text-[11px] font-bold uppercase">Ảnh đã quét</span>
                <Images className="h-4 w-4 text-[#C93B14]" />
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#111418]">
                {kpis.totalPhotos.toLocaleString('vi-VN')}
              </p>
              <p className="mt-0.5 text-[11px] text-[#4B5360]">Lưu gốc trên Google Drive</p>
            </div>

            <div className="rounded-2xl border border-[#DFDCD3] bg-white p-4">
              <div className="flex items-center justify-between text-[#4B5360]">
                <span className="text-[11px] font-bold uppercase">Khuôn mặt</span>
                <ScanFace className="h-4 w-4 text-[#097947]" />
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#111418]">
                {kpis.totalFaces.toLocaleString('vi-VN')}
              </p>
              <p className="mt-0.5 text-[11px] text-[#4B5360]">Vector 512d trên Pinecone</p>
            </div>

            <div className="rounded-2xl border border-[#DFDCD3] bg-white p-4">
              <div className="flex items-center justify-between text-[#4B5360]">
                <span className="text-[11px] font-bold uppercase">Tên miền</span>
                <Globe className="h-4 w-4 text-[#111418]" />
              </div>
              <p className="mt-2 truncate text-sm font-extrabold text-[#111418]">
                photo.1a.com.vn
              </p>
              <p className="mt-1 text-[11px] text-[#4B5360]">
                {capabilities.canonicalRedirect ? 'Redirect 301 đang bật' : 'Chờ xác thực CNAME'}
              </p>
            </div>
          </div>

          {user.role === 'super_admin' && renderPineconeQuotaCard()}

          {user.role === 'super_admin' && renderDisplaySettingsCard()}

          <div className={`grid gap-4 ${user.role === 'super_admin' ? 'lg:grid-cols-2' : ''}`}>
            {user.role === 'super_admin' && (
              <section className="rounded-2xl border border-[#DFDCD3] bg-white p-5">
                <h2 className="mb-3 text-sm font-extrabold text-[#111418]">Trạng thái hạ tầng</h2>
                <div className="divide-y divide-[#E6E3DA] text-xs">
                  {[
                    { label: 'Cloudflare D1 (ADMIN_DB)', ok: capabilities.d1Ready },
                    { label: 'Modal.com Background Indexer', ok: capabilities.modalIndexerReady },
                    { label: 'Google Drive API Key', ok: capabilities.driveApiKeyReady },
                  ].map((row) => (
                    <div key={row.label} className="flex items-center justify-between py-2.5">
                      <span className="font-semibold text-[#111418]">{row.label}</span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          row.ok ? 'bg-[#E8F7F0] text-[#097947]' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {row.ok ? 'Hoạt động' : 'Chưa cấu hình'}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="rounded-2xl border border-[#DFDCD3] bg-white p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-[#111418]">Giải chạy gần nhất</h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('albums')}
                  className="cursor-pointer text-xs font-bold text-[#C93B14] hover:underline"
                >
                  Quản lý tất cả →
                </button>
              </div>
              {albums.length === 0 ? (
                <p className="text-xs text-[#4B5360]">Chưa có giải chạy nào.</p>
              ) : (
                <div className="divide-y divide-[#E6E3DA] text-xs">
                  {albums.slice(0, 4).map((a) => {
                    const photos = a.total_photos || a.indexed_photos || 0;
                    const faces = Math.max(a.pinecone_faces, a.indexed_faces);
                    return (
                      <div key={a.id} className="flex items-center justify-between gap-2 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate font-bold text-[#111418]">
                            {a.display_name || a.album_name}
                          </p>
                          <p className="text-[11px] tabular-nums text-[#4B5360]">
                            {a.sources?.length || 0} nguồn Drive •{' '}
                            {photos > 0
                              ? `${photos.toLocaleString('vi-VN')} ảnh`
                              : `${faces.toLocaleString('vi-VN')} mặt`}
                            {photos > 0 && faces > 0
                              ? ` • ${faces.toLocaleString('vi-VN')} mặt`
                              : ''}
                          </p>
                        </div>
                        <StatusBadge status={a.status} />
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* ================= TAB: ALBUM & NHIỀU LINK GOOGLE DRIVE ================= */}
      {activeTab === 'albums' && (
        <div className="space-y-5">
          {/* Form nạp 1 hoặc nhiều link Drive (tạo giải mới hoặc ghép vào giải có sẵn) */}
          <section
            ref={formSectionRef}
            className="rounded-2xl border border-[#DFDCD3] bg-white p-4 shadow-[0_1px_3px_rgba(17,20,24,0.04)] sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 className="text-base font-extrabold text-[#111418] sm:text-lg">
                  Nạp Link Google Drive vào Giải chạy
                </h1>
                <p className="mt-0.5 text-xs text-[#4B5360]">
                  Hỗ trợ dán <strong>1 hoặc nhiều link Drive (mỗi dòng 1 link)</strong> cho cùng 1
                  giải chạy — VĐV tìm 1 lần ra ảnh của mọi nhiếp ảnh gia.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setGuideModalOpen(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3 py-1.5 text-xs font-bold text-[#111418] transition hover:border-[#C93B14]/40 hover:bg-[#FFF1EC] hover:text-[#B8330F]"
                >
                  <HelpCircle className="h-3.5 w-3.5 text-[#C93B14]" />
                  <span>Hướng dẫn tạo giải</span>
                </button>

                <div className="inline-flex rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] p-1 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setAddMode('new')}
                    className={`cursor-pointer rounded-lg px-3 py-1.5 transition ${
                      addMode === 'new'
                        ? 'bg-[#111418] text-white'
                        : 'text-[#4B5360] hover:text-[#111418]'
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
                        ? 'bg-[#C93B14] text-white'
                        : 'text-[#4B5360] hover:text-[#111418]'
                    }`}
                  >
                    Thêm vào giải đã có
                  </button>
                </div>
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
                      className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#C93B14] focus:bg-white focus:outline-none"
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
                      className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3.5 py-2.5 text-sm font-semibold text-[#111418] focus:border-[#C93B14] focus:bg-white focus:outline-none"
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
                    className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#C93B14] focus:bg-white focus:outline-none disabled:opacity-55"
                  />
                </div>
              </div>

              {addMode === 'new' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-[#111418]">
                      <Calendar className="h-3.5 w-3.5 text-[#C93B14]" />
                      Ngày diễn ra giải (tùy chọn — dùng sắp xếp giải mới nhất lên đầu)
                    </label>
                    <input
                      type="date"
                      value={newEventDate}
                      onChange={(e) => setNewEventDate(e.target.value)}
                      className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3.5 py-2 text-sm focus:border-[#C93B14] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div className="flex items-end pb-1.5">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3.5 py-2 text-xs font-bold text-[#111418] hover:bg-white">
                      <input
                        type="checkbox"
                        checked={newIsPinned}
                        onChange={(e) => setNewIsPinned(e.target.checked)}
                        className="h-4 w-4 accent-[#E94E24]"
                      />
                      <Pin className="h-3.5 w-3.5 text-[#C93B14]" />
                      <span>Ghim giải này lên đầu trang chủ</span>
                    </label>
                  </div>

                  {/* Ảnh bìa giải chạy */}
                  <div className="sm:col-span-2 rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-1.5 text-xs font-extrabold text-[#111418]">
                        <ImagePlus className="h-3.5 w-3.5 text-[#C93B14]" />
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
                          className="h-20 w-36 shrink-0 rounded-xl border border-[#DFDCD3] object-cover"
                        />
                      ) : (
                        <div className="flex h-20 w-36 shrink-0 items-center justify-center rounded-xl border border-dashed border-[#D5D2C9] bg-white text-[11px] font-semibold text-[#4B5360]">
                          Chưa có ảnh bìa
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#C93B14]/35 bg-[#FFF1EC] px-3 py-1.5 text-xs font-bold text-[#B8330F] hover:bg-[#C93B14] hover:text-white">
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
                          <span className="text-[11px] text-[#4B5360]">
                            Tự nén siêu nhẹ WebP/JPG (~50KB) • hoặc dán link ảnh:
                          </span>
                        </div>

                        <input
                          type="url"
                          value={newCoverImage.startsWith('data:') ? '' : newCoverImage}
                          onChange={(e) => setNewCoverImage(e.target.value)}
                          placeholder="Hoặc dán link ảnh https://... hoặc link file Google Drive"
                          className="w-full rounded-xl border border-[#DFDCD3] bg-white px-3 py-1.5 text-xs text-[#111418] focus:border-[#C93B14] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {addMode === 'new' && (
                <div className="rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] p-3.5 space-y-3">
                  <div>
                    <p className="text-xs font-extrabold text-[#111418]">Chế độ hiển thị giải chạy</p>
                    <p className="mt-0.5 text-[11px] text-[#4B5360]">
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
                              ? 'border-[#C93B14] bg-white ring-1 ring-[#E94E24]/30'
                              : 'border-[#DFDCD3] bg-white/60 hover:bg-white'
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                              active
                                ? 'bg-[#FFF1EC] text-[#C93B14]'
                                : 'bg-[#F1EFE9] text-[#4B5360]'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-[#111418]">{opt.title}</p>
                            <p className="mt-0.5 text-[11px] leading-snug text-[#4B5360]">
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
                        className="w-full rounded-xl border border-[#DFDCD3] bg-white px-3.5 py-2 text-xs font-semibold text-[#111418] focus:border-[#C93B14] focus:outline-none sm:max-w-sm"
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
                            : 'border border-[#DFDCD3] bg-white text-[#4B5360]'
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
                            : 'border border-[#DFDCD3] bg-white text-[#4B5360]'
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
                    <span className="rounded-full bg-[#E8F7F0] px-2.5 py-0.5 text-[11px] font-bold text-[#097947]">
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
                  className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3.5 py-2.5 font-mono text-xs leading-relaxed focus:border-[#C93B14] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={albumSubmitting || detectedLinksCount === 0}
                  className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C93B14] px-5 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#B8330F] disabled:cursor-not-allowed disabled:opacity-55 sm:text-sm"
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
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#4B5360]" />
              <input
                type="text"
                value={albumQuery}
                onChange={(e) => setAlbumQuery(e.target.value)}
                placeholder="Tìm tên giải chạy, tên nguồn Drive..."
                className="w-full rounded-xl border border-[#DFDCD3] bg-white py-2 pr-3 pl-9 text-xs font-medium text-[#111418] focus:border-[#C93B14] focus:outline-none"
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
                      : 'border border-[#DFDCD3] bg-white text-[#4B5360] hover:text-[#111418]'
                  }`}
                >
                  {f.label}
                </button>
              ))}

              <button
                type="button"
                onClick={() => loadAlbums()}
                aria-label="Làm mới danh sách"
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#DFDCD3] bg-white px-3 py-1.5 text-xs font-semibold text-[#111418] hover:bg-[#F1EFE9]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${albumsLoading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Làm mới</span>
              </button>
            </div>
          </div>

          {filteredAlbums.length === 0 ? (
            <div className="rounded-2xl border border-[#DFDCD3] bg-white p-10 text-center text-sm text-[#4B5360]">
              Không tìm thấy giải chạy phù hợp bộ lọc hiện tại.
            </div>
          ) : (
            <>
              {/* DESKTOP: Bảng dữ liệu mở rộng được từng nguồn Drive con */}
              <div className="hidden overflow-hidden rounded-2xl border border-[#DFDCD3] bg-white shadow-[0_1px_3px_rgba(17,20,24,0.04)] lg:block">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#DFDCD3] bg-[#FAF9F6] text-[11px] font-extrabold uppercase tracking-wide text-[#4B5360]">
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
                      const isAlbumOwnerOrAdmin =
                        user.role === 'super_admin' || alb.created_by === user.username;
                      const canShowQr =
                        alb.visibility !== 'unlisted' || Boolean(alb.access_token);
                      const hasResyncableSources = isAlbumOwnerOrAdmin
                        ? sourceCount > 0
                        : (alb.sources || []).some((s) => s.created_by === user.username);

                      return (
                        <Fragment key={alb.id}>
                          <tr className="hover:bg-[#FAF9F6]/70">
                            <td className="px-4 py-3.5">
                              <button
                                type="button"
                                onClick={() => toggleExpand(alb.id)}
                                className="flex cursor-pointer items-center gap-2 text-left"
                              >
                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[#DFDCD3] bg-[#FAF9F6] text-[#4B5360]">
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
                                    className="h-10 w-14 shrink-0 rounded-lg border border-[#DFDCD3] object-cover"
                                  />
                                )}
                                <div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {alb.is_pinned && (
                                      <span
                                        title="Đã ghim lên đầu trang chủ"
                                        className="inline-flex items-center gap-0.5 rounded-full bg-[#FFF1EC] px-2 py-0.5 text-[10px] font-bold text-[#B8330F]"
                                      >
                                        <Pin className="h-2.5 w-2.5" />
                                        Ghim
                                      </span>
                                    )}
                                    <p className="font-extrabold text-[#111418]">
                                      {alb.display_name || alb.album_name}
                                    </p>
                                    <VisibilityBadge album={alb} />
                                    {alb.approval_status === 'pending' && (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                                        <Clock className="h-2.5 w-2.5" />
                                        Chờ duyệt
                                      </span>
                                    )}
                                    {alb.is_expired && (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
                                        Quá hạn ({alb.expires_at})
                                      </span>
                                    )}
                                    {user.role !== 'super_admin' &&
                                      alb.created_by !== user.username && (
                                        <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 ring-1 ring-sky-200">
                                          <Users className="h-2.5 w-2.5" />
                                          Cộng tác
                                        </span>
                                      )}
                                    {(alb.collaborators?.length || 0) > 0 && (
                                      <span
                                        title={`Cộng tác viên: ${alb.collaborators?.map((c) => '@' + c).join(', ')}`}
                                        className="inline-flex items-center gap-1 rounded-md bg-[#F4F3EE] px-1.5 py-0.5 text-[10px] font-bold text-[#4B5360]"
                                      >
                                        <Users className="h-2.5 w-2.5" />
                                        {alb.collaborators?.length} CTV
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-0.5 text-[11px] text-[#4B5360]">
                                    <span className="font-semibold text-[#C93B14]">
                                      {sourceCount} nguồn Drive
                                    </span>
                                    {alb.event_date ? ` • ${alb.event_date}` : ''}
                                    {alb.expires_at ? ` • Hạn: ${alb.expires_at}` : ''}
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
                                        className="h-full rounded-full bg-[#C93B14] transition-all"
                                        style={{ width: `${Math.max(8, pct)}%` }}
                                      />
                                    </div>
                                    {alb.total_photos > 0 && (
                                      <p className="mt-0.5 text-[10px] tabular-nums text-[#4B5360]">
                                        {alb.processed_photos}/{alb.total_photos} ảnh ({pct}%)
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>

                            <td className="px-4 py-3.5 tabular-nums">
                              <p className="font-bold text-[#111418]">
                                {(alb.total_photos || alb.indexed_photos) > 0
                                  ? `${(alb.total_photos || alb.indexed_photos).toLocaleString('vi-VN')} ảnh`
                                  : `${faces.toLocaleString('vi-VN')} mặt`}
                              </p>
                              <p className="text-[11px] text-[#4B5360]">
                                {(alb.total_photos || alb.indexed_photos) > 0
                                  ? `${faces.toLocaleString('vi-VN')} mặt`
                                  : 'Sẵn sàng'}
                                {alb.bib_count > 0
                                  ? ` • ${alb.bib_count.toLocaleString('vi-VN')} BIB`
                                  : ''}
                              </p>
                            </td>

                            <td className="px-4 py-3.5 text-right">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                {user.role === 'super_admin' &&
                                  alb.approval_status === 'pending' && (
                                    <button
                                      type="button"
                                      disabled={busyKey === `approve:${alb.id}`}
                                      onClick={() => handleApproveAlbum(alb)}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#097947] px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-[#0A7A49] disabled:opacity-55"
                                    >
                                      <CheckCircle2 className="h-3 w-3" />
                                      Duyệt giải
                                    </button>
                                  )}

                                {canShowQr && (
                                  <button
                                    type="button"
                                    onClick={() => setQrAlbum(alb)}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#DFDCD3] bg-[#FAF9F6] px-2.5 py-1.5 text-[11px] font-bold text-[#111418] hover:bg-[#F1EFE9]"
                                  >
                                    <QrCode className="h-3 w-3 text-[#C93B14]" />
                                    Mã QR
                                  </button>
                                )}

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

                                {isAlbumOwnerOrAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenVisibilityModal(alb)}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#DFDCD3] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#111418] hover:bg-[#F1EFE9]"
                                  >
                                    <Settings2 className="h-3 w-3" />
                                    Cài đặt
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleOpenAddLinksForAlbum(alb)}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#C93B14]/35 bg-[#FFF1EC] px-2.5 py-1.5 text-[11px] font-bold text-[#B8330F] hover:bg-[#C93B14] hover:text-white"
                                >
                                  <Plus className="h-3 w-3" />
                                  Thêm link
                                </button>

                                {appSettings.enable_bib_search &&
                                  hasResyncableSources &&
                                  alb.status !== 'indexing' &&
                                  alb.status !== 'queued' && (
                                    <button
                                      type="button"
                                      disabled={busyKey === `bib-${alb.id}`}
                                      onClick={() => handleRescanBibs(alb)}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-300 bg-amber-50/80 px-2.5 py-1.5 text-[11px] font-bold text-amber-950 hover:bg-amber-100 disabled:opacity-50"
                                    >
                                      <Hash className="h-3 w-3" />
                                      {isAlbumOwnerOrAdmin ? 'Quét BIB' : 'Quét BIB của tôi'}
                                    </button>
                                  )}

                                {hasResyncableSources &&
                                  alb.status !== 'indexing' &&
                                  alb.status !== 'queued' && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleResyncAlbum(alb)}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#DFDCD3] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#111418] hover:bg-[#F1EFE9] disabled:opacity-50"
                                    >
                                      <RefreshCw
                                        className={`h-3 w-3 ${isBusy ? 'animate-spin' : ''}`}
                                      />
                                      {isAlbumOwnerOrAdmin ? 'Quét cả giải' : 'Quét link của tôi'}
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
                  const isAlbumOwnerOrAdmin =
                    user.role === 'super_admin' || alb.created_by === user.username;
                  const canShowQr = alb.visibility !== 'unlisted' || Boolean(alb.access_token);
                  const hasResyncableSources = isAlbumOwnerOrAdmin
                    ? sourceCount > 0
                    : (alb.sources || []).some((s) => s.created_by === user.username);

                  return (
                    <div
                      key={alb.id}
                      className="rounded-2xl border border-[#DFDCD3] bg-white p-4 shadow-[0_1px_2px_rgba(17,20,24,0.04)]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => toggleExpand(alb.id)}
                          className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 text-left"
                        >
                          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border border-[#DFDCD3] bg-[#FAF9F6] text-[#4B5360]">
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
                              className="h-10 w-14 shrink-0 rounded-lg border border-[#DFDCD3] object-cover"
                            />
                          )}
                          <div className="min-w-0">
                            <h3 className="flex items-center gap-1 truncate text-sm font-extrabold text-[#111418]">
                              {alb.is_pinned && (
                                <Pin className="h-3.5 w-3.5 shrink-0 text-[#C93B14]" />
                              )}
                              <span className="truncate">
                                {alb.display_name || alb.album_name}
                              </span>
                            </h3>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <VisibilityBadge album={alb} />
                              {alb.approval_status === 'pending' && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                                  <Clock className="h-2.5 w-2.5" />
                                  Chờ duyệt
                                </span>
                              )}
                              {alb.is_expired && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
                                  Quá hạn
                                </span>
                              )}
                              {user.role !== 'super_admin' && alb.created_by !== user.username && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 ring-1 ring-sky-200">
                                  <Users className="h-2.5 w-2.5" />
                                  Cộng tác
                                </span>
                              )}
                              {(alb.collaborators?.length || 0) > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-[#F4F3EE] px-1.5 py-0.5 text-[10px] font-bold text-[#4B5360]">
                                  <Users className="h-2.5 w-2.5" />
                                  {alb.collaborators?.length} CTV
                                </span>
                              )}
                              <span className="text-[11px] tabular-nums text-[#4B5360]">
                                <strong className="text-[#C93B14]">{sourceCount} link</strong> •{' '}
                                {(alb.total_photos || alb.indexed_photos) > 0 ? (
                                  <>
                                    <strong className="text-[#111418]">
                                      {(alb.total_photos || alb.indexed_photos).toLocaleString('vi-VN')}
                                    </strong>{' '}
                                    ảnh • {faces.toLocaleString('vi-VN')} mặt
                                  </>
                                ) : (
                                  <>
                                    <strong className="text-[#111418]">
                                      {faces.toLocaleString('vi-VN')}
                                    </strong>{' '}
                                    mặt
                                  </>
                                )}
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
                            className="h-full rounded-full bg-[#C93B14] transition-all"
                            style={{ width: `${Math.max(8, pct)}%` }}
                          />
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#DFDCD3] pt-3">
                        {user.role === 'super_admin' && alb.approval_status === 'pending' && (
                          <button
                            type="button"
                            disabled={busyKey === `approve:${alb.id}`}
                            onClick={() => handleApproveAlbum(alb)}
                            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl bg-[#097947] px-3 py-2 text-xs font-extrabold text-white"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Duyệt giải
                          </button>
                        )}

                        {canShowQr && (
                          <button
                            type="button"
                            onClick={() => setQrAlbum(alb)}
                            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3 py-2 text-xs font-bold text-[#111418]"
                          >
                            <QrCode className="h-3.5 w-3.5 text-[#C93B14]" />
                            QR
                          </button>
                        )}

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

                        {isAlbumOwnerOrAdmin && (
                          <button
                            type="button"
                            onClick={() => handleOpenVisibilityModal(alb)}
                            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3 py-2 text-xs font-bold text-[#111418]"
                          >
                            <Settings2 className="h-3.5 w-3.5" />
                            Cài đặt
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleOpenAddLinksForAlbum(alb)}
                          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#C93B14]/35 bg-[#FFF1EC] px-2.5 py-2 text-xs font-bold text-[#B8330F]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Thêm link
                        </button>

                        {appSettings.enable_bib_search &&
                          hasResyncableSources &&
                          alb.status !== 'indexing' &&
                          alb.status !== 'queued' && (
                            <button
                              type="button"
                              disabled={busyKey === `bib-${alb.id}`}
                              onClick={() => handleRescanBibs(alb)}
                              className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950"
                            >
                              <Hash className="h-3.5 w-3.5" />
                              {isAlbumOwnerOrAdmin ? 'Quét BIB' : 'BIB của tôi'}
                            </button>
                          )}

                        {hasResyncableSources &&
                          alb.status !== 'indexing' &&
                          alb.status !== 'queued' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleResyncAlbum(alb)}
                              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#DFDCD3] bg-white py-2 text-xs font-bold text-[#111418]"
                            >
                              <RefreshCw
                                className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`}
                              />
                              {isAlbumOwnerOrAdmin ? 'Quét lại' : 'Quét link của tôi'}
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
                        <div className="mt-3 border-t border-[#DFDCD3] pt-3">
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
        <AdminUsersTab
          currentUser={user}
          filteredUsers={filteredUsers}
          newUsername={newUsername}
          newDisplayName={newDisplayName}
          newEmail={newEmail}
          newPassword={newPassword}
          newRole={newRole}
          newTier={newTier}
          newExpiresAt={newExpiresAt}
          userSubmitting={userSubmitting}
          userQuery={userQuery}
          onNewUsernameChange={setNewUsername}
          onNewDisplayNameChange={setNewDisplayName}
          onNewEmailChange={setNewEmail}
          onNewPasswordChange={setNewPassword}
          onNewRoleChange={setNewRole}
          onNewTierChange={setNewTier}
          onNewExpiresAtChange={setNewExpiresAt}
          onUserQueryChange={setUserQuery}
          onCreateUser={handleCreateUser}
          onEditEmail={handleEditUserEmail}
          onChangeTier={handleChangeUserTier}
          onChangeExpiry={handleChangeUserExpiry}
          onRegenerateApiKey={handleRegenerateApiKey}
          onCopyApiKey={handleCopyApiKey}
          onResetPassword={handleResetUserPassword}
          onToggleActive={handleToggleUserActive}
          onDeleteUser={handleDeleteUser}
        />
      )}

      {/* ================= TAB: NHẬT KÝ THAO TÁC (CHỈ SUPER ADMIN) ================= */}
      {activeTab === 'audit' && user.role === 'super_admin' && (
        <AdminAuditTab
          logs={auditLogs}
          loading={auditLoading}
          query={auditQuery}
          onQueryChange={setAuditQuery}
          onRefresh={loadAuditLogs}
        />
      )}

      {/* ================= TAB: HƯỚNG DẪN NHIẾP ẢNH GIA ================= */}
      {activeTab === 'guide' && (
        <AdminGuideTab
          onGoCreateAlbum={() => {
            setAddMode('new');
            setActiveTab('albums');
          }}
        />
      )}

      {/* ================= TAB: BẢO MẬT & EMAIL ================= */}
      {activeTab === 'password' && (
        <AdminPasswordTab
          username={user.username}
          currentEmail={user.email || ''}
          curPwd={curPwd}
          nextPwd={nextPwd}
          confirmPwd={confirmPwd}
          pwdSubmitting={pwdSubmitting}
          onCurPwdChange={setCurPwd}
          onNextPwdChange={setNextPwd}
          onConfirmPwdChange={setConfirmPwd}
          onSubmit={handleChangeOwnPassword}
          onEmailUpdated={(nextEmail) =>
            setUser((prev) => (prev ? { ...prev, email: nextEmail } : prev))
          }
        />
      )}
    </div>
  );

  return (
    <div className="min-h-dvh bg-[#F8F7F4] text-[#111418]">
      {/* ================= DESKTOP ADMIN SHELL ================= */}
      <div className="hidden lg:flex lg:min-h-dvh">
        <aside className="sticky top-0 flex h-dvh w-[260px] shrink-0 flex-col border-r border-[#DFDCD3] bg-white">
          <div className="flex h-16 items-center border-b border-[#DFDCD3] px-5">
            <a href="/" className="focus:outline-none">
              <BrandLogo size="sm" badge="Admin" subtitle="photo.1a.com.vn" />
            </a>
          </div>

          <div className="border-b border-[#DFDCD3] px-5 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-xs font-extrabold text-[#111418]">{user.display_name}</p>
              {user.role !== 'super_admin' && (
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                    user.tier === 'event'
                      ? 'bg-amber-100 text-amber-800'
                      : user.tier === 'pro'
                        ? 'bg-blue-50 text-blue-700'
                        : 'bg-[#F1EFE9] text-[#4B5360]'
                  }`}
                >
                  {user.tier || 'free'}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] font-semibold text-[#4B5360]">
              @{user.username} • {user.role === 'super_admin' ? 'Super Admin' : 'Nhiếp ảnh gia'}
            </p>
            {user.role !== 'super_admin' && user.expires_at && (
              <p className="mt-0.5 text-[10px] text-[#4B5360]">Hạn gói: {user.expires_at}</p>
            )}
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
                      : 'text-[#4B5360] hover:bg-[#F8F7F4] hover:text-[#111418]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] tabular-nums ${
                        active ? 'bg-white/15 text-white' : 'bg-[#F1EFE9] text-[#4B5360]'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="space-y-1.5 border-t border-[#DFDCD3] p-3">
            <a
              href="/"
              className="flex w-full items-center gap-2 rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3 py-2 text-xs font-bold text-[#111418] hover:bg-[#F1EFE9]"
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
        <header className="sticky top-0 z-30 border-b border-[#DFDCD3] bg-[#F8F7F4]/92 backdrop-blur-md">
          <div className="flex h-14 items-center justify-between px-4">
            <a href="/" className="focus:outline-none">
              <BrandLogo size="sm" badge="Admin" />
            </a>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#DFDCD3] bg-white px-2.5 py-1.5 text-xs font-bold text-[#111418]"
            >
              <LogOut className="h-3.5 w-3.5 text-red-600" />
              <span>Thoát</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 pt-4 pb-24">{renderMainContent()}</main>

        <nav
          aria-label="Điều hướng quản trị"
          className="fixed right-0 bottom-0 left-0 z-40 border-t border-[#DFDCD3] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md"
        >
          <div
            className={`grid h-16 ${
              navItems.length >= 6
                ? 'grid-cols-6'
                : navItems.length === 5
                  ? 'grid-cols-5'
                  : navItems.length === 4
                    ? 'grid-cols-4'
                    : 'grid-cols-3'
            }`}
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`flex cursor-pointer flex-col items-center justify-center gap-1 text-[10px] font-bold transition ${
                    active ? 'text-[#C93B14]' : 'text-[#4B5360]'
                  }`}
                >
                  <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
                  <span className="max-w-full truncate px-0.5">{item.short}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* ================= MODAL: HƯỚNG DẪN TẠO GIẢI NHANH (KHÔNG MẤT FORM) ================= */}
      {guideModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Hướng dẫn tạo giải cho nhiếp ảnh gia"
          onClick={() => setGuideModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#0D1014]/65 p-3 backdrop-blur-xs sm:p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="my-auto flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#DFDCD3] bg-[#F8F7F4] shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#DFDCD3] bg-white px-4 py-3.5 sm:px-5">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[#C93B14]" />
                <h2 className="text-sm font-extrabold text-[#111418] sm:text-base">
                  Hướng dẫn tạo giải &amp; nạp ảnh (Nhiếp ảnh gia)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setGuideModalOpen(false)}
                aria-label="Đóng hướng dẫn"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#DFDCD3] bg-white text-[#4B5360] hover:bg-[#F8F7F4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-4 sm:p-5">
              <AdminGuideTab inModal={true} />
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: CÀI ĐẶT GIẢI CHẠY (TÊN HIỂN THỊ, GHIM, CHẾ ĐỘ HIỂN THỊ) ================= */}
      {editingVisAlbum && (
        <AlbumEditModal
          album={editingVisAlbum}
          isSuperAdmin={user.role === 'super_admin'}
          globalWatermarkEnabled={appSettings.enable_watermark}
          globalDonateEnabled={appSettings.enable_donate}
          editOwner={editOwner}
          editDisplayName={editDisplayName}
          editEventDate={editEventDate}
          editIsPinned={editIsPinned}
          editCoverImage={editCoverImage}
          editCoverBusy={editCoverBusy}
          editWatermarkEnabled={editWatermarkEnabled}
          editWatermarkImage={editWatermarkImage}
          editWatermarkBusy={editWatermarkBusy}
          editWatermarkPosition={editWatermarkPosition}
          editWatermarkOpacity={editWatermarkOpacity}
          editWatermarkScale={editWatermarkScale}
          editDonateEnabled={editDonateEnabled}
          editDonateBankCode={editDonateBankCode}
          editDonateAccountNo={editDonateAccountNo}
          editDonateAccountName={editDonateAccountName}
          editDonateMessage={editDonateMessage}
          editVis={editVis}
          editPasscode={editPasscode}
          editScope={editScope}
          editCollaborators={editCollaborators}
          collaboratorOptions={collaboratorOptions}
          visSaving={visSaving}
          buildShareLink={buildShareLink}
          onClose={() => setEditingVisAlbum(null)}
          onOwnerChange={(nextOwner) => {
            setEditOwner(nextOwner);
            const nextLower = nextOwner.trim().toLowerCase();
            setEditCollaborators((prev) => prev.filter((c) => c.toLowerCase() !== nextLower));
          }}
          onDisplayNameChange={setEditDisplayName}
          onEventDateChange={setEditEventDate}
          onIsPinnedChange={setEditIsPinned}
          onCoverClear={() => {
            setEditCoverImage('');
            setEditCoverDirty(true);
          }}
          onCoverUrlChange={(v) => {
            setEditCoverImage(v);
            setEditCoverDirty(true);
          }}
          onPickCoverFile={(file) => handlePickCoverFile(file, 'edit')}
          onWatermarkEnabledChange={setEditWatermarkEnabled}
          onWatermarkClear={() => {
            setEditWatermarkImage('');
            setEditWatermarkDirty(true);
          }}
          onWatermarkUrlChange={(v) => {
            setEditWatermarkImage(v);
            setEditWatermarkDirty(true);
          }}
          onPickWatermarkFile={handlePickWatermarkFile}
          onWatermarkPositionChange={setEditWatermarkPosition}
          onWatermarkOpacityChange={setEditWatermarkOpacity}
          onWatermarkScaleChange={setEditWatermarkScale}
          onDonateEnabledChange={setEditDonateEnabled}
          onDonateBankCodeChange={setEditDonateBankCode}
          onDonateAccountNoChange={setEditDonateAccountNo}
          onDonateAccountNameChange={setEditDonateAccountName}
          onDonateMessageChange={setEditDonateMessage}
          onVisChange={setEditVis}
          onPasscodeChange={setEditPasscode}
          onScopeChange={setEditScope}
          onToggleCollaborator={handleToggleCollaborator}
          onCopyShareLink={handleCopyShareLink}
          onSave={handleSaveVisibility}
        />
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
