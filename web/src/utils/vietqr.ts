export interface VietQrBankOption {
  code: string;
  shortName: string;
  name: string;
}

/**
 * Danh sách ngân hàng phổ biến tại Việt Nam theo mã chuẩn VietQR (img.vietqr.io).
 */
export const VIETQR_BANKS: VietQrBankOption[] = [
  { code: 'MB', shortName: 'MB Bank', name: 'MB Bank (Quân Đội)' },
  { code: 'VCB', shortName: 'Vietcombank', name: 'Vietcombank (VCB)' },
  { code: 'TCB', shortName: 'Techcombank', name: 'Techcombank (TCB)' },
  { code: 'BIDV', shortName: 'BIDV', name: 'BIDV' },
  { code: 'ICB', shortName: 'VietinBank', name: 'VietinBank (ICB)' },
  { code: 'ACB', shortName: 'ACB', name: 'ACB (Á Châu)' },
  { code: 'VPB', shortName: 'VPBank', name: 'VPBank' },
  { code: 'TPB', shortName: 'TPBank', name: 'TPBank (Tiên Phong)' },
  { code: 'STB', shortName: 'Sacombank', name: 'Sacombank' },
  { code: 'VIB', shortName: 'VIB', name: 'VIB (Quốc Tế)' },
  { code: 'HDB', shortName: 'HDBank', name: 'HDBank' },
  { code: 'MSB', shortName: 'MSB', name: 'MSB (Hàng Hải)' },
  { code: 'OCB', shortName: 'OCB', name: 'OCB (Phương Đông)' },
  { code: 'SHB', shortName: 'SHB', name: 'SHB' },
  { code: 'LPB', shortName: 'LPBank', name: 'LPBank (Lộc Phát)' },
  { code: 'VBA', shortName: 'Agribank', name: 'Agribank' },
  { code: 'EIB', shortName: 'Eximbank', name: 'Eximbank' },
  { code: 'NAB', shortName: 'Nam A Bank', name: 'Nam A Bank' },
  { code: 'SEAB', shortName: 'SeABank', name: 'SeABank' },
  { code: 'SCB', shortName: 'SCB', name: 'SCB' },
  { code: 'SHBVN', shortName: 'Shinhan Bank', name: 'Shinhan Bank' },
  { code: 'CAKE', shortName: 'CAKE by VPBank', name: 'CAKE by VPBank' },
  { code: 'TIMO', shortName: 'Timo by BVBank', name: 'Timo by BVBank' },
  { code: 'UBANK', shortName: 'Ubank by VPBank', name: 'Ubank by VPBank' },
  { code: 'VCCB', shortName: 'BVBank', name: 'BVBank (Bản Việt)' },
  { code: 'ABB', shortName: 'ABBank', name: 'ABBank (An Bình)' },
  { code: 'BAB', shortName: 'Bac A Bank', name: 'Bac A Bank' },
  { code: 'KLB', shortName: 'KienlongBank', name: 'KienlongBank' },
  { code: 'PVB', shortName: 'PVcomBank', name: 'PVcomBank' },
  { code: 'WRB', shortName: 'Woori Bank', name: 'Woori Bank' },
];

export function getBankLabel(bankCode: string): string {
  const code = (bankCode || '').trim().toUpperCase();
  const found = VIETQR_BANKS.find((b) => b.code === code);
  return found ? found.shortName : code;
}

export function stripVietnameseAccents(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9\s._-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildVietQrImageUrl(params: {
  bankCode: string;
  accountNo: string;
  accountName?: string;
  amount?: number;
  addInfo?: string;
  template?: 'compact2' | 'compact' | 'qr_only';
}): string {
  const bank = (params.bankCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const acc = (params.accountNo || '').trim().replace(/[^a-zA-Z0-9]/g, '');
  if (!bank || !acc) return '';

  const template = params.template || 'compact2';
  const query = new URLSearchParams();
  if (params.amount && Number.isFinite(params.amount) && params.amount >= 1000) {
    query.set('amount', String(Math.round(params.amount)));
  }
  const cleanInfo = stripVietnameseAccents(params.addInfo || '').slice(0, 50);
  if (cleanInfo) {
    query.set('addInfo', cleanInfo);
  }
  const cleanName = stripVietnameseAccents(params.accountName || '').toUpperCase().slice(0, 60);
  if (cleanName) {
    query.set('accountName', cleanName);
  }

  const qs = query.toString();
  return `https://img.vietqr.io/image/${encodeURIComponent(bank)}-${encodeURIComponent(acc)}-${template}.png${qs ? `?${qs}` : ''}`;
}
