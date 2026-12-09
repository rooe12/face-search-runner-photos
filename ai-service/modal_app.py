"""
Tùy chọn triển khai AI Embedding Service miễn phí trên Modal.com (scale-to-zero,
tặng $30/tháng miễn phí, khởi động cực nhanh và có thể chạy CPU hoặc GPU T4).

Cách deploy:
  1. pip install modal
  2. modal setup
  3. cd ai-service && modal deploy modal_app.py
  4. Copy URL trả về dạng: https://<workspace>--runner-face-embed-fastapi-app.modal.run/embed
     và điền vào biến môi trường AI_EMBED_API_URL trên Cloudflare Pages.
"""

import modal

APP_NAME = "runner-face-embed"

image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("build-essential", "g++", "libgl1", "libglib2.0-0")
    .pip_install(
        "fastapi==0.115.12",
        "python-multipart==0.0.20",
        "insightface==0.7.3",
        "onnxruntime==1.21.1",
        "opencv-python-headless==4.11.0.86",
        "numpy==1.26.4",
        "Pillow==11.2.1",
    )
    .run_commands(
        "python -c \"from insightface.app import FaceAnalysis; "
        "app = FaceAnalysis(name='buffalo_l', root='/root/.insightface', "
        "allowed_modules=['detection', 'recognition'], providers=['CPUExecutionProvider']); "
        "app.prepare(ctx_id=-1, det_size=(640, 640))\""
    )
    .add_local_file("app.py", remote_path="/root/app.py")
)

app = modal.App(name=APP_NAME, image=image)


@app.function(
    cpu=2.0,
    memory=2048,
    scaledown_window=120,
    timeout=60,
)
@modal.asgi_app()
def fastapi_app():
    import sys

    if "/root" not in sys.path:
        sys.path.insert(0, "/root")
    from app import app as web_app

    return web_app
