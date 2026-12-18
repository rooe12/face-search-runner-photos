import { History, Loader2, RefreshCw, Search } from 'lucide-react';
import { AuditLogEntry } from '../types';

interface AdminAuditTabProps {
  logs: AuditLogEntry[];
  loading: boolean;
  query: string;
  onQueryChange: (v: string) => void;
  onRefresh: () => void;
}

const ACTION_META: Record<string, { label: string; cls: string }> = {
  'album.create': { label: 'Tạo giải', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  'album.update': { label: 'Sửa giải', cls: 'bg-sky-50 text-sky-700 ring-sky-200' },
  'album.transfer_owner': { label: 'Chuyển chủ giải', cls: 'bg-purple-50 text-purple-700 ring-purple-200' },
  'album.collaborators': { label: 'Mời cộng tác', cls: 'bg-indigo-50 text-indigo-700 ring-indigo-200' },
  'album.resync': { label: 'Quét cả giải', cls: 'bg-amber-50 text-amber-800 ring-amber-200' },
  'album.rescan_bib': { label: 'Quét BIB', cls: 'bg-amber-50 text-amber-800 ring-amber-200' },
  'album.delete': { label: 'Xóa giải', cls: 'bg-red-50 text-red-700 ring-red-200' },
  'source.add': { label: 'Thêm link Drive', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  'source.resync': { label: 'Quét lại nguồn', cls: 'bg-amber-50 text-amber-800 ring-amber-200' },
  'source.delete': { label: 'Xóa nguồn Drive', cls: 'bg-red-50 text-red-700 ring-red-200' },
  'user.create': { label: 'Tạo tài khoản', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  'user.update': { label: 'Sửa tài khoản', cls: 'bg-sky-50 text-sky-700 ring-sky-200' },
  'user.update_email': { label: 'Đổi email', cls: 'bg-sky-50 text-sky-700 ring-sky-200' },
  'user.delete': { label: 'Xóa tài khoản', cls: 'bg-red-50 text-red-700 ring-red-200' },
  'auth.forgot_password': { label: 'Quên mật khẩu', cls: 'bg-amber-50 text-amber-800 ring-amber-200' },
  'auth.reset_password': { label: 'Đặt lại MK', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  'settings.update': { label: 'Đổi cài đặt', cls: 'bg-slate-100 text-slate-700 ring-slate-200' },
};

function formatVnDateTime(utcRaw: string): string {
  if (!utcRaw) return '';
  const iso = utcRaw.includes('T') ? utcRaw : utcRaw.replace(' ', 'T') + 'Z';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return utcRaw;
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminAuditTab({
  logs,
  loading,
  query,
  onQueryChange,
  onRefresh,
}: AdminAuditTabProps) {
  const q = query.trim().toLowerCase();
  const filtered = q
    ? logs.filter(
        (l) =>
          l.actor_username.toLowerCase().includes(q) ||
          l.action.toLowerCase().includes(q) ||
          l.target_label.toLowerCase().includes(q) ||
          l.details.toLowerCase().includes(q)
      )
    : logs;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black tracking-tight text-[#111418]">Nhật ký thao tác</h1>
          <p className="text-xs text-[#5A6270]">
            Lưu vết các thao tác tạo/sửa/xóa giải, nạp hoặc xóa nguồn Drive, mời cộng tác và quản lý tài khoản.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E8E6DF] bg-white px-3.5 py-2 text-xs font-bold text-[#111418] hover:bg-[#FAF9F6] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#5A6270]" />
        <input
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Tìm theo tài khoản (@username), tên giải, hành động hoặc chi tiết..."
          className="w-full rounded-xl border border-[#E8E6DF] bg-white py-2.5 pr-4 pl-10 text-xs font-medium text-[#111418] focus:border-[#E94E24] focus:outline-none"
        />
      </div>

      {loading && logs.length === 0 ? (
        <div className="flex items-center justify-center rounded-2xl border border-[#E8E6DF] bg-white py-12 text-xs text-[#5A6270]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#E94E24]" />
          Đang tải nhật ký thao tác...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D8D5CC] bg-white px-6 py-10 text-center text-xs text-[#5A6270]">
          <History className="mx-auto mb-2 h-7 w-7 text-[#5A6270]/50" />
          Chưa có bản ghi nhật ký nào phù hợp.
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-2xl border border-[#E8E6DF] bg-white lg:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E8E6DF] bg-[#FAF9F6] text-[11px] font-bold uppercase tracking-wide text-[#5A6270]">
                <tr>
                  <th className="px-4 py-3">Thời gian</th>
                  <th className="px-4 py-3">Người thực hiện</th>
                  <th className="px-4 py-3">Thao tác</th>
                  <th className="px-4 py-3">Đối tượng</th>
                  <th className="px-4 py-3">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E6DF]">
                {filtered.map((item) => {
                  const meta = ACTION_META[item.action] || {
                    label: item.action,
                    cls: 'bg-slate-100 text-slate-700 ring-slate-200',
                  };
                  return (
                    <tr key={item.id} className="hover:bg-[#FAF9F6]/70">
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-[11px] text-[#5A6270]">
                        {formatVnDateTime(item.created_at)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="font-bold text-[#111418]">@{item.actor_username}</span>
                        {item.actor_role && (
                          <span className="ml-1.5 text-[10px] text-[#5A6270]">
                            ({item.actor_role === 'super_admin' ? 'Admin' : 'CTV/Nhiếp ảnh'})
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold ring-1 ${meta.cls}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="max-w-[220px] truncate px-4 py-3 font-semibold text-[#111418]">
                        {item.target_label || '—'}
                      </td>
                      <td className="px-4 py-3 text-[11px] text-[#5A6270]">
                        {item.details || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="space-y-2.5 lg:hidden">
            {filtered.map((item) => {
              const meta = ACTION_META[item.action] || {
                label: item.action,
                cls: 'bg-slate-100 text-slate-700 ring-slate-200',
              };
              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[#E8E6DF] bg-white p-3.5 text-xs shadow-[0_1px_2px_rgba(17,20,24,0.03)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold ring-1 ${meta.cls}`}
                    >
                      {meta.label}
                    </span>
                    <span className="text-[10px] tabular-nums text-[#5A6270]">
                      {formatVnDateTime(item.created_at)}
                    </span>
                  </div>
                  <p className="mt-1.5 font-bold text-[#111418]">
                    @{item.actor_username}
                    {item.target_label ? ` → ${item.target_label}` : ''}
                  </p>
                  {item.details && (
                    <p className="mt-0.5 text-[11px] text-[#5A6270]">{item.details}</p>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
