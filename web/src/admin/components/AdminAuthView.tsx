import { type FormEvent } from 'react';
import { AlertCircle, ArrowLeft, Database, Loader2, Shield } from 'lucide-react';
import { BrandLogo } from '../../components/BrandLogo';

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

            <form onSubmit={onSubmit} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#111418]">
                  Tên đăng nhập
                </label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={authUsername}
                  onChange={(e) => onUsernameChange(e.target.value)}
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
                    maxLength={80}
                    value={authDisplayName}
                    onChange={(e) => onDisplayNameChange(e.target.value)}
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
                  maxLength={128}
                  autoComplete={needsBootstrap ? 'new-password' : 'current-password'}
                  value={authPassword}
                  onChange={(e) => onPasswordChange(e.target.value)}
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
