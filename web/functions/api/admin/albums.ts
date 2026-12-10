import {
  Env,
  PINECONE_API_VERSION,
  jsonResponse,
  normalizeBaseUrl,
  resolveCallbackOrigin,
} from '../../types';
import {
  AlbumVisibility,
  PrivateAlbumScope,
  extractMultipleDriveFolderIds,
  generateAccessToken,
  getAppSettings,
  normalizeCoverInput,
  normalizePrivateScope,
  normalizeVisibility,
  recomputeAlbumAggregate,
  resolvePublicCoverUrl,
} from '../../lib/db';
import { getWebhookSecret, requireAdmin } from '../../lib/auth';

const MAX_LINKS_PER_SUBMIT = 15;
const PINECONE_FREE_ESTIMATED_CAPACITY = 350_000; // 2GB Free Starter (~350k vector 512d + metadata)

interface AlbumRow {
  id: number;
  album_name: string;
  display_name?: string;
  event_date?: string;
  is_pinned?: number;
  cover_ref?: string;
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
  totalVectorCount?: number;
}

async function fetchPineconeStats(
  env: Env
): Promise<{ namespaces: Record<string, number>; totalVectors: number }> {
  const host = env.PINECONE_INDEX_HOST ? normalizeBaseUrl(env.PINECONE_INDEX_HOST) : '';
  const apiKey = env.PINECONE_API_KEY?.trim() || '';
  if (!host || !apiKey) return { namespaces: {}, totalVectors: 0 };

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
    if (!res.ok) return { namespaces: {}, totalVectors: 0 };
    const data = (await res.json()) as PineconeStatsResponse;
    const out: Record<string, number> = {};
    let sum = 0;
    for (const [name, info] of Object.entries(data.namespaces ?? {})) {
      const count = info.vectorCount ?? info.recordCount ?? 0;
      if (name.trim() && count > 0) {
        out[name.trim()] = count;
        sum += count;
      }
    }
    return {
      namespaces: out,
      totalVectors: typeof data.totalVectorCount === 'number' ? data.totalVectorCount : sum,
    };
  } catch {
    return { namespaces: {}, totalVectors: 0 };
  }
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(request, env);
  if ('error' in auth) return auth.error;

  const [dbAlbums, dbSources, bibCounts, pcStats] = await Promise.all([
    env.ADMIN_DB!.prepare(
      `SELECT id, album_name, display_name, event_date, is_pinned,
              CASE WHEN cover_image LIKE 'data:%' THEN '__inline__' ELSE cover_image END AS cover_ref,
              drive_folder_id, drive_url, status,
              total_photos, processed_photos, indexed_photos, indexed_faces,
              no_face_photos, error_count, error_message,
              created_by, created_at, updated_at, completed_at,
              visibility, access_token, access_passcode, private_scope
       FROM albums
       ORDER BY is_pinned DESC, event_date DESC, id DESC`
    ).all<AlbumRow>(),
    env.ADMIN_DB!.prepare('SELECT * FROM album_sources ORDER BY id ASC').all<AlbumSourceRow>(),
    env.ADMIN_DB!.prepare(
      'SELECT album_id, COUNT(*) as cnt FROM photo_bibs GROUP BY album_id'
    )
      .all<{ album_id: number; cnt: number }>()
      .catch(() => ({ results: [] as Array<{ album_id: number; cnt: number }> })),
    fetchPineconeStats(env),
  ]);

  const pineconeNamespaces = pcStats.namespaces;
  const rows = dbAlbums.results || [];
  const allSources = dbSources.results || [];
  const knownNames = new Set(rows.map((r) => r.album_name));

  // Đồng bộ tự động các namespace đã tồn tại trên Pinecone
  const missingNamespaces = Object.entries(pineconeNamespaces).filter(
    ([name]) => !knownNames.has(name)
  );

  for (const [nsName, faceCount] of missingNamespaces) {
    try {
      const inserted = await env.ADMIN_DB!.prepare(
        `INSERT OR IGNORE INTO albums
          (album_name, drive_folder_id, drive_url, status, indexed_faces, created_by, completed_at)
         VALUES (?, '', '', 'done', ?, 'system-sync', datetime('now'))
         RETURNING id, album_name, display_name, event_date, is_pinned,
                   '' AS cover_ref, drive_folder_id, drive_url, status,
                   total_photos, processed_photos, indexed_photos, indexed_faces,
                   no_face_photos, error_count, error_message,
                   created_by, created_at, updated_at, completed_at,
                   visibility, access_token, access_passcode, private_scope`
      )
        .bind(nsName, faceCount)
        .first<AlbumRow>();
      if (inserted) {
        rows.unshift(inserted);
      }
    } catch {
      // Bỏ qua nếu trùng
    }
  }

  const sourcesByAlbum = new Map<number, AlbumSourceRow[]>();
  for (const src of allSources) {
    const list = sourcesByAlbum.get(src.album_id) || [];
    list.push(src);
    sourcesByAlbum.set(src.album_id, list);
  }

  const bibCountByAlbum = new Map<number, number>();
  let totalBibs = 0;
  for (const b of bibCounts.results || []) {
    bibCountByAlbum.set(b.album_id, b.cnt || 0);
    totalBibs += b.cnt || 0;
  }

  // Nếu tài khoản là photographer, ẩn các giải riêng tư (owner_only) của người khác
  const visibleRows = rows.filter((row) => {
    const vis = normalizeVisibility(row.visibility);
    const scope = normalizePrivateScope(row.private_scope);
    if (
      vis === 'private' &&
      scope === 'owner_only' &&
      auth.user.role !== 'super_admin' &&
      row.created_by !== auth.user.username
    ) {
      return false;
    }
    return true;
  });

  const enriched = visibleRows.map((row) => {
    const { cover_ref, ...rest } = row;
    return {
      ...rest,
      display_name: (row.display_name || '').trim(),
      event_date: (row.event_date || '').trim(),
      is_pinned: Boolean(row.is_pinned),
      cover_image_url: resolvePublicCoverUrl(row.id, cover_ref || '', row.updated_at, row.access_token || ''),
      visibility: normalizeVisibility(row.visibility) as AlbumVisibility,
      access_token: row.access_token || '',
      access_passcode: row.access_passcode || '',
      private_scope: normalizePrivateScope(row.private_scope) as PrivateAlbumScope,
      pinecone_faces: pineconeNamespaces[row.album_name] ?? 0,
      bib_count: bibCountByAlbum.get(row.id) ?? 0,
      sources: sourcesByAlbum.get(row.id) || [],
    };
  });

  const usagePercent = Math.min(
    100,
    Math.round((pcStats.totalVectors / PINECONE_FREE_ESTIMATED_CAPACITY) * 1000) / 10
  );

  return jsonResponse({
    albums: enriched,
    pinecone_quota: {
      total_vectors: pcStats.totalVectors,
      estimated_capacity: PINECONE_FREE_ESTIMATED_CAPACITY,
      usage_percent: usagePercent,
      total_bibs: totalBibs,
    },
  });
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

  let body: {
    album_id?: number;
    album_name?: string;
    event_date?: string;
    is_pinned?: boolean;
    cover_image?: string;
    drive_url?: string;
    drive_urls?: string | string[];
    source_label?: string;
    visibility?: AlbumVisibility;
    access_passcode?: string;
    private_scope?: PrivateAlbumScope;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Dữ liệu JSON không hợp lệ.' }, 400);
  }

  const rawLinks = body.drive_urls ?? body.drive_url ?? '';
  const folderIds = extractMultipleDriveFolderIds(rawLinks);

  if (folderIds.length === 0) {
    return jsonResponse(
      {
        error:
          'Không tìm thấy link thư mục Google Drive hợp lệ. Hãy dán link dạng https://drive.google.com/drive/folders/... (có thể dán nhiều dòng).',
      },
      400
    );
  }

  if (folderIds.length > MAX_LINKS_PER_SUBMIT) {
    return jsonResponse(
      {
        error: `Mỗi lần nạp tối đa ${MAX_LINKS_PER_SUBMIT} link Google Drive cùng lúc (bạn đang dán ${folderIds.length} link).`,
      },
      400
    );
  }

  const coverCheck = normalizeCoverInput(body.cover_image);
  if (!coverCheck.ok) {
    return jsonResponse({ error: coverCheck.error }, 400);
  }
  const normalizedCover = coverCheck.value;

  const appSettings = await getAppSettings(env.ADMIN_DB);

  // 1. Tìm hoặc tạo Giải chạy (album) cha
  let album: AlbumRow | null = null;
  const customAlbumName = (body.album_name || '').trim();
  const customEventDate = (body.event_date || '').trim().slice(0, 10);
  const customIsPinned = body.is_pinned ? 1 : 0;
  const customSourceLabel = (body.source_label || '').trim();
  const requestedVisibility = normalizeVisibility(body.visibility);
  const requestedPasscode = (body.access_passcode || '').trim().slice(0, 40);
  const requestedPrivateScope = normalizePrivateScope(body.private_scope);

  if (body.album_id && Number.isInteger(Number(body.album_id))) {
    album = await env.ADMIN_DB!.prepare('SELECT * FROM albums WHERE id = ?')
      .bind(Number(body.album_id))
      .first<AlbumRow>();
    if (!album) {
      return jsonResponse({ error: 'Không tìm thấy giải chạy đã chọn.' }, 404);
    }
    if (
      normalizeVisibility(album.visibility) === 'private' &&
      normalizePrivateScope(album.private_scope) === 'owner_only' &&
      auth.user.role !== 'super_admin' &&
      album.created_by !== auth.user.username
    ) {
      return jsonResponse({ error: 'Bạn không có quyền thêm link vào giải riêng tư này.' }, 403);
    }
  } else if (customAlbumName) {
    album = await env.ADMIN_DB!.prepare('SELECT * FROM albums WHERE album_name = ?')
      .bind(customAlbumName)
      .first<AlbumRow>();
  } else if (folderIds.length === 1) {
    const existingSrc = await env.ADMIN_DB!.prepare(
      'SELECT album_id FROM album_sources WHERE drive_folder_id = ? LIMIT 1'
    )
      .bind(folderIds[0])
      .first<{ album_id: number }>();
    if (existingSrc) {
      album = await env.ADMIN_DB!.prepare('SELECT * FROM albums WHERE id = ?')
        .bind(existingSrc.album_id)
        .first<AlbumRow>();
    }
  }

  let autoResolveAlbumName = false;
  if (!album) {
    const initialName = customAlbumName || `Drive-${folderIds[0].slice(0, 8)}`;
    autoResolveAlbumName = !customAlbumName;
    const accessToken = requestedVisibility === 'unlisted' ? generateAccessToken(24) : '';
    const savedPasscode = requestedVisibility === 'unlisted' ? requestedPasscode : '';

    album = await env.ADMIN_DB!.prepare(
      `INSERT INTO albums
        (album_name, display_name, event_date, is_pinned, cover_image, drive_folder_id, drive_url, status, created_by,
         visibility, access_token, access_passcode, private_scope)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?)
       RETURNING *`
    )
      .bind(
        initialName,
        customAlbumName,
        customEventDate,
        customIsPinned,
        normalizedCover,
        folderIds[0],
        `https://drive.google.com/drive/folders/${folderIds[0]}`,
        auth.user.username,
        requestedVisibility,
        accessToken,
        savedPasscode,
        requestedPrivateScope
      )
      .first<AlbumRow>();
  } else if (normalizedCover) {
    await env.ADMIN_DB!.prepare(
      `UPDATE albums SET cover_image = ?, updated_at = datetime('now') WHERE id = ?`
    )
      .bind(normalizedCover, album.id)
      .run();
  }

  if (!album) {
    return jsonResponse({ error: 'Không thể khởi tạo bản ghi giải chạy trong D1.' }, 500);
  }

  // Lấy toàn bộ file đã quét của giải này để tránh quét trùng ảnh giữa các link/lần chạy
  const prevFiles = await env.ADMIN_DB!.prepare(
    'SELECT drive_file_id FROM indexed_files WHERE album_id = ?'
  )
    .bind(album.id)
    .all<{ drive_file_id: string }>();
  const skipFileIds = (prevFiles.results || []).map((r) => r.drive_file_id);

  const origin = resolveCallbackOrigin(request, env);
  const callbackUrl = `${origin}/api/admin/webhook/progress`;
  const webhookSecret = getWebhookSecret(env);

  let triggeredCount = 0;
  let skippedBusyCount = 0;
  const failedSources: string[] = [];

  for (let i = 0; i < folderIds.length; i++) {
    const folderId = folderIds[i];
    const canonicalUrl = `https://drive.google.com/drive/folders/${folderId}`;

    let source = await env.ADMIN_DB!.prepare(
      'SELECT * FROM album_sources WHERE album_id = ? AND drive_folder_id = ?'
    )
      .bind(album.id, folderId)
      .first<AlbumSourceRow>();

    if (source && (source.status === 'queued' || source.status === 'indexing')) {
      skippedBusyCount++;
      continue;
    }

    const labelForSource =
      folderIds.length === 1 && customSourceLabel
        ? customSourceLabel
        : source?.source_label || `Nguồn Drive #${i + 1}`;
    const shouldAutoResolveLabel = !(folderIds.length === 1 && customSourceLabel);

    if (source) {
      source = await env.ADMIN_DB!.prepare(
        `UPDATE album_sources
         SET status = 'queued',
             source_label = ?,
             error_message = NULL,
             updated_at = datetime('now')
         WHERE id = ?
         RETURNING *`
      )
        .bind(labelForSource, source.id)
        .first<AlbumSourceRow>();
    } else {
      source = await env.ADMIN_DB!.prepare(
        `INSERT INTO album_sources (album_id, source_label, drive_folder_id, drive_url, status, created_by)
         VALUES (?, ?, ?, ?, 'queued', ?)
         RETURNING *`
      )
        .bind(album.id, labelForSource, folderId, canonicalUrl, auth.user.username)
        .first<AlbumSourceRow>();
    }

    if (!source) continue;

    try {
      const triggerRes = await fetch(modalWebhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Webhook-Secret': webhookSecret,
        },
        body: JSON.stringify({
          album_id: album.id,
          source_id: source.id,
          album_name: album.album_name,
          source_label: shouldAutoResolveLabel ? '' : labelForSource,
          auto_resolve_name: autoResolveAlbumName && i === 0,
          auto_resolve_source_label: shouldAutoResolveLabel,
          enable_bib_ocr: appSettings.enable_bib_search,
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
        const msg = `Modal lỗi ${triggerRes.status}: ${errText.slice(0, 180)}`;
        await env.ADMIN_DB!.prepare(
          `UPDATE album_sources SET status = 'error', error_message = ?, updated_at = datetime('now') WHERE id = ?`
        )
          .bind(msg, source.id)
          .run();
        failedSources.push(msg);
      } else {
        triggeredCount++;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi kết nối Modal Indexer.';
      await env.ADMIN_DB!.prepare(
        `UPDATE album_sources SET status = 'error', error_message = ?, updated_at = datetime('now') WHERE id = ?`
      )
        .bind(msg, source.id)
        .run();
      failedSources.push(msg);
    }
  }

  await recomputeAlbumAggregate(env.ADMIN_DB!, album.id);

  if (triggeredCount === 0 && failedSources.length > 0) {
    return jsonResponse({ error: failedSources[0] }, 502);
  }
  if (triggeredCount === 0 && skippedBusyCount > 0) {
    return jsonResponse(
      { error: 'Các link Google Drive này đều đang trong quá trình quét, vui lòng chờ.' },
      409
    );
  }

  return jsonResponse(
    {
      ok: true,
      album,
      triggered_sources: triggeredCount,
      skipped_busy: skippedBusyCount,
      skipped_existing: skipFileIds.length,
    },
    202
  );
};
