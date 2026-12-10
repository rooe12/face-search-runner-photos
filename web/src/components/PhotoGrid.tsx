import { useState } from 'react';
import { Check, Clock, Download, Maximize2 } from 'lucide-react';
import { SearchResultItem } from '../types';
import {
  buildDriveDownloadUrl,
  buildDriveThumbnailFallbackUrl,
  formatScorePercent,
  formatTakenAt,
} from '../utils/image';

interface PhotoGridProps {
  results: SearchResultItem[];
  isSearching: boolean;
  selectMode?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (driveFileId: string) => void;
  onSelectPhoto: (index: number) => void;
}

function PhotoCard({
  item,
  index,
  selectMode,
  isSelected,
  onToggleSelect,
  onOpen,
}: {
  item: SearchResultItem;
  index: number;
  selectMode: boolean;
  isSelected: boolean;
  onToggleSelect?: () => void;
  onOpen: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [imgSrc, setImgSrc] = useState(item.thumbnail_url);
  const [triedFallback, setTriedFallback] = useState(false);
  const scorePercent = formatScorePercent(item.score);
  const formattedTime = formatTakenAt(item.taken_at);

  const handleCardClick = () => {
    if (selectMode && onToggleSelect) {
      onToggleSelect();
    } else {
      onOpen();
    }
  };

  return (
    <article
      className={`mb-3 break-inside-avoid overflow-hidden rounded-2xl border bg-white transition duration-200 sm:mb-4 ${
        isSelected
          ? 'border-[#E94E24] ring-2 ring-[#E94E24]/80 shadow-[0_8px_22px_rgba(233,78,36,0.18)]'
          : 'border-[#E8E6DF] shadow-[0_1px_3px_rgba(17,20,24,0.04)] hover:-translate-y-0.5 hover:shadow-[0_10px_26px_rgba(17,20,24,0.09)]'
      }`}
    >
      <div className="group relative bg-[#EFECE4]">
        <button
          type="button"
          onClick={handleCardClick}
          aria-label={
            selectMode
              ? `${isSelected ? 'Bỏ chọn' : 'Chọn'} ảnh số ${index + 1}`
              : `Xem lớn ảnh chạy bộ số ${index + 1}`
          }
          className="block w-full cursor-pointer text-left focus:outline-none"
        >
          {!loaded && !failed && <div className="skeleton-shimmer aspect-[3/4] w-full" />}

          {failed ? (
            <div className="flex aspect-[4/3] w-full items-center justify-center bg-[#EFECE4] p-4 text-center text-xs text-[#5A6270]">
              Không tải được ảnh xem trước. Bấm để tải ảnh gốc.
            </div>
          ) : (
            <img
              src={imgSrc}
              alt={`Ảnh chạy bộ RunROOE khớp ${scorePercent}%`}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onLoad={() => setLoaded(true)}
              onError={() => {
                if (!triedFallback) {
                  setTriedFallback(true);
                  setImgSrc(buildDriveThumbnailFallbackUrl(item.drive_file_id));
                } else {
                  setFailed(true);
                  setLoaded(true);
                }
              }}
              className={`block w-full object-cover transition duration-300 ${
                selectMode && isSelected ? 'brightness-95' : 'group-hover:scale-[1.03]'
              } ${loaded ? 'opacity-100' : 'h-0 opacity-0'}`}
            />
          )}

          {/* Match score / BIB pill */}
          {item.match_type === 'both' ? (
            <span className="absolute top-2.5 left-2.5 rounded-full bg-[#E94E24]/95 px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-white shadow-sm backdrop-blur-sm">
              {scorePercent}% + BIB {item.matched_bib}
            </span>
          ) : item.match_type === 'bib' ? (
            <span className="absolute top-2.5 left-2.5 rounded-full bg-amber-600/95 px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-white shadow-sm backdrop-blur-sm">
              BIB #{item.matched_bib}
            </span>
          ) : (
            <span
              className={`absolute top-2.5 left-2.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-white shadow-sm backdrop-blur-sm ${
                scorePercent >= 65 ? 'bg-[#0D9459]/92' : 'bg-[#111418]/82'
              }`}
            >
              {scorePercent}% khớp
            </span>
          )}

          {/* Checkbox tròn khi ở chế độ chọn nhiều ảnh */}
          {selectMode ? (
            <span
              className={`absolute top-2.5 right-2.5 flex h-7 w-7 items-center justify-center rounded-full border-2 shadow-sm transition ${
                isSelected
                  ? 'border-white bg-[#E94E24] text-white scale-105'
                  : 'border-white/90 bg-black/40 text-transparent backdrop-blur-sm'
              }`}
            >
              <Check className="h-4 w-4" strokeWidth={3} />
            </span>
          ) : (
            <span className="pointer-events-none absolute right-2.5 bottom-2.5 hidden h-8 w-8 items-center justify-center rounded-full bg-[#111418]/65 text-white opacity-0 transition group-hover:opacity-100 sm:flex">
              <Maximize2 className="h-3.5 w-3.5" />
            </span>
          )}
        </button>
      </div>

      {/* Footer info & action */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <div className="min-w-0">
          {formattedTime ? (
            <p className="flex items-center gap-1 truncate text-[11px] font-semibold tabular-nums text-[#5A6270]">
              <Clock className="h-3 w-3 shrink-0" />
              <span>{formattedTime}</span>
            </p>
          ) : (
            <p className="truncate text-[11px] font-semibold text-[#5A6270]">
              {item.album_name || 'Ảnh giải chạy'}
            </p>
          )}
        </div>

        {selectMode ? (
          <button
            type="button"
            onClick={onOpen}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#E8E6DF] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-bold text-[#111418] hover:bg-[#F1EFE9]"
          >
            <Maximize2 className="h-3 w-3" />
            <span>Xem</span>
          </button>
        ) : (
          <a
            href={buildDriveDownloadUrl(item.drive_file_id)}
            target="_blank"
            rel="noopener noreferrer"
            title="Tải ảnh gốc từ Google Drive"
            aria-label="Tải ảnh gốc"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#FFF1EC] px-2.5 py-1 text-[11px] font-bold text-[#CC3D16] transition hover:bg-[#E94E24] hover:text-white"
          >
            <Download className="h-3 w-3" />
            <span>Gốc</span>
          </a>
        )}
      </div>
    </article>
  );
}

export function PhotoGrid({
  results,
  isSearching,
  selectMode = false,
  selectedIds,
  onToggleSelect,
  onSelectPhoto,
}: PhotoGridProps) {
  if (isSearching) {
    const heights = [
      'aspect-[3/4]',
      'aspect-[4/3]',
      'aspect-[4/5]',
      'aspect-[1/1]',
      'aspect-[3/4]',
      'aspect-[4/3]',
      'aspect-[4/5]',
      'aspect-[3/4]',
    ];
    return (
      <div className="columns-2 gap-3 sm:columns-3 sm:gap-4 xl:columns-4">
        {heights.map((aspect, idx) => (
          <div
            key={idx}
            className="mb-3 break-inside-avoid overflow-hidden rounded-2xl border border-[#E8E6DF] bg-white sm:mb-4"
          >
            <div className={`skeleton-shimmer w-full ${aspect}`} />
            <div className="flex items-center justify-between p-3">
              <div className="skeleton-shimmer h-3 w-16 rounded" />
              <div className="skeleton-shimmer h-5 w-11 rounded-md" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div id="results-grid" className="columns-2 gap-3 sm:columns-3 sm:gap-4 xl:columns-4">
      {results.map((item, idx) => (
        <PhotoCard
          key={item.drive_file_id}
          item={item}
          index={idx}
          selectMode={selectMode}
          isSelected={Boolean(selectedIds?.has(item.drive_file_id))}
          onToggleSelect={
            onToggleSelect ? () => onToggleSelect(item.drive_file_id) : undefined
          }
          onOpen={() => onSelectPhoto(idx)}
        />
      ))}
    </div>
  );
}
