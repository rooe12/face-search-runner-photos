import { Env, errorResponse } from '../../types';
import { getAuthenticatedUser } from '../../lib/auth';
import {
  checkRateLimit,
  ensureAdminSchema,
  getClientIp,
} from '../../lib/db';
import { canAccessAlbumMedia } from '../../lib/access';
import { fetchWithTimeout, getPineconeConfig } from '../../lib/pinecone';
import { PINECONE_API_VERSION } from '../../types';

const DRIVE_ID_RE = /^[a-zA-Z0-9_-]{10,80}$/;

const SAFE_IMAGE_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
};

function parseSafeImageContentType(rawHeader: string | null): { mimeType: string; ext: string } | null {
  if (!rawHeader) return null;
  const normalized = rawHeader.split(';')[0].trim().toLowerCase();
  const ext = SAFE_IMAGE_MIME_TO_EXT[normalized];
  if (!ext) return null;
  return {
    mimeType: normalized === 'image/jpg' ? 'image/jpeg' : normalized,
    ext,
  };
}

interface IndexedAlbumRow {
  drive_file_id: string;
  visibility: string;
  private_scope: string;
  access_token: string;
  created_by: string;
}

interface LegacySyncAlbumRow {
  album_name: string;
  visibility: string;
  private_scope: string;
  access_token: string;
  created_by: string;
}

/**
 * Xác thực danh sách drive_file_id phải thuộc kho ảnh RunROOE và người gọi có quyền xem giải tương ứng.
 * Hỗ trợ tương thích ngược với các giải cũ đồng bộ trước khi có bảng indexed_files (created_by = 'system-sync')
 * bằng cách đối chiếu vector ID trên Pinecone.
 */
export async function filterAuthorizedDriveFileIds(
  fileIds: string[],
  request: Request,
  env: Env,
  accessKey = ''
): Promise<{ allowed: Set<string>; forbidden: Set<string>; notFound: Set<string> }> {
  const allowed = new Set<string>();
  const forbidden = new Set<string>();
  const notFound = new Set<string>();

  if (fileIds.length === 0) {
    return { allowed, forbidden, notFound };
  }

  if (!env.ADMIN_DB) {
    for (const id of fileIds) notFound.add(id);
    return { allowed, forbidden, notFound };
  }

  await ensureAdminSchema(env.ADMIN_DB);
  const sessionUser = await getAuthenticatedUser(request, env).catch(() => null);
  const placeholders = fileIds.map(() => '?').join(', ');

  const { results } = await env.ADMIN_DB.prepare(
    `SELECT f.drive_file_id, a.visibility, a.private_scope, a.access_token, a.created_by
     FROM indexed_files f
     JOIN albums a ON a.id = f.album_id
     WHERE f.drive_file_id IN (${placeholders})`
  )
    .bind(...fileIds)
    .all<IndexedAlbumRow>();

  const albumsByFile = new Map<string, IndexedAlbumRow[]>();
  for (const row of results || []) {
    const list = albumsByFile.get(row.drive_file_id) || [];
    list.push(row);
    albumsByFile.set(row.drive_file_id, list);
  }

  const missingIds: string[] = [];
  for (const id of fileIds) {
    const rows = albumsByFile.get(id);
    if (!rows || rows.length === 0) {
      missingIds.push(id);
      continue;
    }
    const canView = rows.some((album) => canAccessAlbumMedia(album, sessionUser, accessKey));
    if (canView) {
      allowed.add(id);
    } else {
      forbidden.add(id);
    }
  }

  // Fallback an toàn cho các giải cũ được sync từ Pinecone trước khi có D1 indexed_files
  if (missingIds.length > 0) {
    const legacyRes = await env.ADMIN_DB.prepare(
      `SELECT album_name, visibility, private_scope, access_token, created_by
       FROM albums
       WHERE created_by = 'system-sync'`
    )
      .all<LegacySyncAlbumRow>()
      .catch(() => ({ results: [] as LegacySyncAlbumRow[] }));

    const accessibleLegacyNamespaces = (legacyRes.results || [])
      .filter((alb) => canAccessAlbumMedia(alb, sessionUser, accessKey))
      .map((alb) => alb.album_name);

    const { host, apiKey } = getPineconeConfig(env);
    if (accessibleLegacyNamespaces.length > 0 && host && apiKey) {
      const candidateVectorIds = missingIds.map((id) => `${id}:0`);
      const params = new URLSearchParams();
      for (const vid of candidateVectorIds) {
        params.append('ids', vid);
      }

      for (const ns of accessibleLegacyNamespaces) {
        const nsParams = new URLSearchParams(params);
        nsParams.set('namespace', ns);
        try {
          const pcRes = await fetchWithTimeout(
            `${host}/vectors/fetch?${nsParams.toString()}`,
            {
              method: 'GET',
              headers: {
                'Api-Key': apiKey,
                'X-Pinecone-Api-Version': PINECONE_API_VERSION,
              },
            },
            8000
          );
          if (pcRes.ok) {
            const pcJson = (await pcRes.json()) as { vectors?: Record<string, unknown> };
            const foundVectors = pcJson.vectors || {};
            for (const id of missingIds) {
              if (foundVectors[`${id}:0`]) {
                allowed.add(id);
              }
            }
          }
        } catch {
          // Bỏ qua lỗi mạng tạm thời
        }
      }
    }

    for (const id of missingIds) {
      if (!allowed.has(id)) {
        notFound.add(id);
      }
    }
  }

  return { allowed, forbidden, notFound };
}

export async function fetchDriveOriginalResponse(
  driveFileId: string,
  env: Env
): Promise<{ response: Response; mimeType: string; ext: string } | null> {
  const apiKey = env.GOOGLE_DRIVE_API_KEY?.trim();

  // Ưu tiên Drive API v3 alt=media (bỏ qua hoàn toàn trang cảnh báo virus của Drive)
  if (apiKey) {
    const apiUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      driveFileId
    )}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(apiUrl, {
      headers: { 'User-Agent': 'RunROOE-Downloader/1.0' },
    });
    const safeType = parseSafeImageContentType(res.headers.get('content-type'));
    if (res.ok && res.body && safeType) {
      return { response: res, ...safeType };
    }
    // Hủy body nếu không phải ảnh raster hợp lệ (chặn text/html, image/svg+xml, v.v.)
    res.body?.cancel().catch(() => {});
  }

  // Fallback công khai nếu chưa cấu hình GOOGLE_DRIVE_API_KEY
  const publicUrl = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(
    driveFileId
  )}&confirm=t`;
  const res = await fetch(publicUrl, {
    redirect: 'follow',
    headers: { 'User-Agent': 'RunROOE-Downloader/1.0' },
  });
  const safeType = parseSafeImageContentType(res.headers.get('content-type'));
  if (res.ok && res.body && safeType) {
    return { response: res, ...safeType };
  }
  res.body?.cancel().catch(() => {});

  return null;
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env, params }) => {
  const clientIp = getClientIp(request);
  const rl = await checkRateLimit(env.ADMIN_DB, `photo:${clientIp}`, 60, 600);
  if (!rl.allowed) {
    return errorResponse(
      `Bạn đã tải ảnh gốc quá nhanh. Vui lòng thử lại sau ${Math.ceil(rl.retryAfterSeconds / 60)} phút.`,
      429,
      'RATE_LIMITED',
      { 'Retry-After': String(rl.retryAfterSeconds) }
    );
  }

  const fileId = String(params.id || '').trim();
  if (!DRIVE_ID_RE.test(fileId)) {
    return errorResponse('Mã ảnh Google Drive không hợp lệ.', 400, 'INVALID_FILE_ID');
  }

  const url = new URL(request.url);
  const accessKey = (url.searchParams.get('key') || '').trim();
  const authz = await filterAuthorizedDriveFileIds([fileId], request, env, accessKey);

  if (authz.forbidden.has(fileId)) {
    return errorResponse('Bạn không có quyền truy cập ảnh thuộc giải chạy này.', 403, 'FORBIDDEN');
  }
  if (!authz.allowed.has(fileId)) {
    return errorResponse('Ảnh không tồn tại trong kho dữ liệu RunROOE.', 404, 'PHOTO_NOT_FOUND');
  }

  const fetched = await fetchDriveOriginalResponse(fileId, env);
  if (!fetched || !fetched.response.body) {
    return errorResponse(
      'Không thể tải ảnh gốc hợp lệ từ Google Drive. Hãy kiểm tra quyền chia sẻ ảnh.',
      502,
      'UPSTREAM_PHOTO_ERROR'
    );
  }

  const asAttachment = url.searchParams.get('download') === '1';
  const filename = `RunROOE-${fileId.slice(0, 8)}.${fetched.ext}`;

  const headers = new Headers({
    'Content-Type': fetched.mimeType,
    'Cache-Control': 'private, max-age=300',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  });

  const contentLength = fetched.response.headers.get('content-length');
  if (contentLength) {
    headers.set('Content-Length', contentLength);
  }
  if (asAttachment) {
    headers.set('Content-Disposition', `attachment; filename="${filename}"`);
  }

  return new Response(fetched.response.body, { status: 200, headers });
};
