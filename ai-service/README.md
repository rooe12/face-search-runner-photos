---
title: Runner Face Embed
emoji: 🏃
colorFrom: red
colorTo: yellow
sdk: docker
app_port: 7860
pinned: false
---

# Runner Face Embedding Service (InsightFace `buffalo_l`)

FastAPI microservice trích xuất vector khuôn mặt 512 chiều (`normed_embedding`) cho dự án **RunSnap — Tìm ảnh chạy bộ theo khuôn mặt**.

- `GET /health`: kiểm tra trạng thái model
- `POST /embed`: nhận ảnh selfie (`multipart/form-data` hoặc `application/json` base64) → trả về JSON `{ "embedding": [...], "dim": 512, "faces_detected": 1, "det_score": 0.91 }`
