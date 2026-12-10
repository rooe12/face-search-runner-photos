import {
  Env,
  PINECONE_API_VERSION,
  jsonResponse,
  normalizeBaseUrl,
  resolveCallbackOrigin,
} from '../../types';
import { extractDriveFolderId } from '../../lib/db';
import { getWebhookSecret, requireAdmin } from '../../lib/auth';

interface AlbumRow {
  id: number;
  album_name: string;
  drive_folder_id: string;
  drive_url: string;
  status: 'queued' | 'indexing' | 'done' | 'error';
  total_photos: number;
  processed_photos: number;
  indexed_photos: number;
  indexed_faces: number;
  no_face_photos: number;
  error_count: number;
  error_message: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

interface PineconeStatsResponse {
  namespaces?: Record<string, { vectorCount?: number; recordCount?: number }>;
}

async function fetchPineconeNamespaces(env: Env): Promise<Record<string, number>> {
  const host = env.PINECONE_INDEX_HOST ? normalizeBaseUrl(env.PINECONE_INDEX_HOST) : '';
  const apiKey = env.PINECONE_API_KEY?.trim() || '';
  if (!host || !apiKey) return {};

  try {
    const res = await fetch(`${host}/describe_index_stats`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Api-Key': apiKey,
        'X-Pinecone-Api-Version': PINECONE_API_VERSION,
      },
      body: '{}',
    });
    if (!res.ok) return {};
    const data = (await res.json()) as PineconeStatsResponse;
    const out: Record<string, number> = {};
    for (const [name, info] of Object.entries(data.namespaces ?? {})) {
      const count = info.vectorCount ?? info.recordCount ?? 0;
      if (name.trim() && count > 0) {
        out[name.trim()] = count;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(request, env);
  if ('error' in auth) return auth.error;

  const [dbResult, pineconeNamespaces] = await Promise.all([
    env.ADMIN_DB!.prepare('SELECT * FROM albums ORDER BY id DESC').all<AlbumRow>(),
    fetchPineconeNamespaces(env),
  ]);

  const rows = dbResult.results || [];
  const knownNames = new Set(rows.map((r) => r.album_name));

  // Đồng bộ tự động các namespace đã tồn tại trên Pinecone (VD: album đã quét trước khi có D1)
  const missingNamespaces = Object.entries(pineconeNamespaces).filter(
    ([name]) => !knownNames.has(name)
  );

  for (const [nsName, faceCount] of missingNamespaces) {
    try {
      const inserted = await env.ADMIN_DB!.prepare(
        `INSERT OR IGNORE INTO albums
          (album_name, drive_folder_id, drive_url, status, indexed_faces, created_by, completed_at)
         VALUES (?, '', '', 'done', ?, 'system-sync', datetime('now'))
         RETURNING *`
      )
        .bind(nsName, faceCount)
        .first<AlbumRow>();
      if (inserted) {
        rows.unshift(inserted);
      }
    } catch {
      // Bỏ qua nếu race condition
    }
  }

  // Gắn số vector thực tế hiện có trên Pinecone vào mỗi album
  const enriched = rows.map((row) => ({
    ...row,
    pinecone_faces: pineconeNamespaces[row.album_name] ?? 0,
  }));

  return jsonResponse({ albums: enriched });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(request, env);
  if ('error' in auth) return auth.error;

  const modalWebhookUrl = env.MODAL_INDEX_WEBHOOK_URL?.trim();
  if (!modalWebhookUrl) {
    return jsonResponse(
      {
        error:
          'Chưa cấu hình MODAL_INDEX_WEBHOOK_URL trên Cloudflare Pages nên chưa thể kích hoạt quét tự động.',
        code: 'MISSING_MODAL_WEBHOOK',
      },
      503
    );
  }

  const pineconeHost = env.PINECONE_INDEX_HOST
    ? normalizeBaseUrl(env.PINECONE_INDEX_HOST)
    : '';
  const pineconeApiKey = env.PINECONE_API_KEY?.trim() || '';
  if (!pineconeHost || !pineconeApiKey) {
    return jsonResponse({ error: 'Thiếu cấu hình Pinecone trên Cloudflare Pages.' }, 500);
  }

  let body: { drive_url?: string; album_name?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Dữ liệu JSON không hợp lệ.' }, 400);
  }

  const driveUrlRaw = (body.drive_url || '').trim();
  const folderId = extractDriveFolderId(driveUrlRaw);
  if (!folderId) {
    return jsonResponse(
      {
        error:
          'Link Google Drive không hợp lệ. Hãy dán link thư mục dạng https://drive.google.com/drive/folders/...',
      },
      400
    );
  }

  const canonicalDriveUrl = `https://drive.google.com/drive/folders/${folderId}`;
  const customAlbumName = (body.album_name || '').trim();
  const initialAlbumName = customAlbumName || `Drive-${folderId.slice(0, 8)}`;

  // Kiểm tra xem album đã tồn tại chưa (theo folder_id hoặc album_name)
  let album = await env.ADMIN_DB!.prepare(
    'SELECT * FROM albums WHERE drive_folder_id = ? OR album_name = ?'
  )
    .bind(folderId, initialAlbumName)
    .first<AlbumRow>();

  let skipFileIds: string[] = [];

  if (album) {
    if (album.status === 'indexing' || album.status === 'queued') {
      return jsonResponse(
        { error: `Album "${album.album_name}" đang trong quá trình quét, vui lòng chờ hoàn tất.` },
        409
      );
    }

    // Lấy danh sách file đã quét trước đó để quét bổ sung
    const prevFiles = await env.ADMIN_DB!.prepare(
      'SELECT drive_file_id FROM indexed_files WHERE album_id = ?'
    )
      .bind(album.id)
      .all<{ drive_file_id: string }>();
    skipFileIds = (prevFiles.results || []).map((r) => r.drive_file_id);

    const updated = await env.ADMIN_DB!.prepare(
      `UPDATE albums
       SET status = 'queued',
           drive_folder_id = ?,
           drive_url = ?,
           error_message = NULL,
           updated_at = datetime('now')
       WHERE id = ?
       RETURNING *`
    )
      .bind(folderId, canonicalDriveUrl, album.id)
      .first<AlbumRow>();
    if (updated) album = updated;
  } else {
    album = await env.ADMIN_DB!.prepare(
      `INSERT INTO albums (album_name, drive_folder_id, drive_url, status, created_by)
       VALUES (?, ?, ?, 'queued', ?)
       RETURNING *`
    )
      .bind(initialAlbumName, folderId, canonicalDriveUrl, auth.user.username)
      .first<AlbumRow>();
  }

  if (!album) {
    return jsonResponse({ error: 'Không thể lưu thông tin album vào D1.' }, 500);
  }

  const origin = resolveCallbackOrigin(request, env);
  const callbackUrl = `${origin}/api/admin/webhook/progress`;
  const webhookSecret = getWebhookSecret(env);

  try {
    const triggerRes = await fetch(modalWebhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Secret': webhookSecret,
      },
      body: JSON.stringify({
        album_id: album.id,
        album_name: customAlbumName || album.album_name,
        auto_resolve_name: !customAlbumName && album.album_name.startsWith('Drive-'),
        drive_folder_id: folderId,
        skip_file_ids: skipFileIds,
        pinecone_host: pineconeHost,
        pinecone_api_key: pineconeApiKey,
        google_drive_api_key: env.GOOGLE_DRIVE_API_KEY?.trim() || '',
        callback_url: callbackUrl,
      }),
    });

    if (!triggerRes.ok) {
      const errText = await triggerRes.text().catch(() => '');
      const msg = `Modal Indexer trả về lỗi ${triggerRes.status}: ${errText.slice(0, 200)}`;
      await env.ADMIN_DB!.prepare(
        `UPDATE albums SET status = 'error', error_message = ?, updated_at = datetime('now') WHERE id = ?`
      )
        .bind(msg, album.id)
        .run();
      return jsonResponse({ error: msg }, 502);
    }
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Không thể kết nối tới Modal Background Indexer.';
    await env.ADMIN_DB!.prepare(
      `UPDATE albums SET status = 'error', error_message = ?, updated_at = datetime('now') WHERE id = ?`
    )
      .bind(msg, album.id)
      .run();
    return jsonResponse({ error: msg }, 502);
  }

  return jsonResponse({ ok: true, album, skipped_existing: skipFileIds.length }, 202);
};
