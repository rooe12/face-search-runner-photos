import { Env, jsonResponse } from '../../types';

const DRIVE_ID_RE = /^[a-zA-Z0-9_-]{10,80}$/;

export async function fetchDriveOriginalResponse(
  driveFileId: string,
  env: Env
): Promise<Response | null> {
  const apiKey = env.GOOGLE_DRIVE_API_KEY?.trim();

  // Ưu tiên Drive API v3 alt=media (bỏ qua hoàn toàn trang cảnh báo virus của Drive)
  if (apiKey) {
    const apiUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      driveFileId
    )}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(apiUrl, {
      headers: { 'User-Agent': 'RunROOE-Downloader/1.0' },
    });
    if (res.ok && res.body) {
      return res;
    }
  }

  // Fallback công khai nếu chưa cấu hình GOOGLE_DRIVE_API_KEY
  const publicUrl = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(
    driveFileId
  )}&confirm=t`;
  const res = await fetch(publicUrl, {
    redirect: 'follow',
    headers: { 'User-Agent': 'RunROOE-Downloader/1.0' },
  });
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (res.ok && res.body && !ct.includes('text/html')) {
    return res;
  }

  return null;
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env, params }) => {
  const fileId = String(params.id || '').trim();
  if (!DRIVE_ID_RE.test(fileId)) {
    return jsonResponse({ error: 'Mã ảnh Google Drive không hợp lệ.' }, 400);
  }

  const upstream = await fetchDriveOriginalResponse(fileId, env);
  if (!upstream || !upstream.body) {
    return jsonResponse(
      { error: 'Không thể tải ảnh gốc từ Google Drive. Hãy kiểm tra quyền chia sẻ ảnh.' },
      502
    );
  }

  const url = new URL(request.url);
  const asAttachment = url.searchParams.get('download') === '1';
  const contentType = upstream.headers.get('content-type') || 'image/jpeg';
  const ext = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg';
  const filename = `RunROOE-${fileId.slice(0, 8)}.${ext}`;

  const headers = new Headers({
    'Content-Type': contentType,
    'Cache-Control': 'private, max-age=300',
  });

  const contentLength = upstream.headers.get('content-length');
  if (contentLength) {
    headers.set('Content-Length', contentLength);
  }
  if (asAttachment) {
    headers.set('Content-Disposition', `attachment; filename="${filename}"`);
  }

  return new Response(upstream.body, { status: 200, headers });
};
