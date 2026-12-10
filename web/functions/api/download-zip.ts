import { Env, errorResponse } from '../types';
import { createStreamingZip } from '../lib/zip';
import { checkRateLimit, getClientIp } from '../lib/db';
import { fetchDriveOriginalResponse, filterAuthorizedDriveFileIds } from './photo/[id]';

const MAX_ZIP_PHOTOS = 15;
const DRIVE_ID_RE = /^[a-zA-Z0-9_-]{10,80}$/;

interface DownloadRequestBody {
  file_ids?: string[];
  album?: string;
  access_key?: string;
  key?: string;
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
    return errorResponse(
      `Bạn đã tạo quá nhiều gói ZIP trong 10 phút qua. Vui lòng thử lại sau ${Math.ceil(rl.retryAfterSeconds / 60)} phút.`,
      429,
      'RATE_LIMITED',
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
      return errorResponse('Định dạng yêu cầu không hỗ trợ.', 415, 'UNSUPPORTED_CONTENT_TYPE');
    }
  } catch {
    return errorResponse('Dữ liệu danh sách ảnh không hợp lệ.', 400, 'INVALID_PAYLOAD');
  }

  const rawIds = Array.isArray(body.file_ids) ? body.file_ids : [];
  const uniqueValidIds = Array.from(
    new Set(rawIds.map((id) => String(id).trim()).filter((id) => DRIVE_ID_RE.test(id)))
  );

  if (uniqueValidIds.length === 0) {
    return errorResponse('Vui lòng chọn ít nhất 1 ảnh hợp lệ để tải.', 400, 'EMPTY_SELECTION');
  }

  if (uniqueValidIds.length > MAX_ZIP_PHOTOS) {
    return new Response(
      JSON.stringify({
        error: `Chỉ được tải tối đa ${MAX_ZIP_PHOTOS} ảnh gốc mỗi lần tạo file ZIP để đảm bảo tốc độ ổn định.`,
        code: 'MAX_PHOTOS_EXCEEDED',
        max: MAX_ZIP_PHOTOS,
      }),
      {
        status: 400,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }
    );
  }

  const accessKey = String(body.access_key || body.key || '').trim();
  const authz = await filterAuthorizedDriveFileIds(uniqueValidIds, request, env, accessKey);
  const authorizedIds = uniqueValidIds.filter((id) => authz.allowed.has(id));

  if (authorizedIds.length === 0) {
    if (authz.forbidden.size > 0) {
      return errorResponse(
        'Bạn không có quyền tải các ảnh thuộc giải chạy này.',
        403,
        'FORBIDDEN'
      );
    }
    return errorResponse(
      'Không tìm thấy ảnh hợp lệ thuộc kho dữ liệu RunROOE.',
      404,
      'PHOTOS_NOT_FOUND'
    );
  }

  const zipBase = sanitizeZipPrefix(body.album);
  const zipFilename = `${zipBase}-${authorizedIds.length}anh.zip`;

  const sources = authorizedIds.map((fileId, idx) => {
    const seq = String(idx + 1).padStart(2, '0');
    return {
      filename: `RunROOE_${seq}_${fileId.slice(0, 8)}.jpg`,
      openStream: async () => {
        const fetched = await fetchDriveOriginalResponse(fileId, env);
        return fetched?.response.body ?? null;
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
      'X-Content-Type-Options': 'nosniff',
    },
  });
};
