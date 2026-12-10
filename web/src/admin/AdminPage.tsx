import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Database,
  ExternalLink,
  FolderPlus,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  ScanFace,
  Shield,
  Trash2,
  Unlock,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  AdminAlbum,
  AdminCapabilities,
  AdminRole,
  AdminUser,
  AdminMeResponse,
} from './types';

type AdminTab = 'albums' | 'users' | 'password';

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

function StatusBadge({ album }: { album: AdminAlbum }) {
  if (album.status === 'done') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F7F0] px-2.5 py-0.5 text-[11px] font-bold text-[#0D9459]">
        <CheckCircle2 className="h-3 w-3" />
        Hoàn tất
      </span>
    );
  }
  if (album.status === 'indexing' || album.status === 'queued') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF1EC] px-2.5 py-0.5 text-[11px] font-bold text-[#CC3D16]">
        <Loader2 className="h-3 w-3 animate-spin" />
        {album.status === 'queued' ? 'Đang khởi động...' : 'Đang quét ảnh'}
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

export function AdminPage() {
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

  // Albums state
  const [albums, setAlbums] = useState<AdminAlbum[]>([]);
  const [albumsLoading, setAlbumsLoading] = useState(false);
  const [driveUrl, setDriveUrl] = useState('');
  const [albumName, setAlbumName] = useState('');
  const [albumSubmitting, setAlbumSubmitting] = useState(false);
  const [albumNotice, setAlbumNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyAlbumId, setBusyAlbumId] = useState<number | null>(null);

  // Users state (super_admin)
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<AdminRole>('photographer');
  const [userNotice, setUserNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [userSubmitting, setUserSubmitting] = useState(false);

  // Change own password state
  const [curPwd, setCurPwd] = useState('');
  const [nextPwd, setNextPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdNotice, setPwdNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [pwdSubmitting, setPwdSubmitting] = useState(false);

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

  const loadAlbums = useCallback(async (silent = false) => {
    if (!silent) setAlbumsLoading(true);
    try {
      const data = await apiFetch<{ albums: AdminAlbum[] }>('/api/admin/albums');
      setAlbums(data.albums || []);
    } catch (err) {
      if (!silent) {
        setAlbumNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'Không tải được danh sách album.',
        });
      }
    } finally {
      if (!silent) setAlbumsLoading(false);
    }
  }, []);

  const loadUsers = useCallback(async () => {
    try {
      const data = await apiFetch<{ users: AdminUser[] }>('/api/admin/users');
      setUsers(data.users || []);
    } catch {
      // Ignore if photographer
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (!user) return;
    loadAlbums();
    if (user.role === 'super_admin') {
      loadUsers();
    }
  }, [user, loadAlbums, loadUsers]);

  // Tự động cập nhật tiến trình mỗi 4 giây khi có album đang quét
  const hasActiveJob = albums.some((a) => a.status === 'queued' || a.status === 'indexing');
  useEffect(() => {
    if (!user || !hasActiveJob) return;
    const id = window.setInterval(() => {
      loadAlbums(true);
    }, 4000);
    return () => window.clearInterval(id);
  }, [user, hasActiveJob, loadAlbums]);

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
  };

  const handleStartIndexing = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlbumNotice(null);
    setAlbumSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; album: AdminAlbum; skipped_existing: number }>(
        '/api/admin/albums',
        {
          method: 'POST',
          body: JSON.stringify({
            drive_url: driveUrl,
            album_name: albumName,
          }),
        }
      );
      setDriveUrl('');
      setAlbumName('');
      setAlbumNotice({
        type: 'ok',
        text: `Đã đưa album "${res.album.album_name}" vào hàng đợi quét trên Modal.com${
          res.skipped_existing > 0 ? ` (bỏ qua ${res.skipped_existing} ảnh đã quét trước đó)` : ''
        }.`,
      });
      await loadAlbums(true);
    } catch (err) {
      setAlbumNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể kích hoạt quét album.',
      });
    } finally {
      setAlbumSubmitting(false);
    }
  };

  const handleResyncAlbum = async (album: AdminAlbum) => {
    setAlbumNotice(null);
    setBusyAlbumId(album.id);
    try {
      const res = await apiFetch<{ ok: boolean; skipped_existing: number }>(
        `/api/admin/albums/${album.id}`,
        { method: 'POST' }
      );
      setAlbumNotice({
        type: 'ok',
        text: `Đang quét bổ sung ảnh mới cho "${album.album_name}" (giữ nguyên ${res.skipped_existing} ảnh đã quét).`,
      });
      await loadAlbums(true);
    } catch (err) {
      setAlbumNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể quét bổ sung.',
      });
    } finally {
      setBusyAlbumId(null);
    }
  };

  const handleDeleteAlbum = async (album: AdminAlbum) => {
    const confirmed = window.confirm(
      `Xóa toàn bộ album "${album.album_name}" khỏi Pinecone và trang tìm ảnh?\n(Ảnh gốc trên Google Drive sẽ KHÔNG bị ảnh hưởng.)`
    );
    if (!confirmed) return;

    setAlbumNotice(null);
    setBusyAlbumId(album.id);
    try {
      await apiFetch(`/api/admin/albums/${album.id}`, { method: 'DELETE' });
      setAlbumNotice({
        type: 'ok',
        text: `Đã xóa sạch album "${album.album_name}" khỏi hệ thống tìm kiếm.`,
      });
      await loadAlbums(true);
    } catch (err) {
      setAlbumNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Xóa album thất bại.',
      });
    } finally {
      setBusyAlbumId(null);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserNotice(null);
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
      setUserNotice({ type: 'ok', text: 'Đã tạo tài khoản mới thành công.' });
      await loadUsers();
    } catch (err) {
      setUserNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không tạo được tài khoản.',
      });
    } finally {
      setUserSubmitting(false);
    }
  };

  const handleToggleUserActive = async (target: AdminUser) => {
    setUserNotice(null);
    try {
      await apiFetch(`/api/admin/users/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: target.is_active !== 1 }),
      });
      await loadUsers();
    } catch (err) {
      setUserNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể cập nhật trạng thái tài khoản.',
      });
    }
  };

  const handleResetUserPassword = async (target: AdminUser) => {
    const pwd = window.prompt(`Nhập mật khẩu mới (>= 8 ký tự) cho "${target.username}":`);
    if (!pwd) return;
    if (pwd.length < 8) {
      setUserNotice({ type: 'err', text: 'Mật khẩu mới phải dài tối thiểu 8 ký tự.' });
      return;
    }
    setUserNotice(null);
    try {
      await apiFetch(`/api/admin/users/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ password: pwd }),
      });
      setUserNotice({
        type: 'ok',
        text: `Đã đặt lại mật khẩu cho tài khoản "${target.username}".`,
      });
    } catch (err) {
      setUserNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Đặt lại mật khẩu thất bại.',
      });
    }
  };

  const handleDeleteUser = async (target: AdminUser) => {
    if (!window.confirm(`Xóa tài khoản "${target.username}"?`)) return;
    setUserNotice(null);
    try {
      await apiFetch(`/api/admin/users/${target.id}`, { method: 'DELETE' });
      await loadUsers();
    } catch (err) {
      setUserNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Xóa tài khoản thất bại.',
      });
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdNotice(null);
    if (nextPwd !== confirmPwd) {
      setPwdNotice({ type: 'err', text: 'Mật khẩu xác nhận không khớp.' });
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
      setPwdNotice({ type: 'ok', text: 'Đổi mật khẩu thành công!' });
    } catch (err) {
      setPwdNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Đổi mật khẩu thất bại.',
      });
    } finally {
      setPwdSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F7F6F2] text-sm text-[#5A6270]">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#E94E24]" />
        Đang tải trang quản trị...
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[#F7F6F2] text-[#13161B]">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[#E6E4DD] bg-[#F7F6F2]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <div className="flex items-center gap-3">
            <a
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E4DD] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#13161B] transition hover:bg-[#F1EFE9]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Trang tìm ảnh</span>
            </a>
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#13161B] text-white">
                <ScanFace className="h-4 w-4" />
              </span>
              <span className="text-sm font-extrabold tracking-tight">RunSnap Admin</span>
            </div>
          </div>

          {user && (
            <div className="flex items-center gap-2.5">
              <div className="hidden text-right sm:block">
                <p className="text-xs font-bold leading-tight text-[#13161B]">
                  {user.display_name}
                </p>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[#5A6270]">
                  {user.role === 'super_admin' ? 'Super Admin' : 'Nhiếp ảnh gia'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E6E4DD] bg-white px-3 py-1.5 text-xs font-semibold text-[#13161B] transition hover:bg-red-50 hover:text-red-700"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Đăng xuất</span>
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
        {/* Cảnh báo nếu chưa gắn Cloudflare D1 */}
        {!capabilities.d1Ready && (
          <div className="mx-auto max-w-xl rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950">
            <div className="flex items-start gap-3">
              <Database className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <div className="space-y-2">
                <h1 className="text-base font-extrabold">
                  Cần gắn Cloudflare D1 (`ADMIN_DB`) để bật trang Admin
                </h1>
                <p className="leading-relaxed text-amber-900">
                  Cơ sở dữ liệu SQLite miễn phí Cloudflare D1 chưa được gắn vào project Cloudflare
                  Pages <code>runner-face-search</code>. Vào{' '}
                  <strong>
                    Cloudflare Dashboard → Storage &amp; Databases → D1 SQL Database
                  </strong>{' '}
                  tạo DB tên <code>runner-face-admin-db</code>, sau đó gắn vào{' '}
                  <strong>Pages → runner-face-search → Settings → Bindings → D1 Database</strong>{' '}
                  với tên biến <code>ADMIN_DB</code>.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Màn hình Khởi tạo Super Admin đầu tiên hoặc Đăng nhập */}
        {capabilities.d1Ready && !user && (
          <div className="mx-auto mt-6 max-w-md rounded-2xl border border-[#E6E4DD] bg-white p-6 shadow-[0_2px_8px_rgba(19,22,27,0.05)]">
            <div className="mb-5 space-y-1">
              <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF1EC] text-[#E94E24]">
                <Shield className="h-5 w-5" />
              </div>
              <h1 className="text-xl font-extrabold text-[#13161B]">
                {needsBootstrap ? 'Khởi tạo Super Admin đầu tiên' : 'Đăng nhập quản trị'}
              </h1>
              <p className="text-xs leading-relaxed text-[#5A6270]">
                {needsBootstrap
                  ? 'Hệ thống chưa có tài khoản nào. Tạo tài khoản Super Admin để bắt đầu quản lý link Google Drive và nhiếp ảnh gia.'
                  : 'Đăng nhập để nạp thư mục Google Drive mới và quản lý giải chạy.'}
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
                <label className="mb-1 block text-xs font-bold text-[#13161B]">
                  Tên đăng nhập
                </label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={authUsername}
                  onChange={(e) => setAuthUsername(e.target.value)}
                  placeholder="vd: admin"
                  className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
                />
              </div>

              {needsBootstrap && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#13161B]">
                    Tên hiển thị
                  </label>
                  <input
                    type="text"
                    value={authDisplayName}
                    onChange={(e) => setAuthDisplayName(e.target.value)}
                    placeholder="vd: Quản trị viên"
                    className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold text-[#13161B]">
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
                  className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={authSubmitting}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#E94E24] px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#CC3D16] disabled:opacity-60"
              >
                {authSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{needsBootstrap ? 'Tạo Super Admin & Đăng nhập' : 'Đăng nhập'}</span>
              </button>
            </form>
          </div>
        )}

        {/* Giao diện quản trị đã đăng nhập */}
        {capabilities.d1Ready && user && (
          <div className="space-y-5">
            {/* Cảnh báo cấu hình nếu thiếu Google Drive API Key */}
            {!capabilities.driveApiKeyReady && (
              <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <p className="font-bold">Chưa có secret `GOOGLE_DRIVE_API_KEY`</p>
                  <p className="mt-0.5 leading-relaxed text-amber-900">
                    Để bấm quét tự động thư mục Google Drive công khai trực tiếp từ trang Admin, hãy
                    nạp thêm 1 Google API Key miễn phí (đã bật Google Drive API) vào secret{' '}
                    <code>GOOGLE_DRIVE_API_KEY</code> trên Cloudflare Pages.
                  </p>
                </div>
              </div>
            )}

            {/* Tabs */}
            <nav className="flex flex-wrap gap-2 border-b border-[#E6E4DD] pb-3">
              <button
                type="button"
                onClick={() => setActiveTab('albums')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                  activeTab === 'albums'
                    ? 'bg-[#13161B] text-white'
                    : 'border border-[#E6E4DD] bg-white text-[#13161B] hover:bg-[#F1EFE9]'
                }`}
              >
                <FolderPlus className="h-3.5 w-3.5" />
                <span>Album &amp; Link Drive ({albums.length})</span>
              </button>

              {user.role === 'super_admin' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('users')}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                    activeTab === 'users'
                      ? 'bg-[#13161B] text-white'
                      : 'border border-[#E6E4DD] bg-white text-[#13161B] hover:bg-[#F1EFE9]'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>Tài khoản ({users.length})</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveTab('password')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                  activeTab === 'password'
                    ? 'bg-[#13161B] text-white'
                    : 'border border-[#E6E4DD] bg-white text-[#13161B] hover:bg-[#F1EFE9]'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Đổi mật khẩu</span>
              </button>
            </nav>

            {/* TAB 1: QUẢN LÝ ALBUM & LINK GOOGLE DRIVE */}
            {activeTab === 'albums' && (
              <div className="space-y-5">
                <section className="rounded-2xl border border-[#E6E4DD] bg-white p-5 shadow-[0_1px_2px_rgba(19,22,27,0.04)]">
                  <h2 className="text-base font-extrabold text-[#13161B]">
                    Thêm giải chạy mới từ Google Drive
                  </h2>
                  <p className="mt-1 text-xs text-[#5A6270]">
                    Dán link thư mục Google Drive đã bật chia sẻ <strong>&ldquo;Bất kỳ ai có đường liên kết đều có thể xem&rdquo;</strong>. Hệ thống sẽ quét song song trên Modal.com và tự hiện lên web.
                  </p>

                  {albumNotice && (
                    <div
                      className={`mt-3 flex items-start gap-2 rounded-xl border p-3 text-xs ${
                        albumNotice.type === 'ok'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : 'border-red-200 bg-red-50 text-red-800'
                      }`}
                    >
                      {albumNotice.type === 'ok' ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0D9459]" />
                      ) : (
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                      )}
                      <span>{albumNotice.text}</span>
                    </div>
                  )}

                  <form
                    onSubmit={handleStartIndexing}
                    className="mt-4 grid gap-3 sm:grid-cols-12"
                  >
                    <div className="sm:col-span-6">
                      <label className="mb-1 block text-xs font-bold text-[#13161B]">
                        Link thư mục Google Drive *
                      </label>
                      <input
                        type="text"
                        required
                        value={driveUrl}
                        onChange={(e) => setDriveUrl(e.target.value)}
                        placeholder="https://drive.google.com/drive/folders/..."
                        className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-4">
                      <label className="mb-1 block text-xs font-bold text-[#13161B]">
                        Tên giải chạy (để trống = tự lấy tên Drive)
                      </label>
                      <input
                        type="text"
                        value={albumName}
                        onChange={(e) => setAlbumName(e.target.value)}
                        placeholder="VD: VnExpress Marathon 2026"
                        className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="flex items-end sm:col-span-2">
                      <button
                        type="submit"
                        disabled={albumSubmitting}
                        className="flex h-[42px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#E94E24] px-4 text-xs font-bold text-white shadow-sm transition hover:bg-[#CC3D16] disabled:opacity-60"
                      >
                        {albumSubmitting ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <FolderPlus className="h-4 w-4" />
                        )}
                        <span>Quét ngay</span>
                      </button>
                    </div>
                  </form>
                </section>

                {/* Danh sách Album */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-extrabold text-[#13161B]">
                      Danh sách giải chạy / Album
                    </h2>
                    <button
                      type="button"
                      onClick={() => loadAlbums()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E6E4DD] bg-white px-3 py-1.5 text-xs font-semibold text-[#13161B] hover:bg-[#F1EFE9]"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${albumsLoading ? 'animate-spin' : ''}`}
                      />
                      <span>Làm mới</span>
                    </button>
                  </div>

                  {albums.length === 0 ? (
                    <div className="rounded-2xl border border-[#E6E4DD] bg-white p-8 text-center text-sm text-[#5A6270]">
                      Chưa có album nào. Hãy dán link thư mục Google Drive ở khung trên để bắt đầu!
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {albums.map((alb) => {
                        const pct =
                          alb.total_photos > 0
                            ? Math.min(
                                100,
                                Math.round((alb.processed_photos / alb.total_photos) * 100)
                              )
                            : 0;
                        const facesCount = Math.max(alb.pinecone_faces, alb.indexed_faces);
                        const isBusy = busyAlbumId === alb.id;

                        return (
                          <div
                            key={alb.id}
                            className="rounded-2xl border border-[#E6E4DD] bg-white p-4 shadow-[0_1px_2px_rgba(19,22,27,0.04)]"
                          >
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="truncate text-sm font-extrabold text-[#13161B]">
                                    {alb.album_name}
                                  </h3>
                                  <StatusBadge album={alb} />
                                </div>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums text-[#5A6270]">
                                  <span>
                                    <strong className="text-[#13161B]">
                                      {facesCount.toLocaleString('vi-VN')}
                                    </strong>{' '}
                                    khuôn mặt
                                  </span>
                                  {alb.total_photos > 0 && (
                                    <span>
                                      {alb.processed_photos}/{alb.total_photos} ảnh ({pct}%)
                                    </span>
                                  )}
                                  <span>Người tạo: {alb.created_by}</span>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {alb.drive_url && (
                                  <a
                                    href={alb.drive_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#E6E4DD] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-semibold text-[#13161B] hover:bg-[#F1EFE9]"
                                  >
                                    <ExternalLink className="h-3.5 w-3.5 text-[#5A6270]" />
                                    <span>Drive</span>
                                  </a>
                                )}

                                {alb.drive_folder_id &&
                                  alb.status !== 'indexing' &&
                                  alb.status !== 'queued' && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleResyncAlbum(alb)}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E6E4DD] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#13161B] hover:bg-[#FFF1EC] hover:text-[#CC3D16] disabled:opacity-50"
                                    >
                                      <RefreshCw
                                        className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`}
                                      />
                                      <span>Quét bổ sung</span>
                                    </button>
                                  )}

                                {user.role === 'super_admin' && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleDeleteAlbum(alb)}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-200 bg-red-50/70 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    <span>Xóa</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            {(alb.status === 'indexing' || alb.status === 'queued') && (
                              <div className="mt-3">
                                <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFECE4]">
                                  <div
                                    className="h-full rounded-full bg-[#E94E24] transition-all duration-500"
                                    style={{ width: `${Math.max(6, pct)}%` }}
                                  />
                                </div>
                              </div>
                            )}

                            {alb.status === 'error' && alb.error_message && (
                              <p className="mt-2.5 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">
                                {alb.error_message}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* TAB 2: QUẢN LÝ TÀI KHOẢN (CHỈ SUPER ADMIN) */}
            {activeTab === 'users' && user.role === 'super_admin' && (
              <div className="space-y-5">
                <section className="rounded-2xl border border-[#E6E4DD] bg-white p-5">
                  <h2 className="text-base font-extrabold text-[#13161B]">
                    Thêm tài khoản Nhiếp ảnh gia / Admin
                  </h2>

                  {userNotice && (
                    <div
                      className={`mt-3 flex items-start gap-2 rounded-xl border p-3 text-xs ${
                        userNotice.type === 'ok'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : 'border-red-200 bg-red-50 text-red-800'
                      }`}
                    >
                      <span>{userNotice.text}</span>
                    </div>
                  )}

                  <form
                    onSubmit={handleCreateUser}
                    className="mt-4 grid gap-3 sm:grid-cols-12"
                  >
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-xs font-bold">Tên đăng nhập *</label>
                      <input
                        type="text"
                        required
                        value={newUsername}
                        onChange={(e) => setNewUsername(e.target.value)}
                        placeholder="vd: tien_photo"
                        className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3 py-2 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-xs font-bold">Tên hiển thị</label>
                      <input
                        type="text"
                        value={newDisplayName}
                        onChange={(e) => setNewDisplayName(e.target.value)}
                        placeholder="vd: Trương Ngọc Tiến"
                        className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3 py-2 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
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
                        className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3 py-2 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-bold">Vai trò</label>
                      <select
                        value={newRole}
                        onChange={(e) => setNewRole(e.target.value as AdminRole)}
                        className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3 py-2 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
                      >
                        <option value="photographer">Nhiếp ảnh gia</option>
                        <option value="super_admin">Super Admin</option>
                      </select>
                    </div>
                    <div className="flex items-end sm:col-span-2">
                      <button
                        type="submit"
                        disabled={userSubmitting}
                        className="flex h-[38px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#13161B] px-3 text-xs font-bold text-white hover:bg-[#2A2F38] disabled:opacity-60"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        <span>Tạo</span>
                      </button>
                    </div>
                  </form>
                </section>

                <section className="overflow-hidden rounded-2xl border border-[#E6E4DD] bg-white">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E6E4DD] bg-[#FAF9F6] text-[11px] font-bold uppercase text-[#5A6270]">
                        <tr>
                          <th className="px-4 py-3">Tài khoản</th>
                          <th className="px-4 py-3">Vai trò</th>
                          <th className="px-4 py-3">Trạng thái</th>
                          <th className="px-4 py-3 text-right">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6E4DD]">
                        {users.map((u) => {
                          const isSelf = u.id === user.id;
                          return (
                            <tr key={u.id} className="hover:bg-[#FAF9F6]/60">
                              <td className="px-4 py-3">
                                <p className="font-bold text-[#13161B]">
                                  {u.display_name}{' '}
                                  {isSelf && (
                                    <span className="ml-1 text-[10px] font-semibold text-[#E94E24]">
                                      (Bạn)
                                    </span>
                                  )}
                                </p>
                                <p className="text-[11px] text-[#5A6270]">@{u.username}</p>
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                    u.role === 'super_admin'
                                      ? 'bg-[#13161B] text-white'
                                      : 'bg-[#F1EFE9] text-[#13161B]'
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
                                    className="cursor-pointer rounded-lg border border-[#E6E4DD] bg-white px-2.5 py-1 text-[11px] font-semibold hover:bg-[#F1EFE9]"
                                  >
                                    Đặt lại MK
                                  </button>
                                  {!isSelf && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleToggleUserActive(u)}
                                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E6E4DD] bg-white px-2.5 py-1 text-[11px] font-semibold hover:bg-[#F1EFE9]"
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
                </section>
              </div>
            )}

            {/* TAB 3: ĐỔI MẬT KHẨU CÁ NHÂN */}
            {activeTab === 'password' && (
              <section className="max-w-md rounded-2xl border border-[#E6E4DD] bg-white p-5">
                <h2 className="text-base font-extrabold text-[#13161B]">
                  Đổi mật khẩu cá nhân
                </h2>

                {pwdNotice && (
                  <div
                    className={`mt-3 rounded-xl border p-3 text-xs ${
                      pwdNotice.type === 'ok'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-red-200 bg-red-50 text-red-800'
                    }`}
                  >
                    {pwdNotice.text}
                  </div>
                )}

                <form onSubmit={handleChangeOwnPassword} className="mt-4 space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold">Mật khẩu hiện tại</label>
                    <input
                      type="password"
                      required
                      value={curPwd}
                      onChange={(e) => setCurPwd(e.target.value)}
                      className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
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
                      className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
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
                      className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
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
        )}
      </main>
    </div>
  );
}
