import { AlertCircle, CheckCircle2, Globe, Link2, Loader2, Lock } from 'lucide-react';
import { AdminAlbum } from '../types';

export function countValidDriveLinks(raw: string): number {
  const tokens = raw
    .split(/[\r\n,;\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  for (const t of tokens) {
    const m1 = t.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
    const m2 = t.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
    const id = m1?.[1] || m2?.[1] || (/^[a-zA-Z0-9_-]{15,80}$/.test(t) ? t : null);
    if (id) seen.add(id);
  }
  return seen.size;
}

export function StatusBadge({ status }: { status: 'queued' | 'indexing' | 'done' | 'error' }) {
  if (status === 'done') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F7F0] px-2.5 py-0.5 text-[11px] font-bold text-[#0D9459]">
        <CheckCircle2 className="h-3 w-3" />
        Hoàn tất
      </span>
    );
  }
  if (status === 'indexing' || status === 'queued') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF1EC] px-2.5 py-0.5 text-[11px] font-bold text-[#CC3D16]">
        <Loader2 className="h-3 w-3 animate-spin" />
        {status === 'queued' ? 'Đang chờ' : 'Đang quét'}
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

export function VisibilityBadge({ album }: { album: AdminAlbum }) {
  if (album.visibility === 'unlisted') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
        <Link2 className="h-2.5 w-2.5" />
        Link riêng{album.access_passcode ? ' • PIN' : ''}
      </span>
    );
  }
  if (album.visibility === 'private') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#111418] px-2 py-0.5 text-[10px] font-bold text-white">
        <Lock className="h-2.5 w-2.5" />
        {album.private_scope === 'owner_only' ? 'Riêng tư (Chỉ tôi)' : 'Riêng tư (Nội bộ)'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F7F0] px-2 py-0.5 text-[10px] font-bold text-[#0D9459]">
      <Globe className="h-2.5 w-2.5" />
      Công khai
    </span>
  );
}
