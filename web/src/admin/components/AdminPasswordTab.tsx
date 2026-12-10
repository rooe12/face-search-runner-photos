import { type FormEvent } from 'react';

interface AdminPasswordTabProps {
  username: string;
  curPwd: string;
  nextPwd: string;
  confirmPwd: string;
  pwdSubmitting: boolean;
  onCurPwdChange: (v: string) => void;
  onNextPwdChange: (v: string) => void;
  onConfirmPwdChange: (v: string) => void;
  onSubmit: (e: FormEvent) => void;
}

export function AdminPasswordTab({
  username,
  curPwd,
  nextPwd,
  confirmPwd,
  pwdSubmitting,
  onCurPwdChange,
  onNextPwdChange,
  onConfirmPwdChange,
  onSubmit,
}: AdminPasswordTabProps) {
  return (
    <section className="max-w-md rounded-2xl border border-[#E8E6DF] bg-white p-5 shadow-[0_1px_3px_rgba(17,20,24,0.04)]">
      <h1 className="text-base font-extrabold text-[#111418]">Đổi mật khẩu cá nhân</h1>
      <p className="mt-1 text-xs text-[#5A6270]">
        Đang đăng nhập với tài khoản <strong>@{username}</strong>.
      </p>

      <form onSubmit={onSubmit} className="mt-4 space-y-3">
        <div>
          <label className="mb-1 block text-xs font-bold">Mật khẩu hiện tại</label>
          <input
            type="password"
            required
            maxLength={128}
            value={curPwd}
            onChange={(e) => onCurPwdChange(e.target.value)}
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
            maxLength={128}
            value={nextPwd}
            onChange={(e) => onNextPwdChange(e.target.value)}
            className="w-full rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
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
  );
}
