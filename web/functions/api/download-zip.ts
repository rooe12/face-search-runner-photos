import { Env, jsonResponse } from '../types';
import { createStreamingZip } from '../lib/zip';
import { checkRateLimit, getClientIp } from '../lib/db';
import { fetchDriveOriginalResponse } from './photo/[id]';

export const MAX_ZIP_PHOTOS = 15;
const DRIVE_ID_RE = /^[a-zA-Z0-9_-]{10,80}$/;

interface DownloadRequestBody {
  file_ids?: string[];
  album?: string;
}

function sanitizeZipPrefix(raw?: string): string {
  if (!raw) return 'RunROOE-photos';
  const cleaned = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned ? `RunROOE-${cleaned}` : 'RunROOE-photos';
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const clientIp = getClientIp(request);
  const rl = await checkRateLimit(env.ADMIN_DB, `zip:${clientIp}`, 8, 600);
  if (!rl.allowed) {
    return jsonResponse(
      {
        error: `Bạn đã tạo quá nhiều gói ZIP trong 10 phút qua. Vui lòng thử lại sau ${Math.ceil(rl.retryAfterSeconds / 60)} phút.`,
        code: 'RATE_LIMITED',
      },
      429,
      { 'Retry-After': String(rl.retryAfterSeconds) }
    );
  }

  let body: DownloadRequestBody = {};
  const contentType = (request.headers.get('content-type') || '').toLowerCase();

  try {
    if (contentType.includes('application/json')) {
      body = (await request.json()) as DownloadRequestBody;
    } else if (
      contentType.includes('application/x-www-form-urlencoded') ||
      contentType.includes('multipart/form-data')
    ) {
      const formData = await request.formData();
      const rawPayload = formData.get('payload');
      if (typeof rawPayload === 'string') {
        body = JSON.parse(rawPayload) as DownloadRequestBody;
      }
    } else {
      return jsonResponse({ error: 'Định dạng yêu cầu không hỗ trợ.' }, 415);
    }
  } catch {
    return jsonResponse({ error: 'Dữ liệu danh sách ảnh không hợp lệ.' }, 400);
  }

  const rawIds = Array.isArray(body.file_ids) ? body.file_ids : [];
  const uniqueValidIds = Array.from(
    new Set(rawIds.map((id) => String(id).trim()).filter((id) => DRIVE_ID_RE.test(id)))
  );

  if (uniqueValidIds.length === 0) {
    return jsonResponse({ error: 'Vui lòng chọn ít nhất 1 ảnh hợp lệ để tải.' }, 400);
  }

  if (uniqueValidIds.length > MAX_ZIP_PHOTOS) {
    return jsonResponse(
      {
        error: `Chỉ được tải tối đa ${MAX_ZIP_PHOTOS} ảnh gốc mỗi lần tạo file ZIP để đảm bảo tốc độ ổn định.`,
        code: 'MAX_PHOTOS_EXCEEDED',
        max: MAX_ZIP_PHOTOS,
      },
      400
    );
  }

  const zipBase = sanitizeZipPrefix(body.album);
  const zipFilename = `${zipBase}-${uniqueValidIds.length}anh.zip`;

  const sources = uniqueValidIds.map((fileId, idx) => {
    const seq = String(idx + 1).padStart(2, '0');
    return {
      filename: `RunROOE_${seq}_${fileId.slice(0, 8)}.jpg`,
      openStream: async () => {
        const res = await fetchDriveOriginalResponse(fileId, env);
        return res?.body ?? null;
      },
    };
  });

  const zipStream = createStreamingZip(sources);

  return new Response(zipStream, {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${zipFilename}"`,
      'Cache-Control': 'no-store',
    },
  });
};
