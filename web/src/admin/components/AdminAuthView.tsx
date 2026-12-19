import { type FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Database,
  KeyRound,
  Loader2,
  Mail,
  Shield,
} from 'lucide-react';
import { BrandLogo } from '../../components/BrandLogo';
import { apiFetch } from '../../utils/api';

interface AdminAuthViewProps {
  d1Ready: boolean;
  needsBootstrap: boolean;
  authUsername: string;
  authDisplayName: string;
  authPassword: string;
  authError: string | null;
  authSubmitting: boolean;
  onUsernameChange: (value: string) => void;
  onDisplayNameChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (e: FormEvent) => void;
}

type AuthMode = 'login' | 'forgot' | 'reset';

function getResetTokenFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('reset_token') || '').trim();
  } catch {
    return '';
  }
}

function clearResetTokenFromUrl(): void {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('reset_token')) {
      url.searchParams.delete('reset_token');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  } catch {
    // ignore
  }
}

export function AdminAuthView({
  d1Ready,
  needsBootstrap,
  authUsername,
  authDisplayName,
  authPassword,
  authError,
  authSubmitting,
  onUsernameChange,
  onDisplayNameChange,
  onPasswordChange,
  onSubmit,
}: AdminAuthViewProps) {
  const [resetToken, setResetToken] = useState<string>(() => getResetTokenFromUrl());
  const [mode, setMode] = useState<AuthMode>(() => (getResetTokenFromUrl() ? 'reset' : 'login'));

  // Forgot password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSubmitting, setForgotSubmitting] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);

  // Reset password state
  const [resetPwd, setResetPwd] = useState('');
  const [resetConfirmPwd, setResetConfirmPwd] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);

  useEffect(() => {
    if (needsBootstrap && mode !== 'login') {
      setMode('login');
    }
  }, [needsBootstrap, mode]);

  const handleForgotSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);
    setForgotSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/admin/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail.trim() }),
      });
      setForgotSuccess(
        res.message ||
          'Nếu email đã được liên kết với tài khoản, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu.'
      );
    } catch (err) {
      setForgotError(
        err instanceof Error ? err.message : 'Không thể gửi yêu cầu đặt lại mật khẩu.'
      );
    } finally {
      setForgotSubmitting(false);
    }
  };

  const handleResetSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setResetError(null);
    if (resetPwd.length < 8) {
      setResetError('Mật khẩu mới phải dài tối thiểu 8 ký tự.');
      return;
    }
    if (resetPwd !== resetConfirmPwd) {
      setResetError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setResetSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/admin/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token: resetToken, new_password: resetPwd }),
      });
      clearResetTokenFromUrl();
      setResetToken('');
      setResetPwd('');
      setResetConfirmPwd('');
      setLoginNotice(
        res.message || 'Đặt lại mật khẩu thành công! Bạn có thể đăng nhập bằng mật khẩu mới.'
      );
      setMode('login');
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Đặt lại mật khẩu thất bại.');
    } finally {
      setResetSubmitting(false);
    }
  };

  const switchToLogin = () => {
    if (resetToken) {
      clearResetTokenFromUrl();
      setResetToken('');
    }
    setForgotError(null);
    setForgotSuccess(null);
    setResetError(null);
    setMode('login');
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[#F8F7F4] text-[#111418]">
      <header className="border-b border-[#DFDCD3] bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <a href="/" className="focus:outline-none">
            <BrandLogo size="sm" badge="Admin" />
          </a>
          <a
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFDCD3] bg-[#FAF9F6] px-3 py-1.5 text-xs font-bold text-[#111418] hover:bg-[#F1EFE9]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Trang tìm ảnh</span>
          </a>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-4 py-10">
        {!d1Ready ? (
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
        ) : mode === 'forgot' && !needsBootstrap ? (
          <div className="w-full max-w-md rounded-2xl border border-[#DFDCD3] bg-white p-6 shadow-[0_8px_30px_rgba(17,20,24,0.06)]">
            <div className="mb-5 space-y-1">
              <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF1EC] text-[#C93B14]">
                <Mail className="h-5 w-5" />
              </div>
              <h1 className="text-xl font-extrabold text-[#111418]">Quên mật khẩu</h1>
              <p className="text-xs leading-relaxed text-[#4B5360]">
                Nhập địa chỉ email đã liên kết với tài khoản quản trị hoặc nhiếp ảnh gia. Hệ thống
                sẽ gửi đường dẫn đặt lại mật khẩu (hiệu lực 15 phút).
              </p>
            </div>

            {forgotError && (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{forgotError}</span>
              </div>
            )}

            {forgotSuccess && (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>{forgotSuccess}</span>
              </div>
            )}

            <form onSubmit={handleForgotSubmit} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#111418]">
                  Email tài khoản
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="vd: nag@gmail.com"
                  className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#C93B14] focus:bg-white focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={forgotSubmitting}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C93B14] px-4 py-3 text-sm font-bold text-white shadow-[0_5px_16px_rgba(233,78,36,0.28)] transition hover:bg-[#B8330F] disabled:opacity-60"
              >
                {forgotSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Gửi link đặt lại mật khẩu</span>
              </button>
            </form>

            <div className="mt-4 border-t border-[#EFECE4] pt-4 text-center">
              <button
                type="button"
                onClick={switchToLogin}
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-bold text-[#4B5360] hover:text-[#111418]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Quay lại đăng nhập</span>
              </button>
            </div>
          </div>
        ) : mode === 'reset' && !needsBootstrap ? (
          <div className="w-full max-w-md rounded-2xl border border-[#DFDCD3] bg-white p-6 shadow-[0_8px_30px_rgba(17,20,24,0.06)]">
            <div className="mb-5 space-y-1">
              <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF1EC] text-[#C93B14]">
                <KeyRound className="h-5 w-5" />
              </div>
              <h1 className="text-xl font-extrabold text-[#111418]">Đặt lại mật khẩu mới</h1>
              <p className="text-xs leading-relaxed text-[#4B5360]">
                Nhập mật khẩu mới cho tài khoản RunROOE Admin của bạn (tối thiểu 8 ký tự).
              </p>
            </div>

            {resetError && (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{resetError}</span>
              </div>
            )}

            <form onSubmit={handleResetSubmit} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#111418]">
                  Mật khẩu mới (tối thiểu 8 ký tự)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={resetPwd}
                  onChange={(e) => setResetPwd(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#C93B14] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[#111418]">
                  Nhập lại mật khẩu mới
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={resetConfirmPwd}
                  onChange={(e) => setResetConfirmPwd(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#C93B14] focus:bg-white focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={resetSubmitting}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C93B14] px-4 py-3 text-sm font-bold text-white shadow-[0_5px_16px_rgba(233,78,36,0.28)] transition hover:bg-[#B8330F] disabled:opacity-60"
              >
                {resetSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Lưu mật khẩu mới</span>
              </button>
            </form>

            <div className="mt-4 border-t border-[#EFECE4] pt-4 text-center">
              <button
                type="button"
                onClick={switchToLogin}
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-bold text-[#4B5360] hover:text-[#111418]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Quay lại đăng nhập</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-md rounded-2xl border border-[#DFDCD3] bg-white p-6 shadow-[0_8px_30px_rgba(17,20,24,0.06)]">
            <div className="mb-5 space-y-1">
              <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF1EC] text-[#C93B14]">
                <Shield className="h-5 w-5" />
              </div>
              <h1 className="text-xl font-extrabold text-[#111418]">
                {needsBootstrap ? 'Khởi tạo Super Admin đầu tiên' : 'Đăng nhập RunROOE Admin'}
              </h1>
              <p className="text-xs leading-relaxed text-[#4B5360]">
                {needsBootstrap
                  ? 'Tạo tài khoản quản trị cấp cao đầu tiên để quản lý link Google Drive và đội ngũ nhiếp ảnh gia.'
                  : 'Đăng nhập bằng Email hoặc Tên đăng nhập đã được cấp.'}
              </p>
            </div>

            {loginNotice && (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>{loginNotice}</span>
              </div>
            )}

            {authError && (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{authError}</span>
              </div>
            )}

            <form onSubmit={onSubmit} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#111418]">
                  {needsBootstrap ? 'Tên đăng nhập' : 'Email hoặc Tên đăng nhập'}
                </label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={authUsername}
                  onChange={(e) => onUsernameChange(e.target.value)}
                  placeholder={needsBootstrap ? 'vd: admin' : 'vd: admin hoặc email@domain.com'}
                  className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#C93B14] focus:bg-white focus:outline-none"
                />
              </div>

              {needsBootstrap && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#111418]">
                    Tên hiển thị
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={authDisplayName}
                    onChange={(e) => onDisplayNameChange(e.target.value)}
                    placeholder="vd: Quản trị viên ROOE"
                    className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#C93B14] focus:bg-white focus:outline-none"
                  />
                </div>
              )}

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-[#111418]">
                    Mật khẩu {needsBootstrap && '(tối thiểu 8 ký tự)'}
                  </label>
                  {!needsBootstrap && (
                    <button
                      type="button"
                      onClick={() => {
                        setLoginNotice(null);
                        setForgotError(null);
                        setForgotSuccess(null);
                        setForgotEmail(authUsername.includes('@') ? authUsername.trim() : '');
                        setMode('forgot');
                      }}
                      className="cursor-pointer text-[11px] font-bold text-[#C93B14] hover:underline"
                    >
                      Quên mật khẩu?
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  required
                  minLength={needsBootstrap ? 8 : 1}
                  maxLength={128}
                  autoComplete={needsBootstrap ? 'new-password' : 'current-password'}
                  value={authPassword}
                  onChange={(e) => onPasswordChange(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#C93B14] focus:bg-white focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={authSubmitting}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C93B14] px-4 py-3 text-sm font-bold text-white shadow-[0_5px_16px_rgba(233,78,36,0.28)] transition hover:bg-[#B8330F] disabled:opacity-60"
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
