import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Download, QrCode, X } from 'lucide-react';
import { AdminAlbum } from './types';

interface QrPosterModalProps {
  album: AdminAlbum | null;
  shareUrl: string;
  onClose: () => void;
  onCopyLink: () => void;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

export function QrPosterModal({ album, shareUrl, onClose, onCopyLink }: QrPosterModalProps) {
  const [posterDataUrl, setPosterDataUrl] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    if (!album || !shareUrl) return;
    let active = true;
    setLoading(true);

    const buildPoster = async () => {
      try {
        const qrDataUrl = await QRCode.toDataURL(shareUrl, {
          width: 640,
          margin: 2,
          errorCorrectionLevel: 'M',
          color: {
            dark: '#111418',
            light: '#FFFFFF',
          },
        });

        const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = qrDataUrl;
        });

        const canvas = document.createElement('canvas');
        const W = 1000;
        const H = 1280;
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Nền Warm White thương hiệu RunROOE
        ctx.fillStyle = '#F8F7F4';
        ctx.fillRect(0, 0, W, H);

        // Thanh Coral trên cùng
        ctx.fillStyle = '#E94E24';
        ctx.fillRect(0, 0, W, 24);

        // Header thương hiệu
        ctx.fillStyle = '#111418';
        ctx.font = '800 54px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('RunROOE', W / 2, 118);

        ctx.fillStyle = '#E94E24';
        ctx.font = '700 28px system-ui, -apple-system, sans-serif';
        ctx.fillText('QUÉT MÃ QR ĐỂ TÌM ẢNH CHẠY BỘ CỦA BẠN', W / 2, 168);

        // Khung trắng bo tròn chứa QR
        const cardX = 130;
        const cardY = 215;
        const cardW = 740;
        const cardH = 740;
        const r = 40;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.moveTo(cardX + r, cardY);
        ctx.lineTo(cardX + cardW - r, cardY);
        ctx.quadraticCurveTo(cardX + cardW, cardY, cardX + cardW, cardY + r);
        ctx.lineTo(cardX + cardW, cardY + cardH - r);
        ctx.quadraticCurveTo(cardX + cardW, cardY + cardH, cardX + cardW - r, cardY + cardH);
        ctx.lineTo(cardX + r, cardY + cardH);
        ctx.quadraticCurveTo(cardX, cardY + cardH, cardX, cardY + cardH - r);
        ctx.lineTo(cardX, cardY + r);
        ctx.quadraticCurveTo(cardX, cardY, cardX + r, cardY);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#E8E6DF';
        ctx.lineWidth = 4;
        ctx.stroke();

        ctx.drawImage(qrImg, cardX + 50, cardY + 50, 640, 640);

        // Tên giải chạy
        const title = album.display_name || album.album_name;
        ctx.fillStyle = '#111418';
        ctx.font = '800 40px system-ui, -apple-system, sans-serif';
        const lines = wrapText(ctx, title, 860, 2);
        lines.forEach((line, idx) => {
          ctx.fillText(line, W / 2, 1030 + idx * 52);
        });

        let nextY = 1030 + lines.length * 52 + 12;

        // Ngày giải hoặc trạng thái nội bộ + Mã PIN
        const metaParts: string[] = [];
        if (album.event_date) metaParts.push(`Ngày: ${album.event_date}`);
        if (album.visibility === 'unlisted') {
          metaParts.push(
            album.access_passcode
              ? `Giải nội bộ • Mã PIN: ${album.access_passcode}`
              : 'Giải nội bộ (Link riêng)'
          );
        }
        if (metaParts.length > 0) {
          ctx.fillStyle = '#CC3D16';
          ctx.font = '700 28px system-ui, -apple-system, sans-serif';
          ctx.fillText(metaParts.join('  •  '), W / 2, nextY);
          nextY += 48;
        }

        // Chân trang domain
        ctx.fillStyle = '#5A6270';
        ctx.font = '600 26px system-ui, -apple-system, sans-serif';
        ctx.fillText('photo.1a.com.vn  •  Tìm ảnh AI & tải gốc miễn phí', W / 2, Math.min(nextY + 14, 1235));

        if (active) {
          setPosterDataUrl(canvas.toDataURL('image/png'));
        }
      } catch {
        if (active) setPosterDataUrl('');
      } finally {
        if (active) setLoading(false);
      }
    };

    buildPoster();
    return () => {
      active = false;
    };
  }, [album, shareUrl]);

  if (!album) return null;

  const displayTitle = album.display_name || album.album_name;
  const safeFilename = displayTitle
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

  const handleDownloadPng = () => {
    if (!posterDataUrl) return;
    const a = document.createElement('a');
    a.href = posterDataUrl;
    a.download = `RunROOE-QR-${safeFilename || album.id}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1014]/65 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E8E6DF] bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-[#111418]">
              <QrCode className="h-4 w-4 text-[#E94E24]" />
              <span>Mã QR chia sẻ giải chạy</span>
            </h2>
            <p className="mt-0.5 truncate text-xs text-[#5A6270]">{displayTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#E8E6DF] text-[#5A6270] hover:bg-[#F8F7F4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex justify-center rounded-2xl border border-[#E8E6DF] bg-[#F8F7F4] p-3">
          {loading || !posterDataUrl ? (
            <div className="flex h-72 w-56 items-center justify-center text-xs text-[#5A6270]">
              Đang tạo ảnh QR nét cao...
            </div>
          ) : (
            <img
              src={posterDataUrl}
              alt={`Mã QR ${displayTitle}`}
              className="max-h-[360px] w-auto rounded-xl shadow-sm"
            />
          )}
        </div>

        <div className="mt-3 rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] px-3 py-2 text-[11px] text-[#5A6270]">
          <p className="truncate font-mono text-[#111418]">{shareUrl}</p>
          {album.visibility === 'private' && (
            <p className="mt-1 font-semibold text-amber-800">
              Lưu ý: Giải đang ở chế độ Riêng tư — chỉ tài khoản nội bộ đăng nhập mới mở được link này.
            </p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!posterDataUrl}
            onClick={handleDownloadPng}
            className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#E94E24] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#CC3D16] disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Tải ảnh QR (PNG in nét cao)
          </button>
          <button
            type="button"
            onClick={onCopyLink}
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#E8E6DF] bg-white px-3.5 py-2.5 text-xs font-bold text-[#111418] hover:bg-[#FAF9F6]"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy link
          </button>
        </div>
      </div>
    </div>
  );
}
