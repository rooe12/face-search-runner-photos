import { SlidersHorizontal, Trophy } from 'lucide-react';
import { AlbumSummary } from '../types';

interface FilterBarProps {
  albums: AlbumSummary[];
  selectedAlbum: string;
  onSelectAlbum: (album: string) => void;
  threshold: number;
  onChangeThreshold: (value: number) => void;
  hasPendingFilterChange: boolean;
  onApplyFilters: () => void;
  isSearching: boolean;
}

function getThresholdLabel(val: number): string {
  if (val <= 0.36) return 'Mở rộng (tìm nhiều ảnh hơn)';
  if (val <= 0.5) return 'Cân bằng (khuyên dùng)';
  if (val <= 0.62) return 'Chính xác cao';
  return 'Rất chặt (chỉ ảnh cực rõ)';
}

export function FilterBar({
  albums,
  selectedAlbum,
  onSelectAlbum,
  threshold,
  onChangeThreshold,
  hasPendingFilterChange,
  onApplyFilters,
  isSearching,
}: FilterBarProps) {
  return (
    <section
      aria-label="Bộ lọc giải chạy và độ chính xác"
      className="rounded-2xl border border-[#E6E4DD] bg-white p-4 shadow-[0_1px_2px_rgba(19,22,27,0.04)] sm:p-5"
    >
      <div className="grid gap-4 sm:grid-cols-2 sm:items-center sm:gap-6">
        {/* Chọn giải chạy / Album */}
        <div className="space-y-2">
          <label
            htmlFor="album-select"
            className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#5A6270]"
          >
            <Trophy className="h-3.5 w-3.5 text-[#E94E24]" />
            <span>Giải chạy / Album</span>
          </label>

          {albums.length > 0 && albums.length <= 4 ? (
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => onSelectAlbum('all')}
                className={`shrink-0 cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  selectedAlbum === 'all'
                    ? 'bg-[#13161B] text-white'
                    : 'border border-[#E6E4DD] bg-[#FAF9F6] text-[#13161B] hover:bg-[#F1EFE9]'
                }`}
              >
                Tất cả giải
              </button>
              {albums.map((alb) => (
                <button
                  key={alb.name}
                  type="button"
                  onClick={() => onSelectAlbum(alb.name)}
                  className={`shrink-0 cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    selectedAlbum === alb.name
                      ? 'bg-[#13161B] text-white'
                      : 'border border-[#E6E4DD] bg-[#FAF9F6] text-[#13161B] hover:bg-[#F1EFE9]'
                  }`}
                >
                  {alb.name}
                </button>
              ))}
            </div>
          ) : (
            <select
              id="album-select"
              value={selectedAlbum}
              onChange={(e) => onSelectAlbum(e.target.value)}
              className="w-full cursor-pointer rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3.5 py-2.5 text-sm font-medium text-[#13161B] focus:border-[#E94E24] focus:bg-white focus:outline-none"
            >
              <option value="all">Tất cả giải chạy / Album</option>
              {albums.map((alb) => (
                <option key={alb.name} value={alb.name}>
                  {alb.name}
                  {typeof alb.count === 'number' ? ` (${alb.count.toLocaleString('vi-VN')} mặt)` : ''}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Thanh trượt chỉnh độ chính xác */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="threshold-slider"
              className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#5A6270]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#E94E24]" />
              <span>Độ chính xác</span>
            </label>
            <span className="rounded-md bg-[#FFF1EC] px-2 py-0.5 text-xs font-bold tabular-nums text-[#CC3D16]">
              {threshold.toFixed(2)}
            </span>
          </div>

          <input
            id="threshold-slider"
            type="range"
            min={0.3}
            max={0.75}
            step={0.05}
            value={threshold}
            onChange={(e) => onChangeThreshold(Number(e.target.value))}
            className="threshold-slider w-full"
          />

          <div className="flex items-center justify-between text-[11px] text-[#5A6270]">
            <span>0.30</span>
            <span className="font-medium text-[#13161B]">{getThresholdLabel(threshold)}</span>
            <span>0.75</span>
          </div>
        </div>
      </div>

      {hasPendingFilterChange && (
        <div className="mt-3 flex justify-end border-t border-[#E6E4DD] pt-3">
          <button
            id="btn-apply-filters"
            type="button"
            disabled={isSearching}
            onClick={onApplyFilters}
            className="cursor-pointer rounded-lg bg-[#13161B] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#2A2F38] disabled:opacity-60"
          >
            Áp dụng bộ lọc & tìm lại
          </button>
        </div>
      )}
    </section>
  );
}
