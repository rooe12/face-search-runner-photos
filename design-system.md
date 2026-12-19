# RunROOE Design System (`design-system.md`)

> **Phiên bản:** 1.0 • **Cập nhật:** 12/2026  
> **Dự án:** RunROOE (`photo.1a.com.vn`) — Nền tảng tìm ảnh chạy bộ bằng AI & quản lý album cho Nhiếp ảnh gia  
> **Ngành:** Sports / Running kết hợp Photography Gallery  
> **Stack mục tiêu:** React 19 + Vite + Tailwind CSS v4 + Lucide React (SVG)  
> **Nguồn chuẩn hóa:** Tổng hợp từ `ui-ux-pro-max` (Runner Gallery `variance=5, density=5` & Admin Ops `variance=4, density=8`, UX & Tailwind accessibility guidelines) và tối ưu riêng cho bối cảnh **xem ảnh ngoài trời nắng ngay sau vạch đích**.

---

## 1. Triết lý Thiết kế & Định vị Thương hiệu

1. **Photo-First Neutral Canvas (Ảnh là nhân vật chính):** Giao diện sử dụng nền giấy ấm trung tính (`#F8F7F4`) và thẻ trắng sạch (`#FFFFFF`) để màu áo chạy, bầu trời, ánh nắng và làn da của VĐV trong ảnh nổi bật tối đa mà không bị ám màu nền.
2. **Outdoor Sunlight Legibility (Đọc rõ dưới nắng gắt):** VĐV thường mở web ngay khi vừa về đích (mồ hôi tay, ánh nắng trực tiếp, màn hình chói). Mọi văn bản nội dung bắt buộc đạt độ tương phản **tối thiểu WCAG AA 4.5:1** (ưu tiên **AAA >= 7:1** cho chữ chính), không dùng chữ xám nhạt, không dùng glassmorphism mờ đục làm giảm độ rõ chữ.
3. **Athletic Precision (Năng lượng thể thao, không màu mè AI):** Sử dụng sắc **Track Orange** (cam đường chạy điền kinh) làm điểm nhấn hành động duy nhất, kết hợp **Finish Green** (xanh vạch đích) cho trạng thái hoàn thành. **Tuyệt đối tránh** gradient tím/xanh dương/neon kiểu template AI đại trà.
4. **Mobile-First 375px & Một ngón cái (Thumb-Zone First):** 85%+ VĐV truy cập bằng điện thoại. Các thao tác chính (Chụp Selfie, Chọn Giải, Tải ảnh gốc) nằm trong vùng với ngón cái, vùng chạm tối thiểu **44×44px** (khuyến nghị **48×48px** cho nút chính).

---

## 2. Hệ thống Màu sắc & Kiểm chứng Tương phản (WCAG 2.1)

Toàn bộ tỷ lệ tương phản dưới đây đã được tính toán chuẩn theo công thức độ sáng tương đối WCAG 2.1.

### 2.1. Semantic Color Tokens (Tailwind CSS v4 `@theme`)

```css
@theme {
  /* === Canvas & Surfaces (Warm Neutral — Làm nổi ảnh chạy bộ) === */
  --color-canvas: #F8F7F4;          /* Nền trang chính (Warm Chalk) */
  --color-surface: #FFFFFF;         /* Thẻ nội dung, form, bảng */
  --color-surface-subtle: #F2F0EA;  /* Ô input nghỉ, vùng phụ, hover nhẹ */
  --color-border: #DFDCD3;          /* Viền rõ ngoài trời nắng (đậm hơn #E8E6DF cũ) */
  --color-border-strong: #C8C4B8;   /* Viền ô nhập liệu khi nghỉ / phân tách bảng */

  /* === Ink / Typography (Tương phản cao ngoài trời) === */
  --color-ink: #111418;             /* Chữ chính, tiêu đề (17.24:1 trên Canvas) */
  --color-ink-secondary: #4B5360;   /* Chữ phụ, mô tả, label phụ (7.25:1 trên Canvas) */
  --color-ink-inverse: #FFFFFF;     /* Chữ trên nút đậm / nền Lightbox tối */

  /* === Brand & Action — Track Orange (Đường chạy điền kinh) === */
  --color-brand-cta: #C93B14;       /* Nút CTA chính + chữ trắng (5.10:1 — Đạt AA) */
  --color-brand-cta-hover: #B8330F; /* Trạng thái Hover/Pressed + text cam trên nền sáng (5.97:1) */
  --color-brand-accent: #E94E24;    /* CHỈ dùng cho Logo, Icon lớn, viền active, thanh trượt (>= 3:1) */
  --color-brand-soft: #FFF1EC;      /* Nền badge/tag cam nhạt */

  /* === Semantic Status (Thể thao & Vận hành) === */
  --color-success: #097947;         /* Finish Green — Xong, Đã duyệt, Hoạt động (5.47:1) */
  --color-success-soft: #E8F7F0;
  --color-warning: #B45309;         /* Đang quét, Chờ duyệt, Sắp hết hạn (4.84:1 trên soft) */
  --color-warning-soft: #FFFBEB;
  --color-danger: #B91C1C;          /* Lỗi, Xóa, Đã khóa (5.91:1 trên soft) */
  --color-danger-soft: #FEF2F2;
  --color-info: #1D4ED8;            /* Hạng PRO, Thông tin hệ thống */
  --color-info-soft: #EFF6FF;

  /* === Photo Lightbox (Nền tối sâu để xem ảnh gốc) === */
  --color-lightbox: #0D1014;
  --color-lightbox-bar: #161B22;
}
```

### 2.2. Bảng kiểm chứng độ tương phản (Outdoor Sunlight Audit)

| Cặp màu (Chữ / Nền) | Mã Hex | Tỷ lệ tương phản | Chuẩn WCAG | Quy tắc sử dụng |
|---|---|---|---|---|
| **Ink / Warm Canvas** | `#111418` / `#F8F7F4` | **17.24 : 1** | AAA | Tiêu đề, nội dung chính toàn trang |
| **Ink / White Card** | `#111418` / `#FFFFFF` | **18.47 : 1** | AAA | Nội dung trong card, bảng, form input |
| **Muted AA / Warm Canvas** | `#4B5360` / `#F8F7F4` | **7.25 : 1** | AAA | Chú thích, ngày giải, số ảnh, helper text |
| **Muted AA / White Card** | `#4B5360` / `#FFFFFF` | **7.76 : 1** | AAA | Placeholder đậm, mô tả trường nhập liệu |
| **White / Track CTA** | `#FFFFFF` / `#C93B14` | **5.10 : 1** | AA | Nút bấm chính ("Tìm ảnh ngay", "Tải ảnh gốc") |
| **White / Track Hover** | `#FFFFFF` / `#B8330F` | **5.97 : 1** | AA | Trạng thái hover/active nút chính |
| **Track Text / Soft Tint** | `#B8330F` / `#FFF1EC` | **5.41 : 1** | AA | Badge "Đang chọn", link chữ cam, tag nổi bật |
| **Finish Green / White** | `#097947` / `#FFFFFF` | **5.47 : 1** | AA | Trạng thái hoàn thành, đã duyệt |
| **Finish Green / Soft** | `#097947` / `#E8F7F0` | **4.95 : 1** | AA | Pill trạng thái "Hoạt động" / "Hoàn tất" |
| **Warning / Soft Amber** | `#B45309` / `#FFFBEB` | **4.84 : 1** | AA | Pill "Chờ duyệt" / "Đang quét" |
| **Danger / Soft Red** | `#B91C1C` / `#FEF2F2` | **5.91 : 1** | AA | Thông báo lỗi form, nút xóa |
| **White / Lightbox Dark** | `#FFFFFF` / `#0D1014` | **19.07 : 1** | AAA | Nút điều khiển khi xem ảnh toàn màn hình |

> **Lưu ý quan trọng khi nâng cấp từ bản cũ:** Màu cam `#E94E24` cũ chỉ đạt **3.76:1** với chữ trắng (chưa đạt 4.5:1 cho chữ nhỏ < 18px). Khi triển khai mới: giữ `#E94E24` cho **Logo & Icon lớn (>= 3:1)**, còn **nút có chữ trắng và link chữ cam** chuyển sang `#C93B14` / `#B8330F` để đạt chuẩn **>= 5.1:1** ngoài trời nắng.

---

## 3. Typography & Nhịp đọc Tiếng Việt

### 3.1. Bộ Font chuẩn
- **Primary Sans (Heading + Body):** `Be Vietnam Pro` — Hỗ trợ dấu tiếng Việt hoàn hảo (không lệch dấu khi in đậm `700/800`), nét hình học hiện đại, mang tinh thần thể thao gọn gàng.
- **Monospace (Admin Data / BIB / API Key):** `JetBrains Mono` (fallback `ui-monospace, monospace`) kết hợp `font-variant-numeric: tabular-nums` cho mọi con số đếm ảnh, ngày giải, số BIB, API key và nhật ký thao tác.

```html
<link
  href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;600&display=swap"
  rel="stylesheet"
/>
```

### 3.2. Type Scale (Mobile-First 375px → Desktop)

| Token | Mobile (`375px`) | Desktop (`>= 1024px`) | Weight | Line Height | Ứng dụng |
|---|---|---|---|---|---|
| `text-display` | `24px` (`1.5rem`) | `30px` (`1.875rem`) | `800` | `1.2` | Tiêu đề Hero tìm ảnh / tên giải nổi bật |
| `text-h1` | `20px` (`1.25rem`) | `22px` (`1.375rem`) | `800` | `1.25` | Tiêu đề trang Admin, tiêu đề Modal |
| `text-h2` | `16px` (`1rem`) | `18px` (`1.125rem`) | `700` | `1.35` | Tiêu đề section, tên thẻ Album |
| `text-body` | `15px` (`0.9375rem`) | `14px` (`0.875rem`) | `400/500` | `1.55` | Văn bản hướng dẫn, nội dung chính (`>= 16px` trên `<input>` iOS để chống auto-zoom) |
| `text-label` | `13px` (`0.8125rem`) | `13px` (`0.8125rem`) | `700` | `1.35` | Nhãn form nhập liệu, nút bấm, tab |
| `text-caption` | `12px` (`0.75rem`) | `12px` (`0.75rem`) | `500/600` | `1.4` | Meta ảnh, ngày thi đấu, badge trạng thái |

> **Quy tắc chống Zoom trên iOS Safari:** Mọi `<input>`, `<select>`, `<textarea>` trên mobile (`< 768px`) phải có `font-size: 16px` (`text-base md:text-sm`) để iOS không tự động phóng to khung hình khi chạm vào ô nhập liệu.

---

## 4. Hệ thống Icon (SVG Only — Cấm Emoji thô)

- **Thư viện chính:** `lucide-react` (đã tích hợp sẵn trong dự án). **Thư viện dự phòng:** `@heroicons/react` (chỉ dùng nếu Lucide không có biểu tượng phù hợp, giữ cùng kiểu nét mảnh bo tròn).
- **Cấm tuyệt đối:** Không dùng emoji Unicode (`🏃`, `📸`, `🔥`, `☕`, `⚙️`, `✅`, `⚠️`) làm icon điều hướng, nút bấm, trạng thái hay tiêu đề mục.
- **Kích thước chuẩn hóa:**
  - `icon-xs`: `14px` (`h-3.5 w-3.5`) — Trong badge nhỏ, meta inline.
  - `icon-sm`: `16px` (`h-4 w-4`) — Trong nút bấm, ô input, menu sidebar.
  - `icon-md`: `20px` (`h-5 w-5`) — Bottom navigation mobile, tiêu đề thẻ.
  - `icon-lg`: `24px` (`h-6 w-6`) — Empty state, nút camera chính.
- **Độ dày nét (Stroke Width):** Thống nhất `strokeWidth={2}` trên toàn bộ giao diện (dày rõ ngoài nắng); dùng `strokeWidth={2.25}` cho icon active ở Bottom Bar.
- **Accessibility:**
  - Icon trang trí đi kèm chữ: bắt buộc có `aria-hidden="true"`.
  - Nút chỉ có icon (Đóng modal, Tải xuống, Chia sẻ): bắt buộc có `aria-label="..."` mô tả rõ hành động tiếng Việt và vùng bấm tối thiểu `44×44px`.

---

## 5. Layout, Spacing & Touch Ergonomics

### 5.1. Breakpoints chuẩn
- **Mobile Base:** `375px` (thiết kế mặc định, tối ưu 1 tay).
- **Tablet (`md`):** `768px` (lưới ảnh 3 cột, form 2 cột).
- **Desktop (`lg`):** `1024px` (hiển thị Sidebar cố định, bảng dữ liệu Admin đầy đủ).
- **Wide (`xl`):** `1440px` (lưới ảnh 4–5 cột, giữ `max-w-7xl` để không loãng mắt).

### 5.2. Nhịp khoảng cách (4px / 8px Grid)
- **Runner UI (`density = 5/10` — Thoáng, tập trung ảnh):**
  - Padding ngoài màn hình: `16px` (`px-4`) trên mobile, `24px–32px` trên desktop.
  - Khoảng cách giữa các ảnh trong gallery: `8px` (`gap-2`) trên mobile (tối đa diện tích ảnh), `12px–16px` (`gap-3 lg:gap-4`) trên desktop.
  - Khoảng cách giữa các nút chạm liền kề: **tối thiểu `8px` (`gap-2`)** để tránh bấm nhầm khi tay còn mồ hôi.
- **Admin UI (`density = 8/10` — Gọn, tối ưu năng suất nhập liệu):**
  - Padding thẻ section: `16px` (`p-4`) trên mobile, `20px` (`p-5`) trên desktop.
  - Khoảng cách giữa các trường form: `12px–16px` (`gap-3 sm:gap-4`).
  - Độ cao ô input chuẩn: `44px` trên mobile (`h-11`), `40px` trên desktop (`md:h-10`).

### 5.3. Bo góc & Viền (Crisk Geometry)
- **Thẻ lớn / Modal / Sheet:** `rounded-2xl` (`16px`).
- **Nút bấm chính / Ô nhập liệu:** `rounded-xl` (`12px`).
- **Ảnh trong lưới Gallery:** `rounded-xl` (`12px`) trên desktop, `rounded-lg` (`8px`) trên mobile để tiết kiệm khung hình.
- **Badge / Pill / Chip:** `rounded-full`.
- **Elevation:** Ưu tiên viền `1px solid var(--color-border)` kết hợp đổ bóng cực nhẹ (`0 1px 2px rgba(17,20,24,0.05)`). Chỉ dùng đổ bóng rõ (`0 12px 32px rgba(17,20,24,0.14)`) cho Modal, Bottom Sheet và Floating CTA.

### 5.4. Safe Area & Touch Optimization
- Mọi thanh điều hướng cố định phía dưới (Bottom Nav, Sticky Download Bar) bắt buộc có `pb-[env(safe-area-inset-bottom)]`.
- Thêm `touch-action: manipulation` cho nút bấm để loại bỏ độ trễ 300ms trên mobile.
- Thêm `overscroll-behavior: contain` cho Modal / Drawer / Lightbox để tránh cuộn nền hoặc vô tình pull-to-refresh khi đang lướt ảnh.

---

## 6. Hai Sắc thái Giao diện Chuyên biệt (Dual-Mode UI)

RunROOE phục vụ hai nhóm người dùng với bối cảnh hoàn toàn trái ngược. Cả hai dùng chung **Design Tokens** (màu sắc, font, icon) nhưng tách biệt rõ về **mật độ (Density)**, **bố cục (Layout)** và **trọng tâm thị giác**.

---

### Sắc thái A: Giao diện Tìm ảnh cho Runner (`/`)
> **Mục tiêu:** Từ lúc mở link đến lúc thấy ảnh của mình và tải bản gốc trong **< 10 giây**, thao tác 1 tay ngoài trời nắng.  
> **Tính cách:** Tối giản, thoáng, năng động, tôn vinh bức ảnh.

#### 1. Cấu trúc Mobile (`375px`)
- **Top Bar gọn (`h-14`):** Logo `RunROOE` bên trái + Pill chọn **Giải chạy / Album** (hiển thị tên giải đang chọn + icon `ChevronDown`, bấm mở Bottom Sheet tìm/chọn giải nhanh). Không nhồi nhét menu thừa.
- **Vùng tìm kiếm 1 chạm (Hero Search Card):**
  - 1 nút CTA lớn cao `48px` (`bg-[#C93B14] text-white font-bold`) với icon `Camera` / `ScanFace`: **"Chụp Selfie hoặc chọn ảnh"**.
  - (Nếu giải bật tìm BIB): Tab chuyển nhanh `Khuôn mặt` | `Số BIB` ngay trong cùng thẻ, không tách trang.
  - Thanh trượt **Độ chính xác** đặt gọn trong mục tùy chọn nâng cao (mặc định `0.50 — Cân bằng`), không chiếm diện tích trước khi có ảnh.
- **Lưới kết quả ảnh (Photo Gallery Grid):**
  - Mobile: **2 cột** (`grid-cols-2 gap-2`), tỷ lệ khung `aspect-[3/4]` hoặc masonry giữ tỷ lệ gốc, `object-cover`.
  - **Sạch tuyệt đối trên ảnh:** Không che ảnh bằng badge `% khớp`, không gắn nhãn thừa. Chỉ hiện 1 nút tròn chọn ảnh (`Check`) khi ở chế độ chọn nhiều để tải ZIP.
  - Skeleton shimmer (`#ECEAE3 → #F6F5F0`) khớp đúng tỷ lệ khung ảnh để tránh nhảy layout (CLS = 0).
- **Trình xem ảnh toàn màn hình (Lightbox `#0D1014`):**
  - Nền đen sâu `100%` để màu sắc ảnh sắc nét nhất.
  - Thanh thao tác dưới cùng (Thumb Zone, cao `56px` + safe area): nút chính **"Tải ảnh gốc"** (`bg-[#C93B14]`), nút phụ **"Chia sẻ"** (`Share2`), và nút **"Mời cà phê"** (`Coffee` — chỉ hiện khi giải bật VietQR, không che ảnh).
  - Hỗ trợ cả vuốt trái/phải lẫn nút mũi tên `<` `>` (đáp ứng WCAG cho người không vuốt được).

#### 2. Cấu trúc Desktop (`>= 1024px`)
- **Sidebar trái cố định (`w-[300px]`):** Logo, ô tải ảnh Selfie / Số BIB, danh sách **Giải chạy / Album** có ghim nổi bật, thanh độ chính xác, footer `lienhe@1a.com.vn` + link `Quản trị`.
- **Khu vực Gallery chính (`flex-1`):** Header hiển thị tên giải, tổng số ảnh tìm thấy (`tabular-nums`), nút "Chọn nhiều / Tải ZIP" và nút "Mời cà phê" (nếu có); bên dưới là lưới ảnh `3–5 cột` phản hồi linh hoạt.

---

### Sắc thái B: Giao diện Quản trị cho Nhiếp ảnh gia & Super Admin (`/admin`)
> **Mục tiêu:** Nhập link Google Drive, cài đặt Watermark/VietQR, duyệt giải, quản lý phân hạng NAG nhanh chóng, **không nhầm lẫn dữ liệu**.  
> **Tính cách:** Gọn, có cấu trúc, rõ ràng từng trường nhập liệu, mật độ thông tin cao nhưng dễ quét mắt (`density = 8/10`).

#### 1. Kiến trúc Điều hướng
- **Desktop (`>= 1024px`):** Sidebar trái `256px` nền trắng (`#FFFFFF`), viền phải `#DFDCD3`, phân tách rõ 3 vùng:
  1. **Danh tính & Hạng gói:** Tên hiển thị, `@username`, badge vai trò (`Super Admin` / `FREE` / `PRO` / `EVENT`) và ngày hết hạn gói.
  2. **Menu tác vụ:** `Tổng quan`, `Album & Link Drive` (có số đếm), `Hướng dẫn`, (Super Admin: `Tài khoản`, `Nhật ký`), `Bảo mật & Email`.
  3. **Liên kết nhanh:** `Về trang tìm ảnh` + `Đăng xuất`.
- **Mobile (`< 1024px`):** Sticky header gọn + Bottom Navigation Bar cố định (tối đa 5–6 mục ngắn gọn, `h-16` + safe area).

#### 2. Chuẩn thiết kế Form nhập liệu (Form UX Discipline)
Vì NAG và Admin thao tác nhiều với form (tạo giải, dán nhiều link Drive, cấu hình Watermark, VietQR, tạo tài khoản), mọi form phải tuân thủ:
- **Nhãn cố định phía trên ô nhập (`<label>` rõ ràng, `font-bold text-[13px]`):** Không bao giờ dùng `placeholder` thay thế cho `label`. Đánh dấu trường bắt buộc bằng `*` màu `#B91C1C`.
- **Phân nhóm trực quan (Fieldset Cards):** Mỗi nhóm cài đặt (Thông tin cơ bản / Nguồn Drive / Watermark CLB / Mời cà phê VietQR / Quyền riêng tư) nằm trong khối có viền `#DFDCD3` và tiêu đề kèm icon SVG 16px, tránh 1 form dài vô tận.
- **Trạng thái ô nhập liệu rõ ràng:**
  - Nghỉ: `bg-[#FFFFFF]` với viền `1px solid #C8C4B8` (phân biệt rõ với nền thẻ `#F8F7F4`).
  - Focus bàn phím/nhập: `border-[#C93B14] ring-2 ring-[#C93B14]/20 outline-none`.
  - Lỗi: `border-[#B91C1C] bg-[#FEF2F2]/40` kèm dòng lỗi cụ thể ngay dưới ô (`text-xs text-[#B91C1C]` + icon `AlertCircle`).
  - Vô hiệu hóa (`disabled`): `bg-[#F2F0EA] text-[#4B5360] opacity-70 cursor-not-allowed`.
- **Helper text & Live Feedback:** Hiển thị ngay số link Drive hợp lệ phát hiện được, xem trước ảnh bìa / vị trí logo Watermark, và trạng thái đang lưu (`Loader2 animate-spin`) trên nút Submit (chống bấm đúp).

#### 3. Bảng dữ liệu, KPI & Công tắc Tính năng (Super Admin)
- **KPI Strip:** 4 ô số liệu ngang (`grid-cols-2 lg:grid-cols-4`), nhãn `11px uppercase tracking-wider text-[#4B5360]`, giá trị `24px font-extrabold tabular-nums text-[#111418]`.
- **Feature Flags Panel (Bảng công tắc Super Admin):** Lưới 2 cột (`grid-cols-1 md:grid-cols-2`), mỗi công tắc là 1 thẻ gọn gồm: Tên tính năng, 1 dòng giải thích tác động ngay lập tức, và nút gạt Toggle chuẩn `role="switch"` + `aria-checked` (Bật: `#097947`, Tắt: `#C8C4B8`).
- **Status Badges (Không chỉ dựa vào màu):** Mọi badge trạng thái (`Hoàn tất`, `Đang quét`, `Chờ duyệt`, `Lỗi`, `Đã khóa`) đều kết hợp **Chấm/Icon + Chữ rõ nghĩa** đạt >= 4.5:1.
- **Responsive Table → Card:** Bảng dữ liệu rộng chỉ hiển thị từ `>= 1024px`; dưới `1024px` chuyển sang dạng **Card dọc** có đầy đủ nút hành động lớn (`min-h-[38px]`) tránh kéo ngang khó chịu trên điện thoại.

---

## 7. Chuyển động & Phản hồi Tương tác (Motion & States)

- **Nhịp thể thao nhanh gọn:**
  - Nút bấm / Hover / Focus: `150ms cubic-bezier(0.2, 0, 0, 1)`.
  - Mở Modal / Bottom Sheet / Toast: `200ms cubic-bezier(0.16, 1, 0.3, 1)` (đóng nhanh hơn mở: `140ms`).
- **Ổn định bố cục (No Layout Shift):** Khi nhấn hoặc hover nút/thẻ, chỉ đổi màu nền, viền hoặc đổ bóng — **không** dùng `scale` lớn hoặc thay đổi `border-width` gây rung giật layout.
- **Tôn trọng `prefers-reduced-motion`:** Mọi animation shimmer, slide, spin không thiết yếu phải tắt hoặc rút về chuyển đổi mờ (`opacity`) khi hệ điều hành bật Giảm chuyển động (`motion-reduce:transition-none motion-reduce:animate-none`).
- **Keyboard Focus Visibility:** Sử dụng `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C93B14] focus-visible:ring-offset-2` để người dùng bàn phím thấy rõ tiêu điểm mà không hiện vòng xanh/cam thừa khi bấm chuột.

---

## 8. Anti-Patterns (Những điều CẤM tuyệt đối)

1. **Cấm nền tím/xanh AI đại trà:** Không dùng gradient `purple/indigo/violet/cyan` hay hiệu ứng phát sáng neon trên nền tối cho trang tìm ảnh.
2. **Cấm dùng Emoji làm Icon UI:** Không đặt `🏃`, `📷`, `⚙️`, `☕`, `🚀`, `🔒` vào nút bấm, tab menu hay trạng thái. Bắt buộc dùng SVG (`lucide-react`).
3. **Cấm chữ xám mờ dưới chuẩn 4.5:1:** Không dùng `text-gray-400` (`#9CA3AF`) hay `#8A92A0` cho nội dung cần đọc trên nền trắng/be vì sẽ bị "mất chữ" khi VĐV đứng ngoài nắng.
4. **Cấm che khuất ảnh chạy bộ:** Không phủ chữ % khớp, nhãn kỹ thuật (`4G`, ID file) hoặc overlay tối dày lên trên lưới ảnh thumbnail.
5. **Cấm nút chạm quá nhỏ trên mobile:** Không dùng nút icon `w-6 h-6` (`24px`) không có vùng đệm bấm trên điện thoại; tối thiểu `44×44px` với khoảng cách giữa 2 nút `>= 8px`.
6. **Cấm form mất nhãn hoặc thiếu phản hồi lỗi:** Không chỉ dùng placeholder thay label; không báo lỗi chung chung "Có lỗi xảy ra" mà phải chỉ rõ trường sai và cách sửa.

---

## 9. Pre-Delivery Verification Checklist (Dùng khi áp dụng vào code)

- [ ] **Độ tương phản ngoài trời:** Toàn bộ văn bản thường và nút CTA đạt `>= 4.5:1` (`#C93B14` cho nút cam chữ trắng, `#4B5360` cho chữ phụ, `#111418` cho chữ chính).
- [ ] **Sạch Emoji:** 100% icon là SVG `lucide-react` đồng nhất nét `2px`, có `aria-hidden="true"` khi đi kèm chữ và `aria-label` khi đứng độc lập.
- [ ] **Mobile-first 375px:** Không tràn ngang (`overflow-x`), mọi input `>= 16px` trên mobile, nút chạm `>= 44px`, khoảng cách giữa nút `>= 8px`, tôn trọng `safe-area-inset-bottom`.
- [ ] **Responsive 4 mốc:** Kiểm tra đầy đủ ở `375px`, `768px`, `1024px`, `1440px`.
- [ ] **Hai sắc thái rõ ràng:** Trang `/` giữ độ thoáng và tôn ảnh (Lightbox `#0D1014`); trang `/admin` gọn, rõ cấu trúc form, bảng tự chuyển thành thẻ trên mobile.
- [ ] **A11y & Motion:** Có `focus-visible:ring-2`, hỗ trợ `prefers-reduced-motion`, mật khẩu cho phép dán/trình quản lý mật khẩu, không có tương tác chỉ dùng màu để phân biệt trạng thái.
