import {
  Coffee,
  Copy,
  Globe,
  ImagePlus,
  Link2,
  Loader2,
  Lock,
  Pin,
  RefreshCw,
  Stamp,
  Users,
  X,
} from 'lucide-react';
import {
  AdminAlbum,
  AlbumVisibility,
  CollaboratorOption,
  PrivateAlbumScope,
  WatermarkPosition,
} from '../types';
import { VIETQR_BANKS, buildVietQrImageUrl } from '../../utils/vietqr';
import {
  WATERMARK_POSITIONS,
  getWatermarkOverlayPositionClass,
} from '../../utils/watermark';

interface AlbumEditModalProps {
  album: AdminAlbum;
  isSuperAdmin: boolean;
  globalWatermarkEnabled: boolean;
  globalDonateEnabled: boolean;
  editOwner: string;
  editDisplayName: string;
  editEventDate: string;
  editIsPinned: boolean;
  editCoverImage: string;
  editCoverBusy: boolean;
  editWatermarkEnabled: boolean;
  editWatermarkImage: string;
  editWatermarkBusy: boolean;
  editWatermarkPosition: WatermarkPosition;
  editWatermarkOpacity: number;
  editWatermarkScale: number;
  editDonateEnabled: boolean;
  editDonateBankCode: string;
  editDonateAccountNo: string;
  editDonateAccountName: string;
  editDonateMessage: string;
  editVis: AlbumVisibility;
  editPasscode: string;
  editScope: PrivateAlbumScope;
  editCollaborators: string[];
  collaboratorOptions: CollaboratorOption[];
  visSaving: boolean;
  buildShareLink: (alb: AdminAlbum) => string;
  onClose: () => void;
  onOwnerChange: (v: string) => void;
  onDisplayNameChange: (v: string) => void;
  onEventDateChange: (v: string) => void;
  onIsPinnedChange: (v: boolean) => void;
  onCoverClear: () => void;
  onCoverUrlChange: (v: string) => void;
  onPickCoverFile: (file: File | undefined) => void;
  onWatermarkEnabledChange: (v: boolean) => void;
  onWatermarkClear: () => void;
  onWatermarkUrlChange: (v: string) => void;
  onPickWatermarkFile: (file: File | undefined) => void;
  onWatermarkPositionChange: (v: WatermarkPosition) => void;
  onWatermarkOpacityChange: (v: number) => void;
  onWatermarkScaleChange: (v: number) => void;
  onDonateEnabledChange: (v: boolean) => void;
  onDonateBankCodeChange: (v: string) => void;
  onDonateAccountNoChange: (v: string) => void;
  onDonateAccountNameChange: (v: string) => void;
  onDonateMessageChange: (v: string) => void;
  onVisChange: (v: AlbumVisibility) => void;
  onPasscodeChange: (v: string) => void;
  onScopeChange: (v: PrivateAlbumScope) => void;
  onToggleCollaborator: (username: string) => void;
  onCopyShareLink: (alb: AdminAlbum) => void;
  onSave: (regenerateToken: boolean) => void;
}

export function AlbumEditModal({
  album,
  isSuperAdmin,
  globalWatermarkEnabled,
  globalDonateEnabled,
  editOwner,
  editDisplayName,
  editEventDate,
  editIsPinned,
  editCoverImage,
  editCoverBusy,
  editWatermarkEnabled,
  editWatermarkImage,
  editWatermarkBusy,
  editWatermarkPosition,
  editWatermarkOpacity,
  editWatermarkScale,
  editDonateEnabled,
  editDonateBankCode,
  editDonateAccountNo,
  editDonateAccountName,
  editDonateMessage,
  editVis,
  editPasscode,
  editScope,
  editCollaborators,
  collaboratorOptions,
  visSaving,
  buildShareLink,
  onClose,
  onOwnerChange,
  onDisplayNameChange,
  onEventDateChange,
  onIsPinnedChange,
  onCoverClear,
  onCoverUrlChange,
  onPickCoverFile,
  onWatermarkEnabledChange,
  onWatermarkClear,
  onWatermarkUrlChange,
  onPickWatermarkFile,
  onWatermarkPositionChange,
  onWatermarkOpacityChange,
  onWatermarkScaleChange,
  onDonateEnabledChange,
  onDonateBankCodeChange,
  onDonateAccountNoChange,
  onDonateAccountNameChange,
  onDonateMessageChange,
  onVisChange,
  onPasscodeChange,
  onScopeChange,
  onToggleCollaborator,
  onCopyShareLink,
  onSave,
}: AlbumEditModalProps) {
  const effectiveOwner = (editOwner || album.created_by || '').trim();
  const ownerLower = effectiveOwner.toLowerCase();
  const invitableUsers = collaboratorOptions.filter(
    (u) => u.role !== 'super_admin' && u.username.toLowerCase() !== ownerLower
  );
  const selectedSet = new Set(editCollaborators.map((c) => c.toLowerCase()));
  const hasCurrentOwnerInOptions = collaboratorOptions.some(
    (u) => u.username.toLowerCase() === ownerLower
  );
  const previewQrUrl =
    editDonateEnabled && editDonateBankCode && editDonateAccountNo.trim()
      ? buildVietQrImageUrl({
          bankCode: editDonateBankCode,
          accountNo: editDonateAccountNo.trim(),
          accountName: editDonateAccountName.trim(),
          amount: 30_000,
          addInfo: `Moi ca phe ${editDisplayName.trim() || album.album_name}`,
        })
      : '';
  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#0D1014]/60 p-4 backdrop-blur-xs"
    >
      <div className="my-auto max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#DFDCD3] bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-[#111418]">Cài đặt giải chạy</h2>
            <p className="mt-0.5 truncate font-mono text-[11px] text-[#4B5360]">
              Namespace Pinecone: {album.album_name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#DFDCD3] text-[#4B5360] hover:bg-[#F8F7F4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tên hiển thị + Ngày chạy + Ghim */}
        <div className="mt-4 space-y-3 rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] p-3.5">
          <div>
            <label className="mb-1 block text-xs font-bold text-[#111418]">
              Tên hiển thị cho VĐV (đổi tự do không ảnh hưởng dữ liệu Pinecone)
            </label>
            <input
              type="text"
              maxLength={120}
              value={editDisplayName}
              onChange={(e) => onDisplayNameChange(e.target.value)}
              placeholder={album.album_name}
              className="w-full rounded-xl border border-[#DFDCD3] bg-white px-3 py-2 text-xs font-semibold text-[#111418] focus:border-[#C93B14] focus:outline-none"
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
                onChange={(e) => onEventDateChange(e.target.value)}
                className="w-full rounded-xl border border-[#DFDCD3] bg-white px-3 py-1.5 text-xs font-semibold text-[#111418] focus:border-[#C93B14] focus:outline-none"
              />
            </div>
            <div className="flex items-end">
              <label className="inline-flex w-full cursor-pointer items-center gap-2 rounded-xl border border-[#DFDCD3] bg-white px-3 py-2 text-xs font-bold text-[#111418]">
                <input
                  type="checkbox"
                  checked={editIsPinned}
                  onChange={(e) => onIsPinnedChange(e.target.checked)}
                  className="h-4 w-4 accent-[#E94E24]"
                />
                <Pin className="h-3.5 w-3.5 text-[#C93B14]" />
                <span>Ghim lên đầu</span>
              </label>
            </div>
          </div>

          {/* Đổi / Xóa ảnh bìa */}
          <div className="border-t border-[#DFDCD3] pt-3">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-[#111418]">
                <ImagePlus className="h-3.5 w-3.5 text-[#C93B14]" />
                <span>Ảnh bìa giải chạy</span>
              </label>
              {editCoverImage && (
                <button
                  type="button"
                  onClick={onCoverClear}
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
                  className="h-16 w-28 shrink-0 rounded-xl border border-[#DFDCD3] object-cover"
                />
              ) : (
                <div className="flex h-16 w-28 shrink-0 items-center justify-center rounded-xl border border-dashed border-[#D5D2C9] bg-white text-[10px] font-semibold text-[#4B5360]">
                  Chưa có bìa
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-1.5">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#C93B14]/35 bg-[#FFF1EC] px-2.5 py-1.5 text-[11px] font-bold text-[#B8330F] hover:bg-[#C93B14] hover:text-white">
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
                      onPickCoverFile(e.target.files?.[0]);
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
                  onChange={(e) => onCoverUrlChange(e.target.value)}
                  placeholder="Hoặc dán link ảnh https:// / Google Drive"
                  className="w-full rounded-lg border border-[#DFDCD3] bg-white px-2.5 py-1.5 text-[11px] text-[#111418] focus:border-[#C93B14] focus:outline-none"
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
                onClick={() => onVisChange(opt.key)}
                className={`flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3 text-left transition ${
                  active
                    ? 'border-[#C93B14] bg-[#FFF8F5] ring-1 ring-[#E94E24]/30'
                    : 'border-[#DFDCD3] bg-[#FAF9F6] hover:bg-white'
                }`}
              >
                <span
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                    active ? 'bg-[#C93B14] text-white' : 'bg-white text-[#4B5360]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-extrabold text-[#111418]">{opt.title}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[#4B5360]">{opt.desc}</p>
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
                onChange={(e) => onPasscodeChange(e.target.value)}
                placeholder="VD: DAR2026"
                className="w-full rounded-xl border border-[#DFDCD3] bg-white px-3 py-2 text-xs font-semibold text-[#111418] focus:border-[#C93B14] focus:outline-none"
              />
            </div>

            {album.access_token && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-amber-950">Link bí mật hiện tại:</p>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={buildShareLink({
                      ...album,
                      visibility: 'unlisted',
                    })}
                    className="min-w-0 flex-1 rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-[#111418]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onCopyShareLink({
                        ...album,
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
                  onClick={() => onSave(true)}
                  className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-bold text-amber-900 underline hover:text-[#C93B14] disabled:opacity-50"
                >
                  <RefreshCw className="h-3 w-3" />
                  Tạo lại link bí mật mới (hủy link cũ)
                </button>
              </div>
            )}
          </div>
        )}

        {editVis === 'private' && (
          <div className="mt-4 space-y-2 rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] p-3.5">
            <p className="text-xs font-bold text-[#111418]">Ai được phép xem &amp; tìm giải này?</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onScopeChange('all_accounts')}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  editScope === 'all_accounts'
                    ? 'bg-[#111418] text-white'
                    : 'border border-[#DFDCD3] bg-white text-[#4B5360]'
                }`}
              >
                Mọi tài khoản nội bộ
              </button>
              <button
                type="button"
                onClick={() => onScopeChange('owner_only')}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  editScope === 'owner_only'
                    ? 'bg-[#111418] text-white'
                    : 'border border-[#DFDCD3] bg-white text-[#4B5360]'
                }`}
              >
                Chỉ người tạo (@{album.created_by}) &amp; Super Admin
              </button>
            </div>
          </div>
        )}

        {/* Chủ giải & Cộng tác viên được mời nạp ảnh vào giải (Mô hình B) */}
        <div className="mt-4 space-y-2.5 rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] p-3.5">
          {isSuperAdmin && (
            <div className="pb-2 border-b border-[#DFDCD3]">
              <label className="mb-1 block text-xs font-bold text-[#111418]">
                Chủ giải (Owner — chỉ Super Admin được chuyển)
              </label>
              <select
                value={effectiveOwner}
                onChange={(e) => onOwnerChange(e.target.value)}
                className="w-full rounded-xl border border-[#DFDCD3] bg-white px-3 py-2 text-xs font-semibold text-[#111418] focus:border-[#C93B14] focus:outline-none"
              >
                {!hasCurrentOwnerInOptions && effectiveOwner && (
                  <option value={effectiveOwner}>@{effectiveOwner} (mặc định/hệ thống)</option>
                )}
                {collaboratorOptions.map((u) => (
                  <option key={u.username} value={u.username}>
                    {u.display_name} (@{u.username})
                    {u.role === 'super_admin' ? ' — Super Admin' : ' — Nhiếp ảnh gia'}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-[#C93B14]" />
              <p className="text-xs font-bold text-[#111418]">
                Cộng tác viên nạp ảnh ({editCollaborators.length})
              </p>
            </div>
            <span className="text-[10px] font-semibold text-[#4B5360]">
              Chủ giải: @{effectiveOwner || 'system'}
            </span>
          </div>
          <p className="text-[11px] leading-relaxed text-[#4B5360]">
            Mặc định tài khoản khác không thấy giải này trong Admin. Tích chọn để mời nhiếp ảnh gia
            cùng nạp link Drive (cộng tác viên chỉ quét lại được nguồn do mình nạp, không đổi cài
            đặt hay xóa giải).
          </p>
          {invitableUsers.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[#DFDCD3] bg-white px-3 py-2 text-[11px] text-[#4B5360]">
              Chưa có tài khoản Nhiếp ảnh gia nào khác để mời.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {invitableUsers.map((u) => {
                const checked = selectedSet.has(u.username.toLowerCase());
                return (
                  <label
                    key={u.username}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                      checked
                        ? 'border-[#C93B14] bg-[#FFF2EE] text-[#111418]'
                        : 'border-[#DFDCD3] bg-white text-[#4B5360] hover:border-[#111418]/30'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleCollaborator(u.username)}
                      className="h-3.5 w-3.5 accent-[#E94E24]"
                    />
                    <span className="truncate max-w-[140px]">{u.display_name}</span>
                    <span className="font-mono text-[10px] text-[#4B5360]">@{u.username}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {/* Đóng Watermark / Logo CLB thông minh */}
        <div className="mt-4 space-y-3 rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Stamp className="h-3.5 w-3.5 text-[#C93B14]" />
              <p className="text-xs font-extrabold text-[#111418]">
                Đóng Watermark / Logo CLB thông minh
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-[#111418]">
              <input
                type="checkbox"
                checked={editWatermarkEnabled}
                onChange={(e) => onWatermarkEnabledChange(e.target.checked)}
                className="h-4 w-4 accent-[#E94E24]"
              />
              <span>{editWatermarkEnabled ? 'Đang bật' : 'Đang tắt'}</span>
            </label>
          </div>
          <p className="text-[11px] leading-relaxed text-[#4B5360]">
            Ảnh gốc trên Google Drive được giữ sạch 100%. Logo tự co giãn theo cạnh ngắn của ảnh
            và đóng dấu khi VĐV xem hoặc tải về.
            {!globalWatermarkEnabled && (
              <strong className="text-amber-700">
                {' '}
                (Lưu ý: Super Admin đang TẮT Watermark toàn hệ thống.)
              </strong>
            )}
          </p>

          {editWatermarkEnabled && (
            <div className="space-y-3 border-t border-[#DFDCD3] pt-3">
              {/* Upload Logo PNG */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[#111418]">
                  Logo Watermark (khuyên dùng PNG nền trong suốt)
                </span>
                {editWatermarkImage && (
                  <button
                    type="button"
                    onClick={onWatermarkClear}
                    className="cursor-pointer text-[11px] font-bold text-red-600 hover:underline"
                  >
                    Gỡ logo
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                <div className="flex h-14 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#DFDCD3] bg-[repeating-conic-gradient(#e5e5e5_0%_25%,#ffffff_0%_50%)] bg-[length:12px_12px] p-1.5">
                  {editWatermarkImage ? (
                    <img
                      src={editWatermarkImage}
                      alt="Logo Watermark"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-[10px] font-semibold text-[#4B5360]">Chưa có logo</span>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#C93B14]/35 bg-[#FFF1EC] px-2.5 py-1.5 text-[11px] font-bold text-[#B8330F] hover:bg-[#C93B14] hover:text-white">
                    {editWatermarkBusy ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <ImagePlus className="h-3 w-3" />
                    )}
                    <span>{editWatermarkBusy ? 'Đang nén...' : 'Tải logo PNG'}</span>
                    <input
                      type="file"
                      accept="image/png,image/webp,image/jpeg"
                      className="sr-only"
                      disabled={editWatermarkBusy}
                      onChange={(e) => {
                        onPickWatermarkFile(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <input
                    type="url"
                    value={
                      editWatermarkImage.startsWith('data:') || editWatermarkImage.startsWith('/api/')
                        ? ''
                        : editWatermarkImage
                    }
                    onChange={(e) => onWatermarkUrlChange(e.target.value)}
                    placeholder="Hoặc dán link logo https://"
                    className="w-full rounded-lg border border-[#DFDCD3] bg-white px-2.5 py-1.5 text-[11px] text-[#111418] focus:border-[#C93B14] focus:outline-none"
                  />
                </div>
              </div>

              {/* Vị trí + Kích thước + Độ mờ */}
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#111418]">
                    Vị trí đặt logo
                  </label>
                  <select
                    value={editWatermarkPosition}
                    onChange={(e) => onWatermarkPositionChange(e.target.value as WatermarkPosition)}
                    className="w-full rounded-lg border border-[#DFDCD3] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#111418] focus:border-[#C93B14] focus:outline-none"
                  >
                    {WATERMARK_POSITIONS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 flex items-center justify-between text-[11px] font-bold text-[#111418]">
                    <span>Kích thước logo</span>
                    <span className="font-mono text-[#C93B14]">{editWatermarkScale}%</span>
                  </label>
                  <input
                    type="range"
                    min={10}
                    max={35}
                    step={1}
                    value={editWatermarkScale}
                    onChange={(e) => onWatermarkScaleChange(Number(e.target.value))}
                    className="w-full accent-[#E94E24]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 flex items-center justify-between text-[11px] font-bold text-[#111418]">
                  <span>Độ rõ (Opacity)</span>
                  <span className="font-mono text-[#C93B14]">{editWatermarkOpacity}%</span>
                </label>
                <input
                  type="range"
                  min={20}
                  max={100}
                  step={5}
                  value={editWatermarkOpacity}
                  onChange={(e) => onWatermarkOpacityChange(Number(e.target.value))}
                  className="w-full accent-[#E94E24]"
                />
              </div>

              {/* Live Preview trên ảnh mẫu / ảnh bìa */}
              {editWatermarkImage && (
                <div className="space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-[#4B5360]">
                    Xem trước vị trí đóng logo
                  </p>
                  <div className="relative h-32 w-full overflow-hidden rounded-xl border border-[#DFDCD3] bg-gradient-to-br from-[#2B3340] via-[#465164] to-[#1D232B]">
                    {editCoverImage && (
                      <img
                        src={editCoverImage}
                        alt=""
                        className="h-full w-full object-cover opacity-85"
                      />
                    )}
                    <img
                      src={editWatermarkImage}
                      alt="Xem trước logo"
                      className={`pointer-events-none absolute object-contain drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)] ${getWatermarkOverlayPositionClass(
                        editWatermarkPosition
                      )}`}
                      style={{
                        opacity: Math.max(0.2, Math.min(1, editWatermarkOpacity / 100)),
                        width: `${Math.max(14, Math.min(42, editWatermarkScale * 1.15))}%`,
                        maxHeight: '36%',
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Mời cà phê (Donate via VietQR động) */}
        <div className="mt-4 space-y-3 rounded-xl border border-[#DFDCD3] bg-[#FAF9F6] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Coffee className="h-3.5 w-3.5 text-[#C93B14]" />
              <p className="text-xs font-extrabold text-[#111418]">
                Mời cà phê (Donate via VietQR)
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-[#111418]">
              <input
                type="checkbox"
                checked={editDonateEnabled}
                onChange={(e) => onDonateEnabledChange(e.target.checked)}
                className="h-4 w-4 accent-[#E94E24]"
              />
              <span>{editDonateEnabled ? 'Đang bật' : 'Đang tắt'}</span>
            </label>
          </div>
          <p className="text-[11px] leading-relaxed text-[#4B5360]">
            Tự động tạo mã VietQR động theo số tài khoản của giải/nhiếp ảnh gia. Tự động ẩn hoàn
            toàn nếu tắt hoặc để trống số tài khoản.
            {!globalDonateEnabled && (
              <strong className="text-amber-700">
                {' '}
                (Lưu ý: Super Admin đang TẮT Mời cà phê toàn hệ thống.)
              </strong>
            )}
          </p>

          {editDonateEnabled && (
            <div className="space-y-2.5 border-t border-[#DFDCD3] pt-3">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#111418]">
                    Ngân hàng (VietQR)
                  </label>
                  <select
                    value={editDonateBankCode}
                    onChange={(e) => onDonateBankCodeChange(e.target.value)}
                    className="w-full rounded-lg border border-[#DFDCD3] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#111418] focus:border-[#C93B14] focus:outline-none"
                  >
                    <option value="">-- Chọn ngân hàng --</option>
                    {VIETQR_BANKS.map((b) => (
                      <option key={b.code} value={b.code}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#111418]">
                    Số tài khoản
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    value={editDonateAccountNo}
                    onChange={(e) => onDonateAccountNoChange(e.target.value)}
                    placeholder="VD: 0123456789"
                    className="w-full rounded-lg border border-[#DFDCD3] bg-white px-2.5 py-1.5 font-mono text-xs font-semibold text-[#111418] focus:border-[#C93B14] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#111418]">
                  Tên chủ tài khoản (không dấu càng tốt)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={editDonateAccountName}
                  onChange={(e) => onDonateAccountNameChange(e.target.value)}
                  placeholder="VD: NGUYEN VAN A"
                  className="w-full rounded-lg border border-[#DFDCD3] bg-white px-2.5 py-1.5 text-xs font-semibold uppercase text-[#111418] focus:border-[#C93B14] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#111418]">
                  Lời nhắn cảm ơn (tùy chọn)
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={editDonateMessage}
                  onChange={(e) => onDonateMessageChange(e.target.value)}
                  placeholder="Cảm ơn bạn đã ủng hộ ekip nhiếp ảnh gia!"
                  className="w-full rounded-lg border border-[#DFDCD3] bg-white px-2.5 py-1.5 text-xs text-[#111418] focus:border-[#C93B14] focus:outline-none"
                />
              </div>

              {previewQrUrl && (
                <div className="flex items-center gap-3 rounded-xl border border-[#DFDCD3] bg-white p-2.5">
                  <img
                    src={previewQrUrl}
                    alt="Xem trước VietQR"
                    className="h-24 w-24 shrink-0 rounded-lg border border-[#DFDCD3] object-contain"
                  />
                  <div className="min-w-0 text-[11px] leading-relaxed text-[#4B5360]">
                    <p className="font-extrabold text-[#111418]">Xem trước mã VietQR (mẫu 30.000đ)</p>
                    <p className="mt-0.5">
                      Bạn có thể dùng app ngân hàng quét thử ngay để xác nhận đúng tên và số tài
                      khoản trước khi bấm <strong>Lưu thay đổi</strong>.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-[#DFDCD3] bg-white px-4 py-2 text-xs font-bold text-[#111418] hover:bg-[#FAF9F6]"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={visSaving}
            onClick={() => onSave(false)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#C93B14] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#B8330F] disabled:opacity-55"
          >
            {visSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Lưu thay đổi
          </button>
        </div>
      </div>
    </div>
  );
}
