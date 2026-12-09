import { ScanFace } from 'lucide-react';

interface HeaderProps {
  totalAlbums: number;
}

export function Header({ totalAlbums }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E6E4DD] bg-[#F7F6F2]/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
        <a
          href="/"
          className="flex items-center gap-2.5 text-[#13161B] focus:outline-none"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E94E24] text-white shadow-sm">
            <ScanFace className="h-5 w-5" strokeWidth={2.2} />
          </span>
          <div className="leading-tight">
            <span className="block text-[15px] font-extrabold tracking-tight">
              RunSnap
            </span>
            <span className="block text-[11px] font-medium text-[#5A6270]">
              Tìm ảnh chạy bộ miễn phí
            </span>
          </div>
        </a>

        <div className="flex items-center gap-2 text-xs font-medium text-[#5A6270]">
          {totalAlbums > 0 && (
            <span className="rounded-full border border-[#E6E4DD] bg-white px-2.5 py-1 tabular-nums text-[#13161B]">
              {totalAlbums} giải chạy
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
