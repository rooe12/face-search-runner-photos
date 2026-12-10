import { type FormEvent } from 'react';
import { Lock, Search, Unlock, UserPlus } from 'lucide-react';
import { AdminRole, AdminUser } from '../types';

interface AdminUsersTabProps {
  currentUser: AdminUser;
  filteredUsers: AdminUser[];
  newUsername: string;
  newDisplayName: string;
  newPassword: string;
  newRole: AdminRole;
  userSubmitting: boolean;
  userQuery: string;
  onNewUsernameChange: (v: string) => void;
  onNewDisplayNameChange: (v: string) => void;
  onNewPasswordChange: (v: string) => void;
  onNewRoleChange: (v: AdminRole) => void;
  onUserQueryChange: (v: string) => void;
  onCreateUser: (e: FormEvent) => void;
  onResetPassword: (u: AdminUser) => void;
  onToggleActive: (u: AdminUser) => void;
  onDeleteUser: (u: AdminUser) => void;
}

export function AdminUsersTab({
  currentUser,
  filteredUsers,
  newUsername,
  newDisplayName,
  newPassword,
  newRole,
  userSubmitting,
  userQuery,
  onNewUsernameChange,
  onNewDisplayNameChange,
  onNewPasswordChange,
  onNewRoleChange,
  onUserQueryChange,
  onCreateUser,
  onResetPassword,
  onToggleActive,
  onDeleteUser,
}: AdminUsersTabProps) {
  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#E8E6DF] bg-white p-4 sm:p-5">
        <h1 className="text-base font-extrabold text-[#111418]">
          Thêm tài khoản Nhiếp ảnh gia / Admin
        </h1>
        <form onSubmit={onCreateUser} className="mt-4 grid gap-3 sm:grid-cols-12">
          <div className="sm:col-span-3">
            <label className="mb-1 block text-xs font-bold">Tên đăng nhập *</label>
            <input
              type="text"
              required
              value={newUsername}
              onChange={(e) => onNewUsernameChange(e.target.value)}
              placeholder="vd: tien_photo"
              className="w-full rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3 py-2 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-xs font-bold">Tên hiển thị</label>
            <input
              type="text"
              maxLength={80}
              value={newDisplayName}
              onChange={(e) => onNewDisplayNameChange(e.target.value)}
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
              maxLength={128}
              value={newPassword}
              onChange={(e) => onNewPasswordChange(e.target.value)}
              placeholder=">= 8 ký tự"
              className="w-full rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3 py-2 text-sm focus:border-[#E94E24] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-bold">Vai trò</label>
            <select
              value={newRole}
              onChange={(e) => onNewRoleChange(e.target.value as AdminRole)}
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
          onChange={(e) => onUserQueryChange(e.target.value)}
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
              const isSelf = u.id === currentUser.id;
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
                        onClick={() => onResetPassword(u)}
                        className="cursor-pointer rounded-lg border border-[#E8E6DF] bg-white px-2.5 py-1 text-[11px] font-semibold hover:bg-[#F1EFE9]"
                      >
                        Đặt lại MK
                      </button>
                      {!isSelf && (
                        <>
                          <button
                            type="button"
                            onClick={() => onToggleActive(u)}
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
                            onClick={() => onDeleteUser(u)}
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
          const isSelf = u.id === currentUser.id;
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
                  onClick={() => onResetPassword(u)}
                  className="flex-1 cursor-pointer rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] py-2 text-xs font-bold text-[#111418]"
                >
                  Đặt lại MK
                </button>
                {!isSelf && (
                  <>
                    <button
                      type="button"
                      onClick={() => onToggleActive(u)}
                      className="flex-1 cursor-pointer rounded-xl border border-[#E8E6DF] bg-white py-2 text-xs font-bold text-[#111418]"
                    >
                      {u.is_active === 1 ? 'Khóa' : 'Mở khóa'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteUser(u)}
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
  );
}
