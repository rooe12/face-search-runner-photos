# 🏃‍♂️ RunROOE — Web Tìm Ảnh Chạy Bộ Theo Khuôn Mặt (Chi Phí 0đ)

Hệ thống tìm kiếm ảnh chạy bộ theo khuôn mặt cho VĐV không cần đăng nhập, tối ưu cho điện thoại 4G, lưu ảnh gốc miễn phí trên **Google Drive**, ảnh xem trước siêu nhẹ trên **Cloudflare R2**, tìm kiếm vector miễn phí trên **Pinecone Serverless (Starter 2GB — ~500.000 khuôn mặt)**, và triển khai web + API trên **Cloudflare Pages**.

---

## 1. Kiến trúc hệ thống & tối ưu chi phí 0đ

```mermaid
flowchart LR
    subgraph Indexing["1. Quét ảnh 1 lần (Google Colab GPU T4 — 0đ)"]
        GD["Google Drive\n(Kho ảnh gốc)"] -->|"Đọc ảnh + drive_file_id + EXIF"| Colab["scripts/colab_indexer.py\nInsightFace buffalo_l"]
        Colab -->|"Thumbnail WebP <=600px (80%)"| R2["Cloudflare R2\n(10GB free, 0đ egress)"]
        Colab -->|"Vector 512d + metadata\n(namespace = album_name)"| Pinecone["Pinecone Serverless\n(Starter 2GB Free, không tự ngủ)"]
    end

    subgraph Runtime["2. VĐV tìm ảnh trên điện thoại 4G (0đ)"]
        Runner["VĐV chụp Selfie\n(Mobile Web - Cloudflare Pages)"] -->|"POST /api/search"| API["Cloudflare Pages Functions\nfunctions/api/search.ts"]
        API -->|"POST /embed"| AI["ai-service (FastAPI)\nHF Spaces / Modal.com"]
        AI -->|"Vector 512d"| API
        API -->|"Cosine Top 50 + lọc trùng"| Pinecone
        Runner -->|"Tải thumbnail siêu nhẹ"| R2
        Runner -->|"Bấm Tải ảnh gốc"| GD
    end
```

### Cấu trúc thư mục

```text
face-search-runner-photos/
├── web/                          # Frontend (React + Vite + Tailwind) & Cloudflare Pages Functions
│   ├── src/                      # Giao diện mobile-first: chụp selfie, bộ lọc, lưới masonry, lightbox
│   ├── functions/api/
│   │   ├── search.ts             # POST /api/search: gọi AI embed -> tìm Pinecone -> lọc ngưỡng & loại trùng
│   │   ├── albums.ts             # GET /api/albums: tự động lấy danh sách giải chạy từ Pinecone namespaces
│   │   └── health.ts             # GET /api/health: kiểm tra cấu hình biến môi trường
│   ├── wrangler.toml             # Cấu hình Cloudflare Pages
│   └── .dev.vars.example         # Biến môi trường chạy local với Wrangler
├── scripts/                      # Script quét ảnh chạy trên Google Colab GPU T4
│   ├── colab_indexer.py          # Script Python đầy đủ (Drive API + InsightFace + R2 + Pinecone + Resume)
│   ├── colab_indexer.ipynb       # Notebook Colab mở chạy ngay từng bước
│   └── requirements.txt
├── ai-service/                   # Microservice trích xuất vector khuôn mặt cho ảnh Selfie
│   ├── app.py                    # FastAPI + InsightFace buffalo_l (POST /embed)
│   ├── Dockerfile                # Sẵn sàng deploy miễn phí lên Hugging Face Spaces (Docker)
│   ├── modal_app.py              # Tùy chọn deploy miễn phí lên Modal.com (scale-to-zero)
│   └── requirements.txt
├── .env.example                  # Mẫu đầy đủ các biến môi trường
└── README.md
```

---

## 2. Hướng dẫn chuẩn bị tài khoản & API Key (Hoàn toàn miễn phí)

### Bước A — Tạo Pinecone Serverless (Starter Free: 2GB lưu trữ, 1M Read Units/tháng, không cần thẻ)
1. Đăng ký miễn phí tại [app.pinecone.io](https://app.pinecone.io) (không yêu cầu thẻ tín dụng, không tự ngủ/pause).
2. Vào mục **API Keys** → tạo và copy `PINECONE_API_KEY`.
3. Tạo Index (hoặc để script Google Colab tự tạo giúp bạn):
   - **Name:** `runner-faces`
   - **Dimensions:** `512`
   - **Metric:** `cosine`
   - **Plan / Region:** `Serverless` → `AWS` → `us-east-1` (gói Starter Free)
4. Copy **Host URL** của index (dạng `https://runner-faces-xxxxxxx.svc.aped-4627-b74a.pinecone.io`) lưu vào `PINECONE_INDEX_HOST`.

> **Mẹo hay:** Mỗi giải chạy (`ALBUM_NAME`) được lưu trong một `namespace` riêng trên cùng index `runner-faces`. Nhờ đó web tự động hiển thị danh sách giải chạy + số khuôn mặt từng giải qua `/api/albums` mà không cần thêm database phụ!

### Bước B — Tạo Cloudflare R2 (10GB lưu trữ, miễn phí băng thông tải ảnh)
1. Vào [Cloudflare Dashboard](https://dash.cloudflare.com) → **R2 Object Storage** → tạo bucket tên `runner-thumbnails`.
2. Trong tab **Settings** của bucket → bật **Public Development URL** (hoặc gắn custom domain) → copy `R2_PUBLIC_URL` (VD: `https://pub-xxxx.r2.dev`).
3. Vào **Manage R2 API Tokens** → tạo token quyền **Object Read & Write** cho bucket vừa tạo → lưu lại:
   - `R2_ACCOUNT_ID`
   - `R2_ACCESS_KEY_ID`
   - `R2_SECRET_ACCESS_KEY`

### Bước C — Deploy `/ai-service` (Nhận diện ảnh Selfie)

Chọn **1 trong 2** cách miễn phí sau:

#### Cách 1: Hugging Face Spaces (Docker — 2 vCPU, 16GB RAM miễn phí)
1. Vào [huggingface.co/spaces](https://huggingface.co/spaces) → **Create new Space**.
2. Chọn **Space SDK: Docker (Blank)**, **Hardware: CPU basic (Free)**, **Visibility: Public**.
3. Upload 3 file trong thư mục `ai-service/`: `Dockerfile`, `app.py`, `requirements.txt`.
4. Đợi Space build xong (~3–5 phút vì Dockerfile tải sẵn model `buffalo_l`).
5. Kiểm tra: mở `https://<username>-<space-name>.hf.space/health` → thấy `{"status":"ok","model":"buffalo_l"}`.
6. Lưu `AI_EMBED_API_URL=https://<username>-<space-name>.hf.space/embed`.

#### Cách 2: Modal.com (Tặng $30/tháng miễn phí, khởi động cực nhanh)
```bash
pip install modal
modal setup
cd ai-service
modal deploy modal_app.py
```
Modal sẽ in ra URL dạng `https://<workspace>--runner-face-embed-fastapi-app.modal.run`. Điền `AI_EMBED_API_URL=<URL>/embed`.

### Bước D — Quét ảnh giải chạy từ Google Drive bằng Google Colab GPU T4
1. Chia sẻ thư mục ảnh trên Google Drive ở chế độ **"Bất kỳ ai có đường liên kết đều có thể xem"** (Viewer) để VĐV bấm **"Tải ảnh gốc"** tải thẳng từ Drive mà không cần đăng nhập.
2. Mở [colab.research.google.com](https://colab.research.google.com) → mở trực tiếp file `scripts/colab_indexer.ipynb` từ GitHub hoặc tải lên từ máy.
3. Chọn **Runtime → Change runtime type → T4 GPU**.
4. Điền các thông số ở Cell 3 (`DRIVE_FOLDER_PATH`, `ALBUM_NAME`, R2 keys, `PINECONE_API_KEY` — khuyên dùng **Colab Secrets** để bảo mật).
5. Chạy lần lượt các cell.
   - Tiến trình được lưu vào file `MyDrive/runner_indexer_logs/<album>_processed.jsonl`.
   - Nếu Colab bị ngắt kết nối giữa chừng, chỉ cần bấm chạy lại — script sẽ tự bỏ qua toàn bộ ảnh đã xử lý (**resume**).

---

## 3. Chạy thử & kiểm tra local phần `/web`

```bash
cd web
npm install

# Tạo file biến môi trường cho Wrangler local dev
cp .dev.vars.example .dev.vars
# Mở web/.dev.vars và điền PINECONE_INDEX_HOST, PINECONE_API_KEY, AI_EMBED_API_URL thật của bạn

# Build frontend + chạy toàn bộ Frontend + Pages Functions trên local (cổng 8788)
npm run pages:dev
```

---

## 4. Triển khai `/web` lên Cloudflare Pages bằng Wrangler

```bash
cd web
npm run build
npx wrangler pages deploy dist --project-name=runner-face-search --branch=main
```

Thiết lập Secrets trên Cloudflare Pages:
```bash
npx wrangler pages secret put PINECONE_INDEX_HOST --project-name=runner-face-search
npx wrangler pages secret put PINECONE_API_KEY --project-name=runner-face-search
npx wrangler pages secret put AI_EMBED_API_URL --project-name=runner-face-search
# (Tùy chọn nếu bạn đặt API_KEY trên ai-service)
# npx wrangler pages secret put AI_EMBED_API_KEY --project-name=runner-face-search
```

Sau khi deploy xong, mở `https://runner-face-search.pages.dev/api/health` để xác nhận `"ready": true`.

---

## 5. Mẹo tối ưu vận hành thực tế cho giải chạy

- **Sức chứa gói miễn phí Pinecone Starter (2 GB):** Lưu thoải mái **~400.000 – 500.000 khuôn mặt** 512 chiều (tương đương ~100.000+ ảnh giải chạy), không bị tự pause khi không có truy cập.
- **Ảnh 10.000 tấm trên Google Drive:** GPU T4 trên Colab xử lý khoảng 6–12 ảnh/giây (~15–25 phút). Mỗi ảnh thumbnail WebP 600px chỉ nặng ~25–45 KB → 10.000 ảnh chỉ chiếm ~350 MB trong hạn mức 10 GB miễn phí của Cloudflare R2.
- **Tránh cold-start của Hugging Face Spaces vào ngày race:** Dùng dịch vụ ping miễn phí (như UptimeRobot) gọi `GET /health` mỗi 10 phút trong ngày diễn ra giải chạy để container luôn nóng, thời gian tìm ảnh cho VĐV chỉ còn **1–2 giây**.
