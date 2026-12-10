import { useState } from 'react';
import { Clock, Download, Maximize2 } from 'lucide-react';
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
  onSelectPhoto: (index: number) => void;
}

function PhotoCard({
  item,
  index,
  onOpen,
}: {
  item: SearchResultItem;
  index: number;
  onOpen: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [imgSrc, setImgSrc] = useState(item.thumbnail_url);
  const [triedFallback, setTriedFallback] = useState(false);
  const scorePercent = formatScorePercent(item.score);
  const formattedTime = formatTakenAt(item.taken_at);

  return (
    <article className="mb-3 break-inside-avoid overflow-hidden rounded-2xl border border-[#E8E6DF] bg-white shadow-[0_1px_3px_rgba(17,20,24,0.04)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_26px_rgba(17,20,24,0.09)] sm:mb-4">
      <div className="group relative bg-[#EFECE4]">
        <button
          type="button"
          onClick={onOpen}
          aria-label={`Xem lớn ảnh chạy bộ số ${index + 1}`}
          className="block w-full cursor-pointer text-left focus:outline-none"
        >
          {!loaded && !failed && (
            <div className="skeleton-shimmer aspect-[3/4] w-full" />
          )}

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
              className={`block w-full object-cover transition duration-300 group-hover:scale-[1.03] ${
                loaded ? 'opacity-100' : 'h-0 opacity-0'
              }`}
            />
          )}

          {/* Match score pill */}
          <span
            className={`absolute top-2.5 left-2.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-white shadow-sm backdrop-blur-sm ${
              scorePercent >= 65 ? 'bg-[#0D9459]/92' : 'bg-[#111418]/82'
            }`}
          >
            {scorePercent}% khớp
          </span>

          <span className="pointer-events-none absolute right-2.5 bottom-2.5 hidden h-8 w-8 items-center justify-center rounded-full bg-[#111418]/65 text-white opacity-0 transition group-hover:opacity-100 sm:flex">
            <Maximize2 className="h-3.5 w-3.5" />
          </span>
        </button>
      </div>

      {/* Footer info & direct Drive original download */}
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
      </div>
    </article>
  );
}

export function PhotoGrid({ results, isSearching, onSelectPhoto }: PhotoGridProps) {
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
          onOpen={() => onSelectPhoto(idx)}
        />
      ))}
    </div>
  );
}
