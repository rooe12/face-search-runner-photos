import { type FormEvent, useState } from 'react';
import {
  Calendar,
  Copy,
  Crown,
  Key,
  Lock,
  Mail,
  RefreshCw,
  Search,
  Sparkles,
  Unlock,
  UserPlus,
} from 'lucide-react';
import { AdminRole, AdminUser, PhotographerTier } from '../types';

const TIER_META: Record<
  PhotographerTier,
  { label: string; quota: string; badgeClass: string }
> = {
  free: {
    label: 'FREE',
    quota: '3.000 ảnh • 30 ngày • QR Header',
    badgeClass: 'bg-[#F1EFE9] text-[#4B5360]',
  },
  pro: {
    label: 'PRO',
    quota: '15.000 ảnh • 90 ngày • Full VietQR',
    badgeClass: 'bg-blue-50 text-blue-700',
  },
  event: {
    label: 'EVENT',
    quota: 'Không giới hạn • 180 ngày • Auto ghim',
    badgeClass: 'bg-amber-100 text-amber-800',
  },
};

interface AdminUsersTabProps {
  currentUser: AdminUser;
  filteredUsers: AdminUser[];
  newUsername: string;
  newDisplayName: string;
  newEmail: string;
  newPassword: string;
  newRole: AdminRole;
  newTier: PhotographerTier;
  newExpiresAt: string;
  userSubmitting: boolean;
  userQuery: string;
  onNewUsernameChange: (v: string) => void;
  onNewDisplayNameChange: (v: string) => void;
  onNewEmailChange: (v: string) => void;
  onNewPasswordChange: (v: string) => void;
  onNewRoleChange: (v: AdminRole) => void;
  onNewTierChange: (v: PhotographerTier) => void;
  onNewExpiresAtChange: (v: string) => void;
  onUserQueryChange: (v: string) => void;
  onCreateUser: (e: FormEvent) => void;
  onEditEmail: (u: AdminUser) => void;
  onChangeTier: (u: AdminUser, nextTier: PhotographerTier) => void;
  onChangeExpiry: (u: AdminUser, nextExpiresAt: string) => void;
  onRegenerateApiKey: (u: AdminUser) => void;
  onCopyApiKey: (apiKey: string) => void;
  onResetPassword: (u: AdminUser) => void;
  onToggleActive: (u: AdminUser) => void;
  onDeleteUser: (u: AdminUser) => void;
}

export function AdminUsersTab({
  currentUser,
  filteredUsers,
  newUsername,
  newDisplayName,
  newEmail,
  newPassword,
  newRole,
  newTier,
  newExpiresAt,
  userSubmitting,
  userQuery,
  onNewUsernameChange,
  onNewDisplayNameChange,
  onNewEmailChange,
  onNewPasswordChange,
  onNewRoleChange,
  onNewTierChange,
  onNewExpiresAtChange,
  onUserQueryChange,
  onCreateUser,
  onEditEmail,
  onChangeTier,
  onChangeExpiry,
  onRegenerateApiKey,
  onCopyApiKey,
  onResetPassword,
  onToggleActive,
  onDeleteUser,
}: AdminUsersTabProps) {
  const [tierFilter, setTierFilter] = useState<'all' | 'super_admin' | PhotographerTier>('all');

  const counts = {
    total: filteredUsers.length,
    free: filteredUsers.filter((u) => u.role !== 'super_admin' && (u.tier || 'free') === 'free')
      .length,
    pro: filteredUsers.filter((u) => u.role !== 'super_admin' && u.tier === 'pro').length,
    event: filteredUsers.filter((u) => u.role !== 'super_admin' && u.tier === 'event').length,
  };

  const displayedUsers = filteredUsers.filter((u) => {
    if (tierFilter === 'all') return true;
    if (tierFilter === 'super_admin') return u.role === 'super_admin';
    return u.role !== 'super_admin' && (u.tier || 'free') === tierFilter;
  });

  return (
    <div className="space-y-5">
      {/* KPI Phân hạng NAG */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#DFDCD3] bg-white p-3.5">
          <p className="text-[11px] font-bold uppercase text-[#4B5360]">Tổng tài khoản</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-[#111418]">{counts.total}</p>
        </div>
        <div className="rounded-2xl border border-[#DFDCD3] bg-white p-3.5">
          <p className="text-[11px] font-bold uppercase text-[#4B5360]">Hạng Free</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-[#111418]">{counts.free}</p>
          <p className="text-[10px] text-[#4B5360]">3.000 ảnh • 30 ngày</p>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-3.5">
          <p className="text-[11px] font-bold uppercase text-blue-700">Hạng Pro</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-blue-900">{counts.pro}</p>
          <p className="text-[10px] text-blue-700">15.000 ảnh • 90 ngày</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3.5">
          <p className="text-[11px] font-bold uppercase text-amber-800">Hạng Event</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-amber-950">{counts.event}</p>
          <p className="text-[10px] text-amber-800">Không giới hạn • 180 ngày</p>
        </div>
      </div>

      {/* Form thêm tài khoản NAG / Admin */}
      <section className="rounded-2xl border border-[#DFDCD3] bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-base font-extrabold text-[#111418]">
              Thêm tài khoản Nhiếp ảnh gia / Admin
            </h1>
            <p className="mt-0.5 text-xs text-[#4B5360]">
              Mỗi tài khoản tự động được cấp <code className="font-mono">api_key</code> riêng và áp
              dụng hạn mức theo hạng <strong>Free / Pro / Event</strong>.
            </p>
          </div>
        </div>
        <form onSubmit={onCreateUser} className="mt-4 grid gap-3 sm:grid-cols-12">
          <div className="sm:col-span-3">
            <label className="mb-1 block text-xs font-bold">Tên đăng nhập *</label>
            <input
              type="text"
              required
              value={newUsername}
              onChange={(e) => onNewUsernameChange(e.target.value)}
              placeholder="vd: tien_photo"
              className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3 py-2 text-sm focus:border-[#C93B14] focus:bg-white focus:outline-none"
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
              className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3 py-2 text-sm focus:border-[#C93B14] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-xs font-bold">Email (đăng nhập &amp; lấy lại MK)</label>
            <input
              type="email"
              maxLength={120}
              value={newEmail}
              onChange={(e) => onNewEmailChange(e.target.value)}
              placeholder="vd: nag@gmail.com"
              className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3 py-2 text-sm focus:border-[#C93B14] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-xs font-bold">Mật khẩu *</label>
            <input
              type="password"
              required
              minLength={8}
              maxLength={128}
              value={newPassword}
              onChange={(e) => onNewPasswordChange(e.target.value)}
              placeholder=">= 8 ký tự"
              className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3 py-2 text-sm focus:border-[#C93B14] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-xs font-bold">Vai trò</label>
            <select
              value={newRole}
              onChange={(e) => onNewRoleChange(e.target.value as AdminRole)}
              className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3 py-2 text-sm focus:border-[#C93B14] focus:bg-white focus:outline-none"
            >
              <option value="photographer">Nhiếp ảnh gia</option>
              <option value="super_admin">Super Admin</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-xs font-bold">Hạng NAG</label>
            <select
              value={newRole === 'super_admin' ? 'event' : newTier}
              disabled={newRole === 'super_admin'}
              onChange={(e) => onNewTierChange(e.target.value as PhotographerTier)}
              className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3 py-2 text-sm font-semibold focus:border-[#C93B14] focus:bg-white focus:outline-none disabled:opacity-55"
            >
              <option value="free">Free (3.000 ảnh)</option>
              <option value="pro">Pro (15.000 ảnh)</option>
              <option value="event">Event (Không giới hạn)</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-xs font-bold">Hạn dùng (tùy chọn)</label>
            <input
              type="date"
              value={newExpiresAt}
              onChange={(e) => onNewExpiresAtChange(e.target.value)}
              className="w-full rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-2.5 py-2 text-xs font-semibold focus:border-[#C93B14] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="flex items-end sm:col-span-3">
            <button
              type="submit"
              disabled={userSubmitting}
              className="inline-flex h-[38px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#111418] px-5 text-xs font-bold text-white hover:bg-[#262B33] disabled:opacity-60"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Tạo tài khoản</span>
            </button>
          </div>
        </form>
      </section>

      {/* Bộ lọc + Tìm kiếm */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'all', label: 'Tất cả' },
              { key: 'super_admin', label: 'Super Admin' },
              { key: 'free', label: 'Free' },
              { key: 'pro', label: 'Pro' },
              { key: 'event', label: 'Event' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setTierFilter(tab.key)}
              className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-bold transition ${
                tierFilter === tab.key
                  ? 'bg-[#111418] text-white'
                  : 'border border-[#DFDCD3] bg-white text-[#4B5360] hover:text-[#111418]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#4B5360]" />
          <input
            type="text"
            value={userQuery}
            onChange={(e) => onUserQueryChange(e.target.value)}
            placeholder="Tìm tên đăng nhập, họ tên hoặc email..."
            className="w-full rounded-xl border border-[#DFDCD3] bg-white py-2 pr-3 pl-9 text-xs font-medium text-[#111418] focus:border-[#C93B14] focus:outline-none"
          />
        </div>
      </div>

      {/* Bảng danh sách tài khoản Desktop */}
      <div className="hidden overflow-x-auto rounded-2xl border border-[#DFDCD3] bg-white lg:block">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#DFDCD3] bg-[#FAF9F6] text-[11px] uppercase text-[#4B5360]">
            <tr>
              <th className="px-4 py-3 font-bold">Tài khoản</th>
              <th className="px-4 py-3 font-bold">Vai trò &amp; Hạng NAG</th>
              <th className="px-4 py-3 font-bold">API Key &amp; Hạn dùng</th>
              <th className="px-4 py-3 font-bold">Giải / Ảnh</th>
              <th className="px-4 py-3 font-bold">Trạng thái</th>
              <th className="px-4 py-3 text-right font-bold">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E3DA]">
            {displayedUsers.map((u) => {
              const isSelf = u.id === currentUser.id;
              const tier: PhotographerTier = u.role === 'super_admin' ? 'event' : u.tier || 'free';
              const meta = TIER_META[tier];
              return (
                <tr key={u.id} className="hover:bg-[#FAF9F6]">
                  <td className="px-4 py-3">
                    <p className="font-extrabold text-[#111418]">
                      {u.display_name}
                      {isSelf && (
                        <span className="ml-1.5 rounded bg-[#FFF1EC] px-1.5 py-0.5 text-[10px] font-bold text-[#B8330F]">
                          Bạn
                        </span>
                      )}
                    </p>
                    <p className="font-mono text-[11px] text-[#4B5360]">
                      #{u.id} • @{u.username}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[#4B5360]">
                      <Mail className="h-3 w-3 shrink-0" />
                      {u.email ? (
                        <span className="truncate max-w-[180px]">{u.email}</span>
                      ) : (
                        <span className="italic text-[#4B5360]">Chưa gắn email</span>
                      )}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    {u.role === 'super_admin' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#111418] px-2.5 py-0.5 text-[11px] font-bold text-white">
                        <Crown className="h-3 w-3 text-amber-300" />
                        Super Admin
                      </span>
                    ) : (
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label={`Đổi hạng cho ${u.username}`}
                            value={tier}
                            onChange={(e) =>
                              onChangeTier(u, e.target.value as PhotographerTier)
                            }
                            className={`cursor-pointer rounded-lg border border-[#DFDCD3] px-2 py-1 text-[11px] font-extrabold focus:border-[#C93B14] focus:outline-none ${meta.badgeClass}`}
                          >
                            <option value="free">FREE</option>
                            <option value="pro">PRO</option>
                            <option value="event">EVENT</option>
                          </select>
                        </div>
                        <p className="text-[10px] text-[#4B5360]">{meta.quota}</p>
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="space-y-1">
                      {u.api_key && (
                        <div className="flex items-center gap-1">
                          <Key className="h-3 w-3 shrink-0 text-[#4B5360]" />
                          <code className="max-w-[130px] truncate rounded bg-[#FAF9F6] px-1.5 py-0.5 font-mono text-[10px] text-[#111418]">
                            {u.api_key}
                          </code>
                          <button
                            type="button"
                            onClick={() => onCopyApiKey(u.api_key!)}
                            title="Sao chép API Key"
                            className="cursor-pointer rounded p-1 text-[#4B5360] hover:bg-[#F1EFE9] hover:text-[#111418]"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRegenerateApiKey(u)}
                            title="Tạo lại API Key mới"
                            className="cursor-pointer rounded p-1 text-[#4B5360] hover:bg-[#F1EFE9] hover:text-[#C93B14]"
                          >
                            <RefreshCw className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                      {u.role !== 'super_admin' && (
                        <div className="flex items-center gap-1">
                          <Calendar className="h-3 w-3 shrink-0 text-[#4B5360]" />
                          <input
                            type="date"
                            aria-label={`Hạn dùng của ${u.username}`}
                            value={u.expires_at || ''}
                            onChange={(e) => onChangeExpiry(u, e.target.value)}
                            className="rounded border border-[#DFDCD3] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#111418]"
                          />
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    <p className="font-bold text-[#111418]">{u.albums_count ?? 0} giải</p>
                    <p className="text-[10px] text-[#4B5360]">
                      {(u.total_photos ?? 0).toLocaleString('vi-VN')} ảnh
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        u.is_active === 1
                          ? 'bg-[#E8F7F0] text-[#097947]'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {u.is_active === 1 ? 'Hoạt động' : 'Đã khóa'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => onEditEmail(u)}
                        className="cursor-pointer rounded-lg border border-[#DFDCD3] bg-white px-2.5 py-1.5 text-[11px] font-bold hover:bg-[#F1EFE9]"
                      >
                        Email
                      </button>
                      <button
                        type="button"
                        onClick={() => onResetPassword(u)}
                        className="cursor-pointer rounded-lg border border-[#DFDCD3] bg-white px-2.5 py-1.5 text-[11px] font-bold hover:bg-[#F1EFE9]"
                      >
                        Đổi MK
                      </button>
                      {!isSelf && (
                        <>
                          <button
                            type="button"
                            onClick={() => onToggleActive(u)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#DFDCD3] bg-white px-2.5 py-1.5 text-[11px] font-bold hover:bg-[#F1EFE9]"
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
                            className="cursor-pointer rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-bold text-red-700 hover:bg-red-100"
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

      {/* Thẻ tài khoản Mobile */}
      <div className="space-y-2.5 lg:hidden">
        {displayedUsers.map((u) => {
          const isSelf = u.id === currentUser.id;
          const tier: PhotographerTier = u.role === 'super_admin' ? 'event' : u.tier || 'free';
          const meta = TIER_META[tier];
          return (
            <div key={u.id} className="rounded-2xl border border-[#DFDCD3] bg-white p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-extrabold text-[#111418]">{u.display_name}</p>
                  <p className="font-mono text-xs text-[#4B5360]">
                    #{u.id} • @{u.username} • {u.albums_count ?? 0} giải •{' '}
                    {(u.total_photos ?? 0).toLocaleString('vi-VN')} ảnh
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[#4B5360]">
                    <Mail className="h-3 w-3 shrink-0" />
                    {u.email ? (
                      <span className="truncate">{u.email}</span>
                    ) : (
                      <span className="italic text-[#4B5360]">Chưa gắn email</span>
                    )}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    u.is_active === 1 ? 'bg-[#E8F7F0] text-[#097947]' : 'bg-red-50 text-red-700'
                  }`}
                >
                  {u.is_active === 1 ? 'Hoạt động' : 'Đã khóa'}
                </span>
              </div>

              {u.role !== 'super_admin' && (
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] p-2.5">
                  <div>
                    <p className="mb-1 text-[10px] font-bold uppercase text-[#4B5360]">Hạng NAG</p>
                    <select
                      value={tier}
                      onChange={(e) => onChangeTier(u, e.target.value as PhotographerTier)}
                      className={`w-full rounded-lg border border-[#DFDCD3] px-2 py-1 text-xs font-extrabold ${meta.badgeClass}`}
                    >
                      <option value="free">FREE</option>
                      <option value="pro">PRO</option>
                      <option value="event">EVENT</option>
                    </select>
                  </div>
                  <div>
                    <p className="mb-1 text-[10px] font-bold uppercase text-[#4B5360]">Hạn dùng</p>
                    <input
                      type="date"
                      value={u.expires_at || ''}
                      onChange={(e) => onChangeExpiry(u, e.target.value)}
                      className="w-full rounded-lg border border-[#DFDCD3] bg-white px-2 py-1 text-xs font-semibold"
                    />
                  </div>
                </div>
              )}

              {u.api_key && (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF9F6] px-2.5 py-1.5 text-[11px]">
                  <span className="flex min-w-0 items-center gap-1.5 font-mono text-[#4B5360]">
                    <Sparkles className="h-3 w-3 shrink-0 text-[#C93B14]" />
                    <span className="truncate">{u.api_key}</span>
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onCopyApiKey(u.api_key!)}
                      className="cursor-pointer rounded bg-white px-2 py-1 text-[10px] font-bold text-[#111418] border border-[#DFDCD3]"
                    >
                      Copy
                    </button>
                    <button
                      type="button"
                      onClick={() => onRegenerateApiKey(u)}
                      className="cursor-pointer rounded bg-white px-2 py-1 text-[10px] font-bold text-[#C93B14] border border-[#DFDCD3]"
                    >
                      Đổi
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onEditEmail(u)}
                  className="cursor-pointer rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3 py-1.5 text-xs font-bold"
                >
                  Sửa email
                </button>
                <button
                  type="button"
                  onClick={() => onResetPassword(u)}
                  className="cursor-pointer rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3 py-1.5 text-xs font-bold"
                >
                  Đổi mật khẩu
                </button>
                {!isSelf && (
                  <>
                    <button
                      type="button"
                      onClick={() => onToggleActive(u)}
                      className="cursor-pointer rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] px-3 py-1.5 text-xs font-bold"
                    >
                      {u.is_active === 1 ? 'Khóa' : 'Mở khóa'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteUser(u)}
                      className="cursor-pointer rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700"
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
