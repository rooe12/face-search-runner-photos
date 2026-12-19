import { useEffect, useState } from 'react';
import { Check, Coffee, Copy, Download, Heart, Loader2, X } from 'lucide-react';
import { AlbumDonateConfig } from '../types';
import { buildVietQrImageUrl, getBankLabel } from '../utils/vietqr';
import { useToast } from './ToastProvider';

const PRESET_AMOUNTS = [
  { label: 'Tùy tâm', value: 0 },
  { label: '20.000đ', value: 20_000 },
  { label: '30.000đ', value: 30_000 },
  { label: '50.000đ', value: 50_000 },
  { label: '100.000đ', value: 100_000 },
];

interface DonateModalProps {
  isOpen: boolean;
  albumLabel: string;
  donate: AlbumDonateConfig | null;
  onClose: () => void;
}

export function DonateModal({ isOpen, albumLabel, donate, onClose }: DonateModalProps) {
  const toast = useToast();
  const [amount, setAmount] = useState<number>(30_000);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savingQr, setSavingQr] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !donate || !donate.bank_code || !donate.account_no) {
    return null;
  }

  const bankLabel = getBankLabel(donate.bank_code);
  const transferNote = `Moi ca phe ${albumLabel || 'RunROOE'}`;
  const qrUrl = buildVietQrImageUrl({
    bankCode: donate.bank_code,
    accountNo: donate.account_no,
    accountName: donate.account_name,
    amount: amount > 0 ? amount : undefined,
    addInfo: transferNote,
  });

  const handleCopyAccount = async () => {
    try {
      await navigator.clipboard.writeText(donate.account_no);
      setCopied(true);
      toast.success(`Đã sao chép số tài khoản ${donate.account_no}`);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Không thể tự sao chép. Hãy bấm giữ số tài khoản để copy.');
    }
  };

  const handleSaveQr = async () => {
    if (!qrUrl) return;
    setSavingQr(true);
    try {
      const res = await fetch(qrUrl);
      if (!res.ok) throw new Error('fetch failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `VietQR-${donate.bank_code}-${donate.account_no}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast.success('Đã tải ảnh mã QR! Bạn có thể mở app ngân hàng và quét từ Thư viện Ảnh.');
    } catch {
      window.open(qrUrl, '_blank', 'noopener,noreferrer');
    } finally {
      setSavingQr(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mời cà phê ekip nhiếp ảnh gia"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#0D1014]/70 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="my-auto w-full max-w-md overflow-hidden rounded-3xl border border-[#DFDCD3] bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#EFECE4] bg-gradient-to-r from-[#FFF6F2] to-[#FFFBF5] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#C93B14] text-white shadow-sm">
              <Coffee className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-[#111418]">Mời cà phê ekip</h2>
              <p className="truncate text-xs font-medium text-[#4B5360]">{albumLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ mời cà phê"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#DFDCD3] bg-white text-[#4B5360] hover:bg-[#F8F7F4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <p className="text-center text-xs leading-relaxed text-[#4B5360]">
            {donate.message ||
              'Ảnh được chia sẻ hoàn toàn miễn phí. Nếu thích những khoảnh khắc này, bạn có thể mời ekip nhiếp ảnh gia một ly cà phê tiếp sức nhé!'}
          </p>

          {/* Chọn mức tiền động */}
          <div className="flex flex-wrap justify-center gap-1.5">
            {PRESET_AMOUNTS.map((opt) => {
              const active = amount === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    if (amount !== opt.value) {
                      setImgLoaded(false);
                      setAmount(opt.value);
                    }
                  }}
                  className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? 'bg-[#C93B14] text-white shadow-xs'
                      : 'border border-[#DFDCD3] bg-[#FAF9F6] text-[#111418] hover:border-[#C93B14]/40 hover:bg-[#FFF1EC]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Mã VietQR */}
          <div className="relative mx-auto flex min-h-[260px] w-full max-w-[270px] items-center justify-center overflow-hidden rounded-2xl border border-[#DFDCD3] bg-[#FAF9F6] p-2">
            {!imgLoaded && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs font-semibold text-[#4B5360]">
                <Loader2 className="h-5 w-5 animate-spin text-[#C93B14]" />
                <span>Đang tạo mã VietQR...</span>
              </div>
            )}
            <img
              key={qrUrl}
              src={qrUrl}
              alt={`Mã VietQR ${bankLabel} ${donate.account_no}`}
              onLoad={() => setImgLoaded(true)}
              onError={() => setImgLoaded(true)}
              className={`w-full rounded-xl object-contain transition-opacity duration-200 ${
                imgLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </div>

          {/* Thông tin tài khoản */}
          <div className="space-y-1.5 rounded-2xl border border-[#DFDCD3] bg-[#FAF9F6] px-3.5 py-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#4B5360]">Ngân hàng</span>
              <span className="font-bold text-[#111418]">{bankLabel}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#4B5360]">Số tài khoản</span>
              <div className="flex items-center gap-1.5">
                <span className="font-mono font-extrabold text-[#111418]">{donate.account_no}</span>
                <button
                  type="button"
                  onClick={handleCopyAccount}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#DFDCD3] bg-white px-2 py-0.5 text-[11px] font-bold text-[#111418] hover:border-[#C93B14] hover:text-[#C93B14]"
                >
                  {copied ? <Check className="h-3 w-3 text-[#097947]" /> : <Copy className="h-3 w-3" />}
                  <span>{copied ? 'Đã copy' : 'Copy'}</span>
                </button>
              </div>
            </div>
            {donate.account_name && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#4B5360]">Chủ tài khoản</span>
                <span className="font-bold uppercase text-[#111418]">{donate.account_name}</span>
              </div>
            )}
          </div>

          {/* Hành động */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={savingQr}
              onClick={handleSaveQr}
              className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#111418] px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-[#262B33] disabled:opacity-60"
            >
              {savingQr ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              <span>Lưu ảnh mã QR</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-[#DFDCD3] bg-white px-4 py-2.5 text-xs font-bold text-[#4B5360] hover:bg-[#F8F7F4]"
            >
              Đóng
            </button>
          </div>

          <p className="flex items-center justify-center gap-1 text-[11px] text-[#4B5360]">
            <Heart className="h-3 w-3 fill-[#E94E24] text-[#C93B14]" />
            <span>Cảm ơn bạn đã đồng hành cùng cộng đồng chạy bộ!</span>
          </p>
        </div>
      </div>
    </div>
  );
}
