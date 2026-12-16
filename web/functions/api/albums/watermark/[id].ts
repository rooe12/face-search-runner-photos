import { Env } from '../../../types';
import { ensureAdminSchema, normalizeVisibility } from '../../../lib/db';
import { getAuthenticatedUser } from '../../../lib/auth';
import { canAccessAlbumMedia } from '../../../lib/access';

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

const SAFE_IMAGE_MIMES = new Set(['image/png', 'image/webp', 'image/jpeg', 'image/jpg']);

/**
 * GET /api/albums/watermark/:id
 * Phục vụ logo Watermark/CLB của giải chạy trên cùng origin (tránh lỗi CORS khi vẽ HTML5 Canvas).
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
    `SELECT id, watermark_image, visibility, access_token, private_scope, created_by
     FROM albums WHERE id = ?`
  )
    .bind(albumId)
    .first<{
      id: number;
      watermark_image: string;
      visibility: string;
      access_token: string;
      private_scope: string;
      created_by: string;
    }>();

  if (!row || !row.watermark_image) {
    return new Response('Watermark not found', { status: 404 });
  }

  const vis = normalizeVisibility(row.visibility);
  if (vis !== 'public') {
    const url = new URL(request.url);
    const reqKey = (url.searchParams.get('key') || '').trim();
    const sessionUser = await getAuthenticatedUser(request, env).catch(() => null);
    if (!canAccessAlbumMedia(row, sessionUser, reqKey)) {
      return new Response('Forbidden', { status: 403 });
    }
  }

  const cacheHeader =
    vis === 'public'
      ? 'public, max-age=86400, stale-while-revalidate=604800'
      : 'private, max-age=3600';

  // Proxy same-origin nếu chủ giải dán link ảnh HTTPS ngoài để Canvas không bị tainted
  if (/^https:\/\//i.test(row.watermark_image)) {
    try {
      const upstream = await fetch(row.watermark_image, {
        headers: { 'User-Agent': 'RunROOE-Watermark/1.0' },
      });
      const ct = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!upstream.ok || !upstream.body || !SAFE_IMAGE_MIMES.has(ct)) {
        upstream.body?.cancel().catch(() => {});
        return new Response('Invalid upstream watermark', { status: 502 });
      }
      return new Response(upstream.body, {
        status: 200,
        headers: {
          'Content-Type': ct === 'image/jpg' ? 'image/jpeg' : ct,
          'Cache-Control': cacheHeader,
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } catch {
      return new Response('Failed to load watermark', { status: 502 });
    }
  }

  const decoded = decodeDataUri(row.watermark_image);
  if (!decoded) {
    return new Response('Invalid watermark image', { status: 404 });
  }

  return new Response(decoded.bytes.buffer as ArrayBuffer, {
    status: 200,
    headers: {
      'Content-Type': decoded.mimeType,
      'Cache-Control': cacheHeader,
      'X-Content-Type-Options': 'nosniff',
    },
  });
};
