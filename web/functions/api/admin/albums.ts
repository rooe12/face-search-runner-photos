import {
  Env,
  errorResponse,
  jsonResponse,
  parseJsonBody,
  resolveCallbackOrigin,
} from '../../types';
import {
  AlbumApprovalStatus,
  AlbumVisibility,
  PrivateAlbumScope,
  TIER_POLICIES,
  addDaysIsoVn,
  extractMultipleDriveFolderIds,
  generateAccessToken,
  getAlbumCollaborators,
  getAppSettings,
  isDateExpired,
  normalizeAccountNo,
  normalizeApprovalStatus,
  normalizeBankCode,
  normalizeCoverInput,
  normalizeDonateAccountName,
  normalizeDonateMessage,
  normalizeEventDate,
  normalizePrivateScope,
  normalizeVisibility,
  normalizeWatermarkOpacity,
  normalizeWatermarkPosition,
  normalizeWatermarkScale,
  recomputeAlbumAggregate,
  recordAuditLog,
  resolveEffectiveTier,
  resolvePublicCoverUrl,
  resolvePublicWatermarkUrl,
} from '../../lib/db';
import { requireAdmin } from '../../lib/auth';
import { canManageAlbum, isAdminOrOwner } from '../../lib/access';
import { fetchPineconeStats, getPineconeConfig } from '../../lib/pinecone';
import { triggerModalIndexSource } from '../../lib/indexer';

const MAX_LINKS_PER_SUBMIT = 15;
const PINECONE_FREE_ESTIMATED_CAPACITY = 350_000; // 2GB Free Starter (~350k vector 512d + metadata)

interface AlbumRow {
  id: number;
  album_name: string;
  display_name?: string;
  event_date?: string;
  is_pinned?: number;
  cover_ref?: string;
  watermark_enabled?: number;
  watermark_ref?: string;
  watermark_position?: string;
  watermark_opacity?: number;
  watermark_scale?: number;
  donate_enabled?: number;
  donate_bank_code?: string;
  donate_account_no?: string;
  donate_account_name?: string;
  donate_message?: string;
  approval_status?: string;
  expires_at?: string;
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

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(request, env);
  if ('error' in auth) return auth.error;

  const [dbAlbums, dbSources, bibCounts, dbCollaborators, pcStats] = await Promise.all([
    env.ADMIN_DB!.prepare(
      `SELECT id, album_name, display_name, event_date, is_pinned,
              CASE WHEN cover_image LIKE 'data:%' THEN '__inline__' ELSE cover_image END AS cover_ref,
              watermark_enabled,
              CASE WHEN watermark_image LIKE 'data:%' THEN '__inline__' ELSE watermark_image END AS watermark_ref,
              watermark_position, watermark_opacity, watermark_scale,
              donate_enabled, donate_bank_code, donate_account_no, donate_account_name, donate_message,
              approval_status, expires_at,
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
    env.ADMIN_DB!.prepare(
      'SELECT album_id, username FROM album_collaborators ORDER BY username ASC'
    )
      .all<{ album_id: number; username: string }>()
      .catch(() => ({ results: [] as Array<{ album_id: number; username: string }> })),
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
                   '' AS cover_ref,
                   watermark_enabled, '' AS watermark_ref,
                   watermark_position, watermark_opacity, watermark_scale,
                   donate_enabled, donate_bank_code, donate_account_no, donate_account_name, donate_message,
                   approval_status, expires_at,
                   drive_folder_id, drive_url, status,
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

  const collabByAlbum = new Map<number, string[]>();
  for (const c of dbCollaborators.results || []) {
    const uname = (c.username || '').trim().toLowerCase();
    if (!uname) continue;
    const list = collabByAlbum.get(c.album_id) || [];
    list.push(uname);
    collabByAlbum.set(c.album_id, list);
  }

  const bibCountByAlbum = new Map<number, number>();
  let totalBibs = 0;
  for (const b of bibCounts.results || []) {
    bibCountByAlbum.set(b.album_id, b.cnt || 0);
    totalBibs += b.cnt || 0;
  }

  // Mô hình B: Chỉ hiển thị giải do chính mình tạo hoặc được mời cộng tác (Super Admin thấy tất cả)
  const visibleRows = rows.filter((row) =>
    canManageAlbum({ created_by: row.created_by, collaborators: collabByAlbum.get(row.id) || [] }, auth.user)
  );

  const enriched = visibleRows.map((row) => {
    const { cover_ref, watermark_ref, ...rest } = row;
    const ownerOrAdmin = isAdminOrOwner(row, auth.user);
    const collaborators = collabByAlbum.get(row.id) || [];
    const effKey = ownerOrAdmin ? row.access_token || '' : '';
    const expiresAt = (row.expires_at || '').trim();
    return {
      ...rest,
      display_name: (row.display_name || '').trim(),
      event_date: (row.event_date || '').trim(),
      is_pinned: Boolean(row.is_pinned),
      cover_image_url: resolvePublicCoverUrl(
        row.id,
        cover_ref || '',
        row.updated_at,
        effKey
      ),
      watermark_enabled: Boolean(row.watermark_enabled),
      watermark_image_url: resolvePublicWatermarkUrl(
        row.id,
        watermark_ref || '',
        row.updated_at,
        effKey
      ),
      watermark_position: normalizeWatermarkPosition(row.watermark_position),
      watermark_opacity: normalizeWatermarkOpacity(row.watermark_opacity),
      watermark_scale: normalizeWatermarkScale(row.watermark_scale),
      donate_enabled: Boolean(row.donate_enabled),
      donate_bank_code: normalizeBankCode(row.donate_bank_code),
      donate_account_no: normalizeAccountNo(row.donate_account_no),
      donate_account_name: normalizeDonateAccountName(row.donate_account_name),
      donate_message: normalizeDonateMessage(row.donate_message),
      approval_status: normalizeApprovalStatus(row.approval_status) as AlbumApprovalStatus,
      expires_at: expiresAt,
      is_expired: isDateExpired(expiresAt),
      visibility: normalizeVisibility(row.visibility) as AlbumVisibility,
      access_token: ownerOrAdmin ? row.access_token || '' : '',
      access_passcode: ownerOrAdmin ? row.access_passcode || '' : '',
      private_scope: normalizePrivateScope(row.private_scope) as PrivateAlbumScope,
      pinecone_faces: pineconeNamespaces[row.album_name] ?? 0,
      bib_count: bibCountByAlbum.get(row.id) ?? 0,
      sources: sourcesByAlbum.get(row.id) || [],
      collaborators,
      is_owner: ownerOrAdmin,
    };
  });

  const usagePercent = Math.min(
    100,
    Math.round((pcStats.totalVectors / PINECONE_FREE_ESTIMATED_CAPACITY) * 1000) / 10
  );

  return jsonResponse({
    albums: enriched,
    ...(auth.user.role === 'super_admin'
      ? {
          pinecone_quota: {
            total_vectors: pcStats.totalVectors,
            estimated_capacity: PINECONE_FREE_ESTIMATED_CAPACITY,
            usage_percent: usagePercent,
            total_bibs: totalBibs,
          },
        }
      : {}),
  });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(request, env);
  if ('error' in auth) return auth.error;

  const modalWebhookUrl = env.MODAL_INDEX_WEBHOOK_URL?.trim();
  if (!modalWebhookUrl) {
    return errorResponse(
      'Chưa cấu hình MODAL_INDEX_WEBHOOK_URL trên Cloudflare Pages nên chưa thể kích hoạt quét tự động.',
      503,
      'MISSING_MODAL_WEBHOOK'
    );
  }

  const { host: pineconeHost, apiKey: pineconeApiKey } = getPineconeConfig(env);
  if (!pineconeHost || !pineconeApiKey) {
    return errorResponse('Thiếu cấu hình Pinecone trên Cloudflare Pages.', 500, 'MISSING_ENV');
  }

  const parsed = await parseJsonBody<{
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
  }>(request);
  if ('error' in parsed) return parsed.error;
  const body = parsed.data;

  const rawLinks = body.drive_urls ?? body.drive_url ?? '';
  const folderIds = extractMultipleDriveFolderIds(rawLinks);

  if (folderIds.length === 0) {
    return errorResponse(
      'Không tìm thấy link thư mục Google Drive hợp lệ. Hãy dán link dạng https://drive.google.com/drive/folders/... (có thể dán nhiều dòng).',
      400
    );
  }

  if (folderIds.length > MAX_LINKS_PER_SUBMIT) {
    return errorResponse(
      `Mỗi lần nạp tối đa ${MAX_LINKS_PER_SUBMIT} link Google Drive cùng lúc (bạn đang dán ${folderIds.length} link).`,
      400
    );
  }

  const coverCheck = normalizeCoverInput(body.cover_image);
  if (!coverCheck.ok) {
    return errorResponse(coverCheck.error, 400);
  }
  const normalizedCover = coverCheck.value;

  const appSettings = await getAppSettings(env.ADMIN_DB);

  // 1. Tìm hoặc tạo Giải chạy (album) cha
  let album: AlbumRow | null = null;
  const customAlbumName = (body.album_name || '').trim().slice(0, 120);
  const customEventDate = normalizeEventDate(body.event_date);
  const customIsPinned = body.is_pinned ? 1 : 0;
  const customSourceLabel = (body.source_label || '').trim().slice(0, 120);
  const requestedVisibility = normalizeVisibility(body.visibility);
  const requestedPasscode = (body.access_passcode || '').trim().slice(0, 40);
  const requestedPrivateScope = normalizePrivateScope(body.private_scope);

  if (body.album_id && Number.isInteger(Number(body.album_id))) {
    album = await env.ADMIN_DB!.prepare('SELECT * FROM albums WHERE id = ?')
      .bind(Number(body.album_id))
      .first<AlbumRow>();
    if (!album) {
      return errorResponse('Không tìm thấy giải chạy đã chọn.', 404);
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

  // Kiểm tra quyền quản lý đồng nhất cho MỌI nhánh tìm thấy album sẵn có
  if (album) {
    const albumCollabs = await getAlbumCollaborators(env.ADMIN_DB, album.id);
    if (!canManageAlbum({ created_by: album.created_by, collaborators: albumCollabs }, auth.user)) {
      if (!body.album_id) {
        return errorResponse(
          'Tên giải (hoặc thư mục Drive) này đã tồn tại trên hệ thống. Vui lòng đặt tên khác (ví dụ thêm ngày hoặc tên CLB) hoặc nhờ chủ giải mời bạn làm cộng tác viên.',
          409,
          'ALBUM_NAME_TAKEN'
        );
      }
      return errorResponse(
        'Bạn không có quyền thêm link vào giải chạy này (chỉ chủ giải hoặc cộng tác viên được mời).',
        403,
        'FORBIDDEN'
      );
    }
  }

  const effectiveTier = resolveEffectiveTier(auth.user.tier, auth.user.expires_at, auth.user.role);
  const tierPolicy = TIER_POLICIES[effectiveTier];

  // Kiểm tra hạn mức số ảnh/giải theo hạng NAG khi chế độ Phân hạng đang BẬT
  if (
    album &&
    appSettings.enable_tiers &&
    auth.user.role !== 'super_admin' &&
    tierPolicy.maxPhotosPerAlbum !== null
  ) {
    const currentCount = Math.max(album.total_photos || 0, album.indexed_photos || 0);
    if (currentCount >= tierPolicy.maxPhotosPerAlbum) {
      return errorResponse(
        `Giải này đã đạt giới hạn ${tierPolicy.maxPhotosPerAlbum.toLocaleString('vi-VN')} ảnh của hạng ${tierPolicy.label}. Hãy liên hệ Super Admin để nâng hạng (Pro/Event).`,
        403,
        'TIER_PHOTO_LIMIT'
      );
    }
  }

  const isNewAlbum = !album;
  let autoResolveAlbumName = false;
  if (!album) {
    const initialName = customAlbumName || `Drive-${folderIds[0].slice(0, 8)}`;
    autoResolveAlbumName = !customAlbumName;
    const accessToken = requestedVisibility === 'unlisted' ? generateAccessToken(24) : '';
    const savedPasscode = requestedVisibility === 'unlisted' ? requestedPasscode : '';
    const approvalStatus: AlbumApprovalStatus =
      appSettings.require_approval && auth.user.role !== 'super_admin' ? 'pending' : 'active';
    const finalIsPinned =
      customIsPinned || (appSettings.enable_tiers && tierPolicy.autoPin) ? 1 : 0;
    const albumExpiresAt = addDaysIsoVn(tierPolicy.retentionDays);

    album = await env.ADMIN_DB!.prepare(
      `INSERT INTO albums
        (album_name, display_name, event_date, is_pinned, cover_image, drive_folder_id, drive_url, status, created_by,
         visibility, access_token, access_passcode, private_scope, approval_status, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?, ?)
       RETURNING *`
    )
      .bind(
        initialName,
        customAlbumName,
        customEventDate,
        finalIsPinned,
        normalizedCover,
        folderIds[0],
        `https://drive.google.com/drive/folders/${folderIds[0]}`,
        auth.user.username,
        requestedVisibility,
        accessToken,
        savedPasscode,
        requestedPrivateScope,
        approvalStatus,
        albumExpiresAt
      )
      .first<AlbumRow>();
  } else if (normalizedCover && isAdminOrOwner(album, auth.user)) {
    await env.ADMIN_DB!.prepare(
      `UPDATE albums SET cover_image = ?, updated_at = datetime('now') WHERE id = ?`
    )
      .bind(normalizedCover, album.id)
      .run();
  }

  if (!album) {
    return errorResponse('Không thể khởi tạo bản ghi giải chạy trong D1.', 500);
  }

  const prevFiles = await env.ADMIN_DB!.prepare(
    'SELECT drive_file_id FROM indexed_files WHERE album_id = ?'
  )
    .bind(album.id)
    .all<{ drive_file_id: string }>();
  const skipFileIds = (prevFiles.results || []).map((r) => r.drive_file_id);

  const origin = resolveCallbackOrigin(request, env);
  const callbackUrl = `${origin}/api/admin/webhook/progress`;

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

    const result = await triggerModalIndexSource(env, modalWebhookUrl, {
      albumId: album.id,
      sourceId: source.id,
      albumName: album.album_name,
      sourceLabel: shouldAutoResolveLabel ? '' : labelForSource,
      autoResolveName: autoResolveAlbumName && i === 0,
      autoResolveSourceLabel: shouldAutoResolveLabel,
      enableBibOcr: appSettings.enable_bib_search,
      driveFolderId: folderId,
      skipFileIds,
      callbackUrl,
    });

    if (result.ok) {
      triggeredCount++;
    } else {
      failedSources.push(result.error);
    }
  }

  await recomputeAlbumAggregate(env.ADMIN_DB!, album.id);

  if (triggeredCount === 0 && failedSources.length > 0) {
    return errorResponse(failedSources[0], 502);
  }
  if (triggeredCount === 0 && skippedBusyCount > 0) {
    return errorResponse(
      'Các link Google Drive này đều đang trong quá trình quét, vui lòng chờ.',
      409
    );
  }

  await recordAuditLog(env.ADMIN_DB, {
    actorUsername: auth.user.username,
    actorRole: auth.user.role,
    action: isNewAlbum ? 'album.create' : 'source.add',
    targetType: isNewAlbum ? 'album' : 'source',
    targetId: album.id,
    targetLabel: album.display_name || album.album_name,
    details: `${isNewAlbum ? 'Tạo giải mới & nạp' : 'Thêm'} ${triggeredCount} nguồn Drive (${folderIds.join(', ')})`,
  });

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
