import { Env } from '../../../types';
import {
  ensureAdminSchema,
  normalizePrivateScope,
  normalizeVisibility,
  timingSafeEqualStr,
} from '../../../lib/db';
import { getAuthenticatedUser } from '../../../lib/auth';

function decodeDataUri(dataUri: string): { bytes: Uint8Array; mimeType: string } | null {
  const match = dataUri.match(/^data:(image\/(?:webp|jpeg|jpg|png));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const binary = atob(match[2].replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { bytes, mimeType };
}

/**
 * GET /api/albums/cover/:id
 * Phục vụ ảnh bìa giải chạy đã tải lên (lưu nén WebP/JPEG trong Cloudflare D1)
 * kèm kiểm tra quyền truy cập cho giải Nội bộ / Riêng tư và HTTP Cache tối ưu cho 4G.
 */
export const onRequestGet: PagesFunction<Env> = async ({ request, env, params }) => {
  if (!env.ADMIN_DB) {
    return new Response('Not found', { status: 404 });
  }

  const albumId = Number(params.id);
  if (!Number.isInteger(albumId) || albumId <= 0) {
    return new Response('Invalid album ID', { status: 400 });
  }

  await ensureAdminSchema(env.ADMIN_DB);

  const row = await env.ADMIN_DB.prepare(
    `SELECT id, cover_image, visibility, access_token, private_scope, created_by
     FROM albums WHERE id = ?`
  )
    .bind(albumId)
    .first<{
      id: number;
      cover_image: string;
      visibility: string;
      access_token: string;
      private_scope: string;
      created_by: string;
    }>();

  if (!row || !row.cover_image) {
    return new Response('Cover not found', { status: 404 });
  }

  const vis = normalizeVisibility(row.visibility);
  if (vis !== 'public') {
    const url = new URL(request.url);
    const reqKey = (url.searchParams.get('key') || '').trim();
    const sessionUser = await getAuthenticatedUser(request, env).catch(() => null);

    if (vis === 'unlisted') {
      const staffBypass =
        Boolean(sessionUser) &&
        (sessionUser!.role === 'super_admin' || sessionUser!.username === row.created_by);
      const keyOk =
        Boolean(reqKey) &&
        Boolean(row.access_token) &&
        timingSafeEqualStr(reqKey, row.access_token);
      if (!staffBypass && !keyOk) {
        return new Response('Forbidden', { status: 403 });
      }
    } else if (vis === 'private') {
      const scope = normalizePrivateScope(row.private_scope);
      const allowed =
        Boolean(sessionUser) &&
        (scope === 'all_accounts' ||
          sessionUser!.role === 'super_admin' ||
          sessionUser!.username === row.created_by);
      if (!allowed) {
        return new Response('Forbidden', { status: 403 });
      }
    }
  }

  // Nếu cover_image là URL ngoài (https://...), chuyển hướng trực tiếp
  if (/^https:\/\//i.test(row.cover_image)) {
    return Response.redirect(row.cover_image, 302);
  }

  const decoded = decodeDataUri(row.cover_image);
  if (!decoded) {
    return new Response('Invalid cover image', { status: 404 });
  }

  const cacheHeader =
    vis === 'public'
      ? 'public, max-age=86400, stale-while-revalidate=604800'
      : 'private, max-age=3600';

  return new Response(decoded.bytes.buffer as ArrayBuffer, {
    status: 200,
    headers: {
      'Content-Type': decoded.mimeType,
      'Cache-Control': cacheHeader,
      'X-Content-Type-Options': 'nosniff',
    },
  });
};
