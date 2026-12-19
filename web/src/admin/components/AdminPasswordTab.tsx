import { type FormEvent, useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Mail } from 'lucide-react';
import { apiFetch } from '../../utils/api';

interface AdminPasswordTabProps {
  username: string;
  currentEmail?: string;
  curPwd: string;
  nextPwd: string;
  confirmPwd: string;
  pwdSubmitting: boolean;
  onCurPwdChange: (v: string) => void;
  onNextPwdChange: (v: string) => void;
  onConfirmPwdChange: (v: string) => void;
  onSubmit: (e: FormEvent) => void;
  onEmailUpdated?: (nextEmail: string) => void;
}

export function AdminPasswordTab({
  username,
  currentEmail = '',
  curPwd,
  nextPwd,
  confirmPwd,
  pwdSubmitting,
  onCurPwdChange,
  onNextPwdChange,
  onConfirmPwdChange,
  onSubmit,
  onEmailUpdated,
}: AdminPasswordTabProps) {
  const [emailInput, setEmailInput] = useState(currentEmail);
  const [emailPwd, setEmailPwd] = useState('');
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailSuccess, setEmailSuccess] = useState<string | null>(null);

  useEffect(() => {
    setEmailInput(currentEmail);
  }, [currentEmail]);

  const handleUpdateEmail = async (e: FormEvent) => {
    e.preventDefault();
    setEmailError(null);
    setEmailSuccess(null);
    setEmailSaving(true);
    try {
      const res = await apiFetch<{ ok: boolean; email: string }>('/api/admin/update-email', {
        method: 'POST',
        body: JSON.stringify({
          email: emailInput.trim(),
          current_password: emailPwd,
        }),
      });
      setEmailPwd('');
      setEmailSuccess(
        res.email
          ? `Đã lưu email khôi phục: ${res.email}. Bạn có thể dùng email này để đăng nhập hoặc lấy lại mật khẩu.`
          : 'Đã gỡ địa chỉ email khỏi tài khoản.'
      );
      onEmailUpdated?.(res.email);
    } catch (err) {
      setEmailError(err instanceof Error ? err.message : 'Không cập nhật được email.');
    } finally {
      setEmailSaving(false);
    }
  };

  return (
    <div className="grid max-w-4xl gap-5 lg:grid-cols-2">
      {/* Thẻ 1: Email đăng nhập & khôi phục mật khẩu */}
      <section className="rounded-2xl border border-[#DFDCD3] bg-white p-5 shadow-[0_1px_3px_rgba(17,20,24,0.04)]">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FFF1EC] text-[#C93B14]">
            <Mail className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-base font-extrabold text-[#111418]">
              Email đăng nhập &amp; khôi phục
            </h1>
            <p className="text-xs text-[#4B5360]">
              Tài khoản <strong>@{username}</strong>
            </p>
          </div>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-[#4B5360]">
          Liên kết email để đăng nhập bằng email thay cho tên đăng nhập và tự đặt lại mật khẩu khi
          quên qua <strong>Quên mật khẩu?</strong>.
        </p>

        <div className="mt-3 rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3 py-2 text-xs">
          <span className="font-semibold text-[#4B5360]">Email hiện tại: </span>
          {currentEmail ? (
            <strong className="font-mono text-[#111418]">{currentEmail}</strong>
          ) : (
            <span className="italic text-amber-700">Chưa liên kết email</span>
          )}
        </div>

        {emailError && (
          <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {emailError}
          </div>
        )}
        {emailSuccess && (
          <div className="mt-3 flex items-start gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
            <span>{emailSuccess}</span>
          </div>
        )}

        <form onSubmit={handleUpdateEmail} className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold">
              Địa chỉ email mới (để trống nếu muốn gỡ)
            </label>
            <input
              type="email"
              maxLength={120}
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="vd: tenban@gmail.com"
              className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#C93B14] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold">Xác nhận mật khẩu hiện tại *</label>
            <input
              type="password"
              required
              maxLength={128}
              value={emailPwd}
              onChange={(e) => setEmailPwd(e.target.value)}
              placeholder="Nhập mật khẩu để xác nhận"
              className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#C93B14] focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={emailSaving}
            className="w-full cursor-pointer rounded-xl bg-[#111418] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#262B33] disabled:opacity-60"
          >
            {emailSaving ? 'Đang lưu email...' : 'Lưu email khôi phục'}
          </button>
        </form>
      </section>

      {/* Thẻ 2: Đổi mật khẩu cá nhân */}
      <section className="rounded-2xl border border-[#DFDCD3] bg-white p-5 shadow-[0_1px_3px_rgba(17,20,24,0.04)]">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FFF1EC] text-[#C93B14]">
            <KeyRound className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[#111418]">Đổi mật khẩu cá nhân</h2>
            <p className="text-xs text-[#4B5360]">
              Đang đăng nhập với tài khoản <strong>@{username}</strong>.
            </p>
          </div>
        </div>

        <form onSubmit={onSubmit} className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold">Mật khẩu hiện tại</label>
            <input
              type="password"
              required
              maxLength={128}
              value={curPwd}
              onChange={(e) => onCurPwdChange(e.target.value)}
              className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#C93B14] focus:bg-white focus:outline-none"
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
              maxLength={128}
              value={nextPwd}
              onChange={(e) => onNextPwdChange(e.target.value)}
              className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#C93B14] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold">Nhập lại mật khẩu mới</label>
            <input
              type="password"
              required
              minLength={8}
              maxLength={128}
              value={confirmPwd}
              onChange={(e) => onConfirmPwdChange(e.target.value)}
              className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#C93B14] focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={pwdSubmitting}
            className="w-full cursor-pointer rounded-xl bg-[#C93B14] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#B8330F] disabled:opacity-60"
          >
            {pwdSubmitting ? 'Đang lưu...' : 'Cập nhật mật khẩu'}
          </button>
        </form>
      </section>
    </div>
  );
}
