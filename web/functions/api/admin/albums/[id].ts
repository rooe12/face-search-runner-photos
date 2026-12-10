import {
  Env,
  PINECONE_API_VERSION,
  jsonResponse,
  normalizeBaseUrl,
  resolveCallbackOrigin,
} from '../../../types';
import {
  AlbumVisibility,
  PrivateAlbumScope,
  generateAccessToken,
  getAppSettings,
  normalizeCoverInput,
  normalizePrivateScope,
  normalizeVisibility,
  recomputeAlbumAggregate,
  resolvePublicCoverUrl,
} from '../../../lib/db';
import { getWebhookSecret, requireAdmin } from '../../../lib/auth';

interface AlbumRow {
  id: number;
  album_name: string;
  display_name?: string;
  event_date?: string;
  is_pinned?: number;
  cover_image?: string;
  updated_at?: string;
  drive_folder_id: string;
  drive_url: string;
  status: string;
  created_by: string;
  visibility?: string;
  access_token?: string;
  access_passcode?: string;
  private_scope?: string;
}

interface AlbumSourceRow {
  id: number;
  album_id: number;
  source_label: string;
  drive_folder_id: string;
  drive_url: string;
  status: string;
}

function canManageAlbum(
  album: { created_by?: string; visibility?: string; private_scope?: string },
  user: { username: string; role: string }
): boolean {
  if (user.role === 'super_admin') return true;
  if (
    normalizeVisibility(album.visibility) === 'private' &&
    normalizePrivateScope(album.private_scope) === 'owner_only'
  ) {
    return album.created_by === user.username;
  }
  return true;
}

// PATCH /api/admin/albums/:id -> Cập nhật tên hiển thị, ngày chạy, ghim, ảnh bìa, chế độ hiển thị (không cần quét lại ảnh)
export const onRequestPatch: PagesFunction<Env> = async ({ request, env, params }) => {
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
    return jsonResponse({ error: 'Không tìm thấy giải chạy.' }, 404);
  }

  // Chỉ Super Admin hoặc chính người tạo giải mới được đổi cài đặt giải
  if (auth.user.role !== 'super_admin' && album.created_by !== auth.user.username) {
    return jsonResponse(
      { error: 'Chỉ Super Admin hoặc người tạo giải mới được thay đổi cài đặt giải chạy.' },
      403
    );
  }

  let body: {
    display_name?: string;
    event_date?: string;
    is_pinned?: boolean;
    cover_image?: string;
    visibility?: AlbumVisibility;
    access_passcode?: string;
    private_scope?: PrivateAlbumScope;
    regenerate_token?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Dữ liệu JSON không hợp lệ.' }, 400);
  }

  const nextDisplayName =
    body.display_name !== undefined
      ? String(body.display_name).trim().slice(0, 120)
      : (album.display_name || '').trim();

  const nextEventDate =
    body.event_date !== undefined
      ? String(body.event_date).trim().slice(0, 10)
      : (album.event_date || '').trim();

  const nextIsPinned =
    body.is_pinned !== undefined ? (body.is_pinned ? 1 : 0) : album.is_pinned ? 1 : 0;

  let nextCoverImage = album.cover_image || '';
  if (body.cover_image !== undefined) {
    const checked = normalizeCoverInput(body.cover_image);
    if (!checked.ok) {
      return jsonResponse({ error: checked.error }, 400);
    }
    nextCoverImage = checked.value;
  }

  const nextVisibility =
    body.visibility !== undefined
      ? normalizeVisibility(body.visibility)
      : normalizeVisibility(album.visibility);

  const nextPrivateScope =
    body.private_scope !== undefined
      ? normalizePrivateScope(body.private_scope)
      : normalizePrivateScope(album.private_scope);

  const nextPasscode =
    body.access_passcode !== undefined
      ? String(body.access_passcode).trim().slice(0, 40)
      : album.access_passcode || '';

  let nextToken = album.access_token || '';
  if (nextVisibility === 'unlisted') {
    if (!nextToken || body.regenerate_token) {
      nextToken = generateAccessToken(24);
    }
  } else if (body.regenerate_token) {
    nextToken = generateAccessToken(24);
  }

  const nowTag = String(Date.now());
  await env.ADMIN_DB!.prepare(
    `UPDATE albums
     SET display_name = ?,
         event_date = ?,
         is_pinned = ?,
         cover_image = ?,
         visibility = ?,
         access_token = ?,
         access_passcode = ?,
         private_scope = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(
      nextDisplayName,
      nextEventDate,
      nextIsPinned,
      nextCoverImage,
      nextVisibility,
      nextToken,
      nextVisibility === 'unlisted' ? nextPasscode : '',
      nextPrivateScope,
      album.id
    )
    .run();

  return jsonResponse({
    ok: true,
    album_id: album.id,
    album_name: album.album_name,
    display_name: nextDisplayName,
    event_date: nextEventDate,
    is_pinned: Boolean(nextIsPinned),
    cover_image_url: resolvePublicCoverUrl(album.id, nextCoverImage, nowTag, nextToken),
    visibility: nextVisibility,
    access_token: nextToken,
    access_passcode: nextVisibility === 'unlisted' ? nextPasscode : '',
    private_scope: nextPrivateScope,
  });
};

// POST /api/admin/albums/:id -> Quét bổ sung 1 nguồn cụ thể ({ source_id }) hoặc TOÀN BỘ nguồn Drive của giải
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
    return jsonResponse({ error: 'Không tìm thấy giải chạy.' }, 404);
  }

  if (!canManageAlbum(album, auth.user)) {
    return jsonResponse({ error: 'Bạn không có quyền thao tác với giải riêng tư này.' }, 403);
  }

  let body: { source_id?: number; rescan_bibs?: boolean } = {};
  try {
    if (request.headers.get('content-type')?.includes('application/json')) {
      body = (await request.json()) as { source_id?: number; rescan_bibs?: boolean };
    }
  } catch {
    body = {};
  }

  const appSettings = await getAppSettings(env.ADMIN_DB);
  const enableBibOcr = Boolean(body.rescan_bibs || appSettings.enable_bib_search);

  const modalWebhookUrl = env.MODAL_INDEX_WEBHOOK_URL?.trim();
  if (!modalWebhookUrl) {
    return jsonResponse({ error: 'Chưa cấu hình MODAL_INDEX_WEBHOOK_URL.' }, 503);
  }

  let targetSources: AlbumSourceRow[] = [];
  if (body.source_id && Number.isInteger(Number(body.source_id))) {
    const one = await env.ADMIN_DB!.prepare(
      'SELECT * FROM album_sources WHERE id = ? AND album_id = ?'
    )
      .bind(Number(body.source_id), album.id)
      .first<AlbumSourceRow>();
    if (!one) {
      return jsonResponse({ error: 'Không tìm thấy nguồn Google Drive cần quét.' }, 404);
    }
    targetSources = [one];
  } else {
    const all = await env.ADMIN_DB!.prepare(
      'SELECT * FROM album_sources WHERE album_id = ? ORDER BY id ASC'
    )
      .bind(album.id)
      .all<AlbumSourceRow>();
    targetSources = all.results || [];
  }

  if (targetSources.length === 0) {
    return jsonResponse(
      {
        error:
          'Giải chạy này chưa gắn link Google Drive nào. Hãy bấm "+ Thêm link" để nạp link Drive vào giải.',
      },
      400
    );
  }

  const idleSources = targetSources.filter(
    (s) => s.status !== 'indexing' && s.status !== 'queued'
  );
  if (idleSources.length === 0) {
    return jsonResponse({ error: 'Các nguồn Drive này đều đang trong quá trình quét.' }, 409);
  }

  let skipFileIds: string[] = [];
  if (!body.rescan_bibs) {
    const prevFiles = await env.ADMIN_DB!.prepare(
      'SELECT drive_file_id FROM indexed_files WHERE album_id = ?'
    )
      .bind(album.id)
      .all<{ drive_file_id: string }>();
    skipFileIds = (prevFiles.results || []).map((r) => r.drive_file_id);
  }

  const origin = resolveCallbackOrigin(request, env);
  const callbackUrl = `${origin}/api/admin/webhook/progress`;
  const webhookSecret = getWebhookSecret(env);
  const pineconeHost = normalizeBaseUrl(env.PINECONE_INDEX_HOST);
  const pineconeApiKey = env.PINECONE_API_KEY.trim();

  let triggered = 0;
  let lastError = '';

  for (const src of idleSources) {
    await env.ADMIN_DB!.prepare(
      `UPDATE album_sources SET status = 'queued', error_message = NULL, updated_at = datetime('now') WHERE id = ?`
    )
      .bind(src.id)
      .run();

    try {
      const triggerRes = await fetch(modalWebhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Webhook-Secret': webhookSecret,
        },
        body: JSON.stringify({
          album_id: album.id,
          source_id: src.id,
          album_name: album.album_name,
          source_label: src.source_label,
          auto_resolve_name: false,
          auto_resolve_source_label: !src.source_label || src.source_label.startsWith('Nguồn Drive #'),
          enable_bib_ocr: enableBibOcr,
          drive_folder_id: src.drive_folder_id,
          skip_file_ids: skipFileIds,
          pinecone_host: pineconeHost,
          pinecone_api_key: pineconeApiKey,
          google_drive_api_key: env.GOOGLE_DRIVE_API_KEY?.trim() || '',
          callback_url: callbackUrl,
        }),
      });

      if (!triggerRes.ok) {
        const errText = await triggerRes.text().catch(() => '');
        lastError = `Modal lỗi ${triggerRes.status}: ${errText.slice(0, 180)}`;
        await env.ADMIN_DB!.prepare(
          `UPDATE album_sources SET status = 'error', error_message = ?, updated_at = datetime('now') WHERE id = ?`
        )
          .bind(lastError, src.id)
          .run();
      } else {
        triggered++;
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Lỗi kết nối Modal.';
      await env.ADMIN_DB!.prepare(
        `UPDATE album_sources SET status = 'error', error_message = ?, updated_at = datetime('now') WHERE id = ?`
      )
        .bind(lastError, src.id)
        .run();
    }
  }

  await recomputeAlbumAggregate(env.ADMIN_DB!, album.id);

  if (triggered === 0) {
    return jsonResponse({ error: lastError || 'Không thể kích hoạt quét bổ sung.' }, 502);
  }

  return jsonResponse(
    { ok: true, triggered_sources: triggered, skipped_existing: skipFileIds.length },
    202
  );
};

// DELETE /api/admin/albums/:id (hoặc ?source_id=123 để xóa riêng 1 link Drive con)
export const onRequestDelete: PagesFunction<Env> = async ({ request, env, params }) => {
  const auth = await requireAdmin(request, env, 'super_admin');
  if ('error' in auth) return auth.error;

  const albumId = Number(params.id);
  if (!Number.isInteger(albumId) || albumId <= 0) {
    return jsonResponse({ error: 'ID album không hợp lệ.' }, 400);
  }

  const album = await env.ADMIN_DB!.prepare(
    'SELECT id, album_name, created_by, visibility, private_scope FROM albums WHERE id = ?'
  )
    .bind(albumId)
    .first<{
      id: number;
      album_name: string;
      created_by: string;
      visibility?: string;
      private_scope?: string;
    }>();

  if (!album) {
    return jsonResponse({ error: 'Không tìm thấy giải chạy.' }, 404);
  }

  if (!canManageAlbum(album, auth.user)) {
    return jsonResponse({ error: 'Bạn không có quyền xóa giải riêng tư này.' }, 403);
  }

  const pineconeHost = env.PINECONE_INDEX_HOST
    ? normalizeBaseUrl(env.PINECONE_INDEX_HOST)
    : '';
  const pineconeApiKey = env.PINECONE_API_KEY?.trim() || '';

  const url = new URL(request.url);
  const rawSourceId = url.searchParams.get('source_id');

  // Xóa RIÊNG 1 nguồn Google Drive con (chỉ xóa vector của các ảnh thuộc nguồn đó trên Pinecone)
  if (rawSourceId) {
    const sourceId = Number(rawSourceId);
    if (!Number.isInteger(sourceId) || sourceId <= 0) {
      return jsonResponse({ error: 'ID nguồn Drive không hợp lệ.' }, 400);
    }

    const files = await env.ADMIN_DB!.prepare(
      'SELECT drive_file_id, faces_count FROM indexed_files WHERE album_id = ? AND source_id = ?'
    )
      .bind(album.id, sourceId)
      .all<{ drive_file_id: string; faces_count: number }>();

    const vectorIds: string[] = [];
    for (const f of files.results || []) {
      const count = Math.max(0, f.faces_count || 0);
      for (let i = 0; i < count; i++) {
        vectorIds.push(`${f.drive_file_id}:${i}`);
      }
    }

    if (pineconeHost && pineconeApiKey && vectorIds.length > 0) {
      // Pinecone cho phép xóa tối đa 1.000 ID/lần
      for (let i = 0; i < vectorIds.length; i += 1000) {
        const batch = vectorIds.slice(i, i + 1000);
        try {
          await fetch(`${pineconeHost}/vectors/delete`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Api-Key': pineconeApiKey,
              'X-Pinecone-Api-Version': PINECONE_API_VERSION,
            },
            body: JSON.stringify({
              ids: batch,
              namespace: album.album_name,
            }),
          });
        } catch {
          // Tiếp tục dọn D1
        }
      }
    }

    await env.ADMIN_DB!.batch([
      env.ADMIN_DB!.prepare(
        'DELETE FROM photo_bibs WHERE album_id = ? AND source_id = ?'
      ).bind(album.id, sourceId),
      env.ADMIN_DB!.prepare(
        'DELETE FROM indexed_files WHERE album_id = ? AND source_id = ?'
      ).bind(album.id, sourceId),
      env.ADMIN_DB!.prepare('DELETE FROM album_sources WHERE id = ? AND album_id = ?').bind(
        sourceId,
        album.id
      ),
    ]);

    await recomputeAlbumAggregate(env.ADMIN_DB!, album.id);
    return jsonResponse({
      ok: true,
      deleted_source_id: sourceId,
      deleted_vectors: vectorIds.length,
    });
  }

  // Xóa TOÀN BỘ giải chạy (deleteAll namespace trên Pinecone + toàn bộ D1)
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
      // Vẫn cho phép dọn D1
    }
  }

  await env.ADMIN_DB!.batch([
    env.ADMIN_DB!.prepare('DELETE FROM photo_bibs WHERE album_id = ?').bind(album.id),
    env.ADMIN_DB!.prepare('DELETE FROM indexed_files WHERE album_id = ?').bind(album.id),
    env.ADMIN_DB!.prepare('DELETE FROM album_sources WHERE album_id = ?').bind(album.id),
    env.ADMIN_DB!.prepare('DELETE FROM albums WHERE id = ?').bind(album.id),
  ]);

  return jsonResponse({ ok: true, deleted_album: album.album_name });
};
