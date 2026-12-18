import { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Coffee,
  FolderPlus,
  Globe,
  HelpCircle,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Stamp,
  Trash2,
  Users,
} from 'lucide-react';

interface AdminGuideTabProps {
  inModal?: boolean;
  onGoCreateAlbum?: () => void;
}

const FAQ_ITEMS = [
  {
    q: 'Tại sao dán link Google Drive mà hệ thống báo lỗi hoặc không thấy ảnh?',
    a: 'Thường do thư mục Google Drive vẫn đang để chế độ "Hạn chế (Restricted)". Hãy chuột phải vào thư mục trên Drive → Chia sẻ (Share) → Quyền truy cập chung chọn "Bất kỳ ai có đường liên kết (Anyone with the link)" với quyền "Người xem (Viewer)", rồi bấm Quét lại.',
  },
  {
    q: 'Tôi up thêm ảnh mới vào cùng thư mục Drive cũ thì làm sao?',
    a: 'Không cần tạo giải mới! Chỉ cần mở rộng giải chạy đó và bấm nút "Quét lại" ở nguồn Drive tương ứng. Hệ thống sẽ tự động bỏ qua ảnh đã quét và chỉ quét bổ sung các ảnh mới thêm vào.',
  },
  {
    q: 'Tôi có thêm 1 thư mục Google Drive mới cho cùng giải đang chạy?',
    a: 'Tại khung nạp ảnh, chuyển sang chế độ "Thêm vào giải đã có", chọn đúng tên giải chạy rồi dán link Drive mới. VĐV tìm 1 lần sẽ ra toàn bộ ảnh của mọi nhiếp ảnh gia trong giải đó.',
  },
  {
    q: 'Lỡ dán nhầm link Google Drive thì có tự xóa được không?',
    a: 'Có. Bạn mở rộng giải chạy → bấm nút "Xóa nguồn" ngay tại nguồn Drive do chính bạn tạo. Hệ thống sẽ tự gỡ dữ liệu khuôn mặt của nguồn đó khỏi giải (ảnh trên Google Drive không bị ảnh hưởng). Nếu cần xóa toàn bộ giải, hãy liên hệ Super Admin.',
  },
  {
    q: 'Nhiếp ảnh gia khác có nhìn thấy hoặc sửa được giải của tôi không?',
    a: 'Không. Mỗi tài khoản Nhiếp ảnh gia chỉ nhìn thấy giải do chính mình tạo hoặc giải được chủ giải mời làm Cộng tác viên. Cộng tác viên chỉ nạp và quét lại link của chính mình, không đổi được cài đặt hay xóa giải của bạn.',
  },
  {
    q: 'Đóng Watermark / Logo CLB có làm hỏng ảnh gốc trên Google Drive không?',
    a: 'Hoàn toàn không. Ảnh gốc trên Google Drive được giữ sạch 100%. Logo chỉ được tự động ghép khi VĐV xem trước hoặc bấm tải ảnh về máy.',
  },
];

export function AdminGuideTab({ inModal = false, onGoCreateAlbum }: AdminGuideTabProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="space-y-4">
      {!inModal && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E8E6DF] bg-white p-4 shadow-[0_1px_3px_rgba(17,20,24,0.04)] sm:p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF1EC] text-[#E94E24]">
              <BookOpen className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-base font-extrabold text-[#111418] sm:text-lg">
                Hướng dẫn tạo giải &amp; nạp ảnh cho Nhiếp ảnh gia
              </h1>
              <p className="mt-0.5 text-xs text-[#5A6270]">
                Quy trình chuẩn 4 bước để tạo giải chạy, đóng logo CLB, bật Mời cà phê VietQR và gửi
                mã QR cho VĐV trên <strong>photo.1a.com.vn</strong>.
              </p>
            </div>
          </div>

          {onGoCreateAlbum && (
            <button
              type="button"
              onClick={onGoCreateAlbum}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#E94E24] px-4 py-2 text-xs font-extrabold text-white transition hover:bg-[#CC3D16]"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              <span>Tạo giải ngay</span>
            </button>
          )}
        </div>
      )}

      {/* Checklist quan trọng trước khi nạp */}
      <div className="rounded-2xl border border-amber-200 bg-amber-50/85 p-4">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div className="space-y-1.5 text-xs text-amber-950">
            <p className="font-extrabold">
              Chuẩn bị quan trọng trước khi nạp link Google Drive:
            </p>
            <ul className="space-y-1 leading-relaxed">
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0D9459]" />
                <span>
                  Tải ảnh đã chỉnh sửa lên một thư mục trên <strong>Google Drive</strong>.
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0D9459]" />
                <span>
                  Chuột phải vào thư mục → <strong>Chia sẻ (Share)</strong> → mục{' '}
                  <strong>Quyền truy cập chung</strong> chọn{' '}
                  <strong>Bất kỳ ai có đường liên kết (Anyone with the link)</strong> với quyền{' '}
                  <strong>Người xem (Viewer)</strong>.
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0D9459]" />
                <span>
                  Ảnh gốc trên Google Drive được giữ sạch 100% — hệ thống không chỉnh sửa hay xóa
                  file gốc của bạn.
                </span>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* 4 bước thực hiện */}
      <div className="grid gap-3.5 lg:grid-cols-2">
        {/* Bước 1 */}
        <section className="rounded-2xl border border-[#E8E6DF] bg-white p-4 shadow-[0_1px_2px_rgba(17,20,24,0.03)]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#111418] text-xs font-extrabold text-white">
              1
            </span>
            <h2 className="text-sm font-extrabold text-[#111418]">
              Tạo giải mới &amp; dán link Google Drive
            </h2>
          </div>
          <ol className="mt-3 space-y-2 text-xs leading-relaxed text-[#5A6270]">
            <li>
              <strong className="text-[#111418]">• Tên giải chạy:</strong> Đặt tên rõ ràng (VD:{' '}
              <em>VnExpress Marathon 2026</em>). Để trống sẽ tự lấy tên thư mục Drive đầu tiên.
            </li>
            <li>
              <strong className="text-[#111418]">• Tên nguồn / Nhiếp ảnh gia:</strong> Ghi chú trạm
              chụp hoặc tên bạn (VD: <em>Trạm KM10 — NAG Tiến</em>).
            </li>
            <li>
              <strong className="text-[#111418]">• Ngày diễn ra &amp; Ảnh bìa:</strong> Khuyên nhập
              ngày chạy để giải mới tự nổi lên đầu, tải thêm ảnh bìa để thẻ giải đẹp mắt hơn.
            </li>
            <li>
              <strong className="text-[#111418]">• Dán link Drive:</strong> Dán 1 hoặc nhiều link
              thư mục (mỗi link 1 dòng, tối đa 15 link/lần) rồi bấm{' '}
              <strong className="text-[#E94E24]">Bắt đầu quét ảnh</strong>.
            </li>
          </ol>
        </section>

        {/* Bước 2 */}
        <section className="rounded-2xl border border-[#E8E6DF] bg-white p-4 shadow-[0_1px_2px_rgba(17,20,24,0.03)]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#111418] text-xs font-extrabold text-white">
              2
            </span>
            <h2 className="text-sm font-extrabold text-[#111418]">
              Chọn chế độ hiển thị phù hợp
            </h2>
          </div>
          <div className="mt-3 space-y-2 text-xs leading-relaxed text-[#5A6270]">
            <div className="flex items-start gap-2 rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] p-2.5">
              <Globe className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0D9459]" />
              <div>
                <p className="font-bold text-[#111418]">Công khai (Public)</p>
                <p className="text-[11px]">
                  Hiển thị trực tiếp trên trang chủ photo.1a.com.vn cho mọi VĐV tìm ảnh.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] p-2.5">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E94E24]" />
              <div>
                <p className="font-bold text-[#111418]">Nội bộ (Link riêng + Mã PIN)</p>
                <p className="text-[11px]">
                  Ẩn khỏi trang chủ. Chỉ ai có đường link bí mật (và PIN nếu đặt) mới vào tìm được.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-xl border border-[#E8E6DF] bg-[#FAF9F6] p-2.5">
              <Users className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5A6270]" />
              <div>
                <p className="font-bold text-[#111418]">Riêng tư (Tài khoản nội bộ)</p>
                <p className="text-[11px]">
                  Chỉ tài khoản quản trị/nhiếp ảnh gia đã đăng nhập mới xem được (phù hợp kiểm duyệt
                  trước khi mở công khai).
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Bước 3 */}
        <section className="rounded-2xl border border-[#E8E6DF] bg-white p-4 shadow-[0_1px_2px_rgba(17,20,24,0.03)]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#111418] text-xs font-extrabold text-white">
              3
            </span>
            <h2 className="text-sm font-extrabold text-[#111418]">
              Cài đặt nâng cao (Logo, Mời cà phê, Cộng tác viên)
            </h2>
          </div>
          <p className="mt-2 text-[11px] text-[#5A6270]">
            Bấm nút <strong>Cài đặt (biểu tượng bánh răng)</strong> trên giải của bạn để tùy chỉnh
            bất cứ lúc nào mà không cần quét lại ảnh:
          </p>
          <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-[#5A6270]">
            <li className="flex items-start gap-2">
              <Stamp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E94E24]" />
              <span>
                <strong className="text-[#111418]">Watermark / Logo CLB:</strong> Tải file PNG nền
                trong suốt, chỉnh vị trí/độ rõ/kích thước và xem trước ngay.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Coffee className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E94E24]" />
              <span>
                <strong className="text-[#111418]">Mời cà phê (VietQR):</strong> Chọn ngân hàng +
                nhập số tài khoản và quét thử mã QR xem trước ngay trong bảng cài đặt. Để trống sẽ
                tự động ẩn.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Users className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E94E24]" />
              <span>
                <strong className="text-[#111418]">Mời Cộng tác viên:</strong> Tích chọn nhiếp ảnh
                gia khác nếu nhiều anh em chụp chung 1 giải.
              </span>
            </li>
          </ul>
        </section>

        {/* Bước 4 */}
        <section className="rounded-2xl border border-[#E8E6DF] bg-white p-4 shadow-[0_1px_2px_rgba(17,20,24,0.03)]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#111418] text-xs font-extrabold text-white">
              4
            </span>
            <h2 className="text-sm font-extrabold text-[#111418]">
              Gửi mã QR cho VĐV &amp; cập nhật ảnh về sau
            </h2>
          </div>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[#5A6270]">
            <li className="flex items-start gap-2">
              <QrCode className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E94E24]" />
              <span>
                <strong className="text-[#111418]">Tải Poster Mã QR:</strong> Bấm nút{' '}
                <strong>Mã QR</strong> trên giải để tải ảnh QR sắc nét in tại bàn sự kiện hoặc
                đăng Facebook/Zalo.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <RefreshCw className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0D9459]" />
              <span>
                <strong className="text-[#111418]">Up thêm ảnh vào thư mục cũ:</strong> Chỉ cần bấm{' '}
                <strong>Quét lại</strong>, hệ thống tự nhận diện thêm ảnh mới mà không quét trùng.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Trash2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
              <span>
                <strong className="text-[#111418]">Lỡ nạp nhầm link Drive:</strong> Mở rộng giải →
                bấm <strong>Xóa nguồn</strong> để tự gỡ nguồn Drive do chính bạn tạo.
              </span>
            </li>
          </ul>
        </section>
      </div>

      {/* Hỏi đáp nhanh (FAQ) */}
      <section className="rounded-2xl border border-[#E8E6DF] bg-white p-4 shadow-[0_1px_2px_rgba(17,20,24,0.03)] sm:p-5">
        <div className="mb-3 flex items-center gap-2">
          <HelpCircle className="h-4 w-4 text-[#E94E24]" />
          <h2 className="text-sm font-extrabold text-[#111418]">Câu hỏi thường gặp (FAQ)</h2>
        </div>
        <div className="divide-y divide-[#EFECE4]">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={idx} className="py-2.5 first:pt-0 last:pb-0">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 text-left text-xs font-bold text-[#111418] hover:text-[#E94E24]"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[#5A6270] transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <p className="mt-1.5 text-xs leading-relaxed text-[#5A6270]">{item.a}</p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
