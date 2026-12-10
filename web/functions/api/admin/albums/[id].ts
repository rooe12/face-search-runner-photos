import {
  Env,
  PINECONE_API_VERSION,
  jsonResponse,
  normalizeBaseUrl,
  resolveCallbackOrigin,
} from '../../../types';
import { getWebhookSecret, requireAdmin } from '../../../lib/auth';

interface AlbumRow {
  id: number;
  album_name: string;
  drive_folder_id: string;
  drive_url: string;
  status: string;
}

// POST /api/admin/albums/:id -> Quét bổ sung ảnh mới cho album hiện có
export const onRequestPost: PagesFunction<Env> = async ({ request, env, params }) => {
  const auth = await requireAdmin(request, env);
  if ('error' in auth) return auth.error;

  const albumId = Number(params.id);
  if (!Number.isInteger(albumId) || albumId <= 0) {
    return jsonResponse({ error: 'ID album không hợp lệ.' }, 400);
  }

  const album = await env.ADMIN_DB!.prepare('SELECT * FROM albums WHERE id = ?')
    .bind(albumId)
    .first<AlbumRow>();

  if (!album) {
    return jsonResponse({ error: 'Không tìm thấy album.' }, 404);
  }
  if (!album.drive_folder_id) {
    return jsonResponse(
      { error: 'Album này chưa gắn link Google Drive. Hãy dán link ở form trên với cùng tên Album.' },
      400
    );
  }
  if (album.status === 'indexing' || album.status === 'queued') {
    return jsonResponse({ error: 'Album đang trong quá trình quét.' }, 409);
  }

  const modalWebhookUrl = env.MODAL_INDEX_WEBHOOK_URL?.trim();
  if (!modalWebhookUrl) {
    return jsonResponse({ error: 'Chưa cấu hình MODAL_INDEX_WEBHOOK_URL.' }, 503);
  }

  const prevFiles = await env.ADMIN_DB!.prepare(
    'SELECT drive_file_id FROM indexed_files WHERE album_id = ?'
  )
    .bind(album.id)
    .all<{ drive_file_id: string }>();
  const skipFileIds = (prevFiles.results || []).map((r) => r.drive_file_id);

  await env.ADMIN_DB!.prepare(
    `UPDATE albums SET status = 'queued', error_message = NULL, updated_at = datetime('now') WHERE id = ?`
  )
    .bind(album.id)
    .run();

  const origin = resolveCallbackOrigin(request, env);
  const triggerRes = await fetch(modalWebhookUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Webhook-Secret': getWebhookSecret(env),
    },
    body: JSON.stringify({
      album_id: album.id,
      album_name: album.album_name,
      auto_resolve_name: false,
      drive_folder_id: album.drive_folder_id,
      skip_file_ids: skipFileIds,
      pinecone_host: normalizeBaseUrl(env.PINECONE_INDEX_HOST),
      pinecone_api_key: env.PINECONE_API_KEY.trim(),
      google_drive_api_key: env.GOOGLE_DRIVE_API_KEY?.trim() || '',
      callback_url: `${origin}/api/admin/webhook/progress`,
    }),
  });

  if (!triggerRes.ok) {
    const errText = await triggerRes.text().catch(() => '');
    const msg = `Modal Indexer lỗi ${triggerRes.status}: ${errText.slice(0, 200)}`;
    await env.ADMIN_DB!.prepare(
      `UPDATE albums SET status = 'error', error_message = ?, updated_at = datetime('now') WHERE id = ?`
    )
      .bind(msg, album.id)
      .run();
    return jsonResponse({ error: msg }, 502);
  }

  return jsonResponse({ ok: true, skipped_existing: skipFileIds.length }, 202);
};

// DELETE /api/admin/albums/:id -> Xóa toàn bộ vector trên Pinecone namespace + xóa D1 (chỉ super_admin)
export const onRequestDelete: PagesFunction<Env> = async ({ request, env, params }) => {
  const auth = await requireAdmin(request, env, 'super_admin');
  if ('error' in auth) return auth.error;

  const albumId = Number(params.id);
  if (!Number.isInteger(albumId) || albumId <= 0) {
    return jsonResponse({ error: 'ID album không hợp lệ.' }, 400);
  }

  const album = await env.ADMIN_DB!.prepare('SELECT id, album_name FROM albums WHERE id = ?')
    .bind(albumId)
    .first<{ id: number; album_name: string }>();

  if (!album) {
    return jsonResponse({ error: 'Không tìm thấy album.' }, 404);
  }

  const pineconeHost = env.PINECONE_INDEX_HOST
    ? normalizeBaseUrl(env.PINECONE_INDEX_HOST)
    : '';
  const pineconeApiKey = env.PINECONE_API_KEY?.trim() || '';

  if (pineconeHost && pineconeApiKey) {
    try {
      await fetch(`${pineconeHost}/vectors/delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Api-Key': pineconeApiKey,
          'X-Pinecone-Api-Version': PINECONE_API_VERSION,
        },
        body: JSON.stringify({
          deleteAll: true,
          namespace: album.album_name,
        }),
      });
    } catch {
      // Vẫn cho phép dọn record D1 nếu namespace đã trống
    }
  }

  await env.ADMIN_DB!.batch([
    env.ADMIN_DB!.prepare('DELETE FROM indexed_files WHERE album_id = ?').bind(album.id),
    env.ADMIN_DB!.prepare('DELETE FROM albums WHERE id = ?').bind(album.id),
  ]);

  return jsonResponse({ ok: true, deleted_album: album.album_name });
};
