import {
  Env,
  errorResponse,
  jsonResponse,
  parseJsonBody,
  resolveCallbackOrigin,
} from '../../../types';
import {
  AlbumApprovalStatus,
  AlbumVisibility,
  PrivateAlbumScope,
  WatermarkPosition,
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
  normalizeWatermarkInput,
  normalizeWatermarkOpacity,
  normalizeWatermarkPosition,
  normalizeWatermarkScale,
  recomputeAlbumAggregate,
  recordAuditLog,
  resolvePublicCoverUrl,
  resolvePublicWatermarkUrl,
} from '../../../lib/db';
import { requireAdmin } from '../../../lib/auth';
import { canManageAlbum, isAdminOrOwner } from '../../../lib/access';
import {
  deletePineconeNamespace,
  deletePineconeVectors,
  getPineconeConfig,
} from '../../../lib/pinecone';
import { triggerModalIndexSource } from '../../../lib/indexer';

interface AlbumRow {
  id: number;
  album_name: string;
  display_name?: string;
  event_date?: string;
  is_pinned?: number;
  cover_image?: string;
  watermark_enabled?: number;
  watermark_image?: string;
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
  created_by?: string;
}

// PATCH /api/admin/albums/:id -> Cập nhật tên hiển thị, ngày chạy, ghim, ảnh bìa, watermark, donate, duyệt giải, hết hạn, chế độ hiển thị
export const onRequestPatch: PagesFunction<Env> = async ({ request, env, params }) => {
  const auth = await requireAdmin(request, env);
  if ('error' in auth) return auth.error;

  const albumId = Number(params.id);
  if (!Number.isInteger(albumId) || albumId <= 0) {
    return errorResponse('ID album không hợp lệ.', 400);
  }

  const album = await env.ADMIN_DB!.prepare('SELECT * FROM albums WHERE id = ?')
    .bind(albumId)
    .first<AlbumRow>();

  if (!album) {
    return errorResponse('Không tìm thấy giải chạy.', 404);
  }

  if (!isAdminOrOwner(album, auth.user)) {
    return errorResponse(
      'Chỉ Super Admin hoặc người tạo giải mới được thay đổi cài đặt giải chạy.',
      403,
      'FORBIDDEN'
    );
  }

  const parsed = await parseJsonBody<{
    display_name?: string;
    event_date?: string;
    is_pinned?: boolean;
    cover_image?: string;
    watermark_enabled?: boolean;
    watermark_image?: string;
    watermark_position?: WatermarkPosition;
    watermark_opacity?: number;
    watermark_scale?: number;
    donate_enabled?: boolean;
    donate_bank_code?: string;
    donate_account_no?: string;
    donate_account_name?: string;
    donate_message?: string;
    approval_status?: AlbumApprovalStatus;
    expires_at?: string;
    visibility?: AlbumVisibility;
    access_passcode?: string;
    private_scope?: PrivateAlbumScope;
    regenerate_token?: boolean;
    collaborators?: string[];
    created_by?: string;
  }>(request);
  if ('error' in parsed) return parsed.error;
  const body = parsed.data;

  let nextCreatedBy = (album.created_by || '').trim();
  if (
    auth.user.role === 'super_admin' &&
    typeof body.created_by === 'string' &&
    body.created_by.trim() !== '' &&
    body.created_by.trim().toLowerCase() !== nextCreatedBy.toLowerCase()
  ) {
    const requestedOwner = body.created_by.trim().toLowerCase();
    const targetOwner = await env.ADMIN_DB!.prepare(
      'SELECT username FROM users WHERE LOWER(username) = ? AND is_active = 1'
    )
      .bind(requestedOwner)
      .first<{ username: string }>();
    if (!targetOwner) {
      return errorResponse(
        `Không tìm thấy tài khoản chủ giải mới "@${requestedOwner}" đang hoạt động.`,
        400
      );
    }
    nextCreatedBy = targetOwner.username;
  }

  const nextDisplayName =
    body.display_name !== undefined
      ? String(body.display_name).trim().slice(0, 120)
      : (album.display_name || '').trim();

  const nextEventDate =
    body.event_date !== undefined
      ? normalizeEventDate(body.event_date)
      : (album.event_date || '').trim();

  const nextIsPinned =
    body.is_pinned !== undefined ? (body.is_pinned ? 1 : 0) : album.is_pinned ? 1 : 0;

  let nextCoverImage = album.cover_image || '';
  if (body.cover_image !== undefined) {
    const checked = normalizeCoverInput(body.cover_image);
    if (!checked.ok) {
      return errorResponse(checked.error, 400);
    }
    nextCoverImage = checked.value;
  }

  const nextWatermarkEnabled =
    body.watermark_enabled !== undefined
      ? body.watermark_enabled
        ? 1
        : 0
      : album.watermark_enabled
        ? 1
        : 0;

  let nextWatermarkImage = album.watermark_image || '';
  if (body.watermark_image !== undefined) {
    const checked = normalizeWatermarkInput(body.watermark_image);
    if (!checked.ok) {
      return errorResponse(checked.error, 400);
    }
    nextWatermarkImage = checked.value;
  }

  const nextWatermarkPosition =
    body.watermark_position !== undefined
      ? normalizeWatermarkPosition(body.watermark_position)
      : normalizeWatermarkPosition(album.watermark_position);

  const nextWatermarkOpacity =
    body.watermark_opacity !== undefined
      ? normalizeWatermarkOpacity(body.watermark_opacity)
      : normalizeWatermarkOpacity(album.watermark_opacity);

  const nextWatermarkScale =
    body.watermark_scale !== undefined
      ? normalizeWatermarkScale(body.watermark_scale)
      : normalizeWatermarkScale(album.watermark_scale);

  const nextDonateEnabled =
    body.donate_enabled !== undefined
      ? body.donate_enabled
        ? 1
        : 0
      : album.donate_enabled
        ? 1
        : 0;

  const nextDonateBankCode =
    body.donate_bank_code !== undefined
      ? normalizeBankCode(body.donate_bank_code)
      : normalizeBankCode(album.donate_bank_code);

  const nextDonateAccountNo =
    body.donate_account_no !== undefined
      ? normalizeAccountNo(body.donate_account_no)
      : normalizeAccountNo(album.donate_account_no);

  const nextDonateAccountName =
    body.donate_account_name !== undefined
      ? normalizeDonateAccountName(body.donate_account_name)
      : normalizeDonateAccountName(album.donate_account_name);

  const nextDonateMessage =
    body.donate_message !== undefined
      ? normalizeDonateMessage(body.donate_message)
      : normalizeDonateMessage(album.donate_message);

  const nextApprovalStatus: AlbumApprovalStatus =
    auth.user.role === 'super_admin' && body.approval_status !== undefined
      ? normalizeApprovalStatus(body.approval_status)
      : normalizeApprovalStatus(album.approval_status);

  const nextExpiresAt =
    auth.user.role === 'super_admin' && body.expires_at !== undefined
      ? normalizeEventDate(body.expires_at)
      : (album.expires_at || '').trim();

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
         watermark_enabled = ?,
         watermark_image = ?,
         watermark_position = ?,
         watermark_opacity = ?,
         watermark_scale = ?,
         donate_enabled = ?,
         donate_bank_code = ?,
         donate_account_no = ?,
         donate_account_name = ?,
         donate_message = ?,
         approval_status = ?,
         expires_at = ?,
         visibility = ?,
         access_token = ?,
         access_passcode = ?,
         private_scope = ?,
         created_by = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(
      nextDisplayName,
      nextEventDate,
      nextIsPinned,
      nextCoverImage,
      nextWatermarkEnabled,
      nextWatermarkImage,
      nextWatermarkPosition,
      nextWatermarkOpacity,
      nextWatermarkScale,
      nextDonateEnabled,
      nextDonateBankCode,
      nextDonateAccountNo,
      nextDonateAccountName,
      nextDonateMessage,
      nextApprovalStatus,
      nextExpiresAt,
      nextVisibility,
      nextToken,
      nextVisibility === 'unlisted' ? nextPasscode : '',
      nextPrivateScope,
      nextCreatedBy,
      album.id
    )
    .run();

  const ownerLower = nextCreatedBy.trim().toLowerCase();
  let savedCollaborators: string[] | undefined;
  if (Array.isArray(body.collaborators)) {
    const requestedSet = new Set(
      body.collaborators
        .filter((u): u is string => typeof u === 'string')
        .map((u) => u.trim().toLowerCase())
        .filter((u) => u.length >= 3 && u.length <= 32 && u !== ownerLower)
    );

    let validUsers: string[] = [];
    if (requestedSet.size > 0) {
      const { results } = await env.ADMIN_DB!.prepare(
        'SELECT username FROM users WHERE is_active = 1'
      ).all<{ username: string }>();
      const activeSet = new Set(
        (results || []).map((r) => (r.username || '').trim().toLowerCase())
      );
      validUsers = Array.from(requestedSet)
        .filter((u) => activeSet.has(u))
        .sort();
    }

    const stmts: D1PreparedStatement[] = [
      env.ADMIN_DB!.prepare('DELETE FROM album_collaborators WHERE album_id = ?').bind(album.id),
      ...validUsers.map((uname) =>
        env.ADMIN_DB!.prepare(
          `INSERT OR IGNORE INTO album_collaborators (album_id, username, added_by)
           VALUES (?, ?, ?)`
        ).bind(album.id, uname, auth.user.username)
      ),
    ];
    await env.ADMIN_DB!.batch(stmts);
    savedCollaborators = validUsers;
  } else {
    // Nếu đổi chủ giải mà không gửi mảng collaborators -> gỡ chủ giải mới khỏi danh sách cộng tác viên (nếu có)
    if (nextCreatedBy.toLowerCase() !== (album.created_by || '').trim().toLowerCase()) {
      await env.ADMIN_DB!.prepare(
        'DELETE FROM album_collaborators WHERE album_id = ? AND LOWER(username) = ?'
      )
        .bind(album.id, ownerLower)
        .run();
    }
    savedCollaborators = await getAlbumCollaborators(env.ADMIN_DB, album.id);
  }

  const changeNotes: string[] = [];
  if (nextApprovalStatus !== normalizeApprovalStatus(album.approval_status)) {
    changeNotes.push(`Trạng thái duyệt: ${nextApprovalStatus}`);
  }
  if (nextExpiresAt !== (album.expires_at || '').trim()) {
    changeNotes.push(nextExpiresAt ? `Ngày hết hạn: ${nextExpiresAt}` : 'Bỏ ngày hết hạn');
  }
  if (nextCreatedBy.toLowerCase() !== (album.created_by || '').trim().toLowerCase()) {
    changeNotes.push(`Chuyển chủ giải: @${album.created_by || 'system'} -> @${nextCreatedBy}`);
  }
  if (Array.isArray(body.collaborators)) {
    changeNotes.push(
      `Cộng tác viên (${savedCollaborators.length}): ${savedCollaborators.length > 0 ? savedCollaborators.map((c) => '@' + c).join(', ') : 'không có'}`
    );
  }
  if (body.visibility !== undefined && nextVisibility !== normalizeVisibility(album.visibility)) {
    changeNotes.push(`Hiển thị: ${nextVisibility}`);
  }
  if (body.regenerate_token) {
    changeNotes.push('Tạo lại link bí mật');
  }
  if (body.display_name !== undefined && nextDisplayName !== (album.display_name || '').trim()) {
    changeNotes.push(`Tên hiển thị: "${nextDisplayName || album.album_name}"`);
  }
  if (body.cover_image !== undefined) {
    changeNotes.push(nextCoverImage ? 'Cập nhật ảnh bìa' : 'Xóa ảnh bìa');
  }
  if (
    body.watermark_enabled !== undefined ||
    body.watermark_image !== undefined ||
    body.watermark_position !== undefined ||
    body.watermark_opacity !== undefined ||
    body.watermark_scale !== undefined
  ) {
    changeNotes.push(
      nextWatermarkEnabled
        ? `Watermark: BẬT (${nextWatermarkPosition}, ${nextWatermarkOpacity}%, ${nextWatermarkScale}%)`
        : 'Watermark: TẮT'
    );
  }
  if (
    body.donate_enabled !== undefined ||
    body.donate_bank_code !== undefined ||
    body.donate_account_no !== undefined
  ) {
    changeNotes.push(
      nextDonateEnabled && nextDonateBankCode && nextDonateAccountNo
        ? `Mời cà phê: BẬT (${nextDonateBankCode} • ${nextDonateAccountNo})`
        : 'Mời cà phê: TẮT'
    );
  }

  await recordAuditLog(env.ADMIN_DB, {
    actorUsername: auth.user.username,
    actorRole: auth.user.role,
    action:
      nextApprovalStatus !== normalizeApprovalStatus(album.approval_status)
        ? 'album.approve'
        : nextCreatedBy.toLowerCase() !== (album.created_by || '').trim().toLowerCase()
          ? 'album.transfer_owner'
          : Array.isArray(body.collaborators) && changeNotes.length === 1
            ? 'album.collaborators'
            : 'album.update',
    targetType: 'album',
    targetId: album.id,
    targetLabel: nextDisplayName || album.album_name,
    details: changeNotes.join(' • ') || 'Cập nhật cài đặt giải chạy',
  });

  return jsonResponse({
    ok: true,
    album_id: album.id,
    album_name: album.album_name,
    display_name: nextDisplayName,
    event_date: nextEventDate,
    is_pinned: Boolean(nextIsPinned),
    cover_image_url: resolvePublicCoverUrl(album.id, nextCoverImage, nowTag, nextToken),
    watermark_enabled: Boolean(nextWatermarkEnabled),
    watermark_image_url: resolvePublicWatermarkUrl(album.id, nextWatermarkImage, nowTag, nextToken),
    watermark_position: nextWatermarkPosition,
    watermark_opacity: nextWatermarkOpacity,
    watermark_scale: nextWatermarkScale,
    donate_enabled: Boolean(nextDonateEnabled),
    donate_bank_code: nextDonateBankCode,
    donate_account_no: nextDonateAccountNo,
    donate_account_name: nextDonateAccountName,
    donate_message: nextDonateMessage,
    approval_status: nextApprovalStatus,
    expires_at: nextExpiresAt,
    is_expired: isDateExpired(nextExpiresAt),
    visibility: nextVisibility,
    access_token: nextToken,
    access_passcode: nextVisibility === 'unlisted' ? nextPasscode : '',
    private_scope: nextPrivateScope,
    created_by: nextCreatedBy,
    collaborators: savedCollaborators,
  });
};

// POST /api/admin/albums/:id -> Quét bổ sung 1 nguồn cụ thể ({ source_id }) hoặc TOÀN BỘ nguồn Drive của giải
export const onRequestPost: PagesFunction<Env> = async ({ request, env, params }) => {
  const auth = await requireAdmin(request, env);
  if ('error' in auth) return auth.error;

  const albumId = Number(params.id);
  if (!Number.isInteger(albumId) || albumId <= 0) {
    return errorResponse('ID album không hợp lệ.', 400);
  }

  const album = await env.ADMIN_DB!.prepare('SELECT * FROM albums WHERE id = ?')
    .bind(albumId)
    .first<AlbumRow>();

  if (!album) {
    return errorResponse('Không tìm thấy giải chạy.', 404);
  }

  const albumCollabs = await getAlbumCollaborators(env.ADMIN_DB, album.id);
  const ownerOrAdmin = isAdminOrOwner(album, auth.user);
  if (!canManageAlbum({ created_by: album.created_by, collaborators: albumCollabs }, auth.user)) {
    return errorResponse('Bạn không có quyền thao tác với giải chạy này.', 403, 'FORBIDDEN');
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
    return errorResponse('Chưa cấu hình MODAL_INDEX_WEBHOOK_URL.', 503, 'MISSING_MODAL_WEBHOOK');
  }

  const { host: pineconeHost, apiKey: pineconeApiKey } = getPineconeConfig(env);
  if (!pineconeHost || !pineconeApiKey) {
    return errorResponse('Thiếu cấu hình Pinecone trên Cloudflare Pages.', 500, 'MISSING_ENV');
  }

  const currentUserLower = auth.user.username.trim().toLowerCase();
  let targetSources: AlbumSourceRow[] = [];
  if (body.source_id && Number.isInteger(Number(body.source_id))) {
    const one = await env.ADMIN_DB!.prepare(
      'SELECT * FROM album_sources WHERE id = ? AND album_id = ?'
    )
      .bind(Number(body.source_id), album.id)
      .first<AlbumSourceRow>();
    if (!one) {
      return errorResponse('Không tìm thấy nguồn Google Drive cần quét.', 404);
    }
    if (!ownerOrAdmin && (one.created_by || '').trim().toLowerCase() !== currentUserLower) {
      return errorResponse(
        'Cộng tác viên chỉ được phép quét lại nguồn Google Drive do chính mình nạp.',
        403,
        'FORBIDDEN'
      );
    }
    targetSources = [one];
  } else {
    const all = await env.ADMIN_DB!.prepare(
      'SELECT * FROM album_sources WHERE album_id = ? ORDER BY id ASC'
    )
      .bind(album.id)
      .all<AlbumSourceRow>();
    const allRows = all.results || [];
    targetSources = ownerOrAdmin
      ? allRows
      : allRows.filter((s) => (s.created_by || '').trim().toLowerCase() === currentUserLower);
  }

  if (targetSources.length === 0) {
    return errorResponse(
      ownerOrAdmin
        ? 'Giải chạy này chưa gắn link Google Drive nào. Hãy bấm "+ Thêm link" để nạp link Drive vào giải.'
        : 'Bạn chưa nạp link Google Drive nào vào giải này để quét lại.',
      400
    );
  }

  const idleSources = targetSources.filter(
    (s) => s.status !== 'indexing' && s.status !== 'queued'
  );
  if (idleSources.length === 0) {
    return errorResponse('Các nguồn Drive này đều đang trong quá trình quét.', 409);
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

  let triggered = 0;
  let lastError = '';

  for (const src of idleSources) {
    await env.ADMIN_DB!.prepare(
      `UPDATE album_sources SET status = 'queued', error_message = NULL, updated_at = datetime('now') WHERE id = ?`
    )
      .bind(src.id)
      .run();

    const result = await triggerModalIndexSource(env, modalWebhookUrl, {
      albumId: album.id,
      sourceId: src.id,
      albumName: album.album_name,
      sourceLabel: src.source_label,
      autoResolveName: false,
      autoResolveSourceLabel: !src.source_label || src.source_label.startsWith('Nguồn Drive #'),
      enableBibOcr,
      driveFolderId: src.drive_folder_id,
      skipFileIds,
      callbackUrl,
    });

    if (result.ok) {
      triggered++;
    } else {
      lastError = result.error;
    }
  }

  await recomputeAlbumAggregate(env.ADMIN_DB!, album.id);

  if (triggered === 0) {
    return errorResponse(lastError || 'Không thể kích hoạt quét bổ sung.', 502);
  }

  await recordAuditLog(env.ADMIN_DB, {
    actorUsername: auth.user.username,
    actorRole: auth.user.role,
    action: body.rescan_bibs ? 'album.rescan_bib' : body.source_id ? 'source.resync' : 'album.resync',
    targetType: 'album',
    targetId: album.id,
    targetLabel: album.display_name || album.album_name,
    details: `Kích hoạt quét lại ${triggered} nguồn Drive${body.rescan_bibs ? ' (OCR BIB)' : ''}`,
  });

  return jsonResponse(
    { ok: true, triggered_sources: triggered, skipped_existing: skipFileIds.length },
    202
  );
};

// DELETE /api/admin/albums/:id (hoặc ?source_id=123 để xóa riêng 1 link Drive con)
export const onRequestDelete: PagesFunction<Env> = async ({ request, env, params }) => {
  const auth = await requireAdmin(request, env);
  if ('error' in auth) return auth.error;

  const albumId = Number(params.id);
  if (!Number.isInteger(albumId) || albumId <= 0) {
    return errorResponse('ID album không hợp lệ.', 400);
  }

  const album = await env.ADMIN_DB!.prepare(
    'SELECT id, album_name, display_name, created_by, visibility, private_scope FROM albums WHERE id = ?'
  )
    .bind(albumId)
    .first<{
      id: number;
      album_name: string;
      display_name?: string;
      created_by: string;
      visibility?: string;
      private_scope?: string;
    }>();

  if (!album) {
    return errorResponse('Không tìm thấy giải chạy.', 404);
  }

  const url = new URL(request.url);
  const rawSourceId = url.searchParams.get('source_id');

  // Xóa RIÊNG 1 nguồn Google Drive con (Super Admin hoặc chính người đã nạp nguồn đó)
  if (rawSourceId) {
    const sourceId = Number(rawSourceId);
    if (!Number.isInteger(sourceId) || sourceId <= 0) {
      return errorResponse('ID nguồn Drive không hợp lệ.', 400);
    }

    const albumCollabs = await getAlbumCollaborators(env.ADMIN_DB, album.id);
    if (!canManageAlbum({ created_by: album.created_by, collaborators: albumCollabs }, auth.user)) {
      return errorResponse('Bạn không có quyền thao tác với giải chạy này.', 403, 'FORBIDDEN');
    }

    const source = await env.ADMIN_DB!.prepare(
      'SELECT id, source_label, drive_folder_id, created_by FROM album_sources WHERE id = ? AND album_id = ?'
    )
      .bind(sourceId, album.id)
      .first<{
        id: number;
        source_label: string;
        drive_folder_id: string;
        created_by: string;
      }>();

    if (!source) {
      return errorResponse('Không tìm thấy nguồn Google Drive cần xóa.', 404);
    }

    const isSelfSource =
      (source.created_by || '').trim().toLowerCase() === auth.user.username.trim().toLowerCase();
    if (auth.user.role !== 'super_admin' && !isSelfSource) {
      return errorResponse(
        'Bạn chỉ có thể tự xóa nguồn Drive do chính mình nạp. Liên hệ Super Admin nếu cần gỡ nguồn của người khác.',
        403,
        'FORBIDDEN'
      );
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

    await deletePineconeVectors(env, album.album_name, vectorIds);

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

    await recordAuditLog(env.ADMIN_DB, {
      actorUsername: auth.user.username,
      actorRole: auth.user.role,
      action: 'source.delete',
      targetType: 'source',
      targetId: sourceId,
      targetLabel: `${album.display_name || album.album_name} / ${source.source_label || source.drive_folder_id}`,
      details: `Xóa nguồn Drive (${source.drive_folder_id}), gỡ ${vectorIds.length} vector khuôn mặt`,
    });

    return jsonResponse({
      ok: true,
      deleted_source_id: sourceId,
      deleted_vectors: vectorIds.length,
    });
  }

  // Xóa TOÀN BỘ giải chạy -> chỉ Super Admin
  if (auth.user.role !== 'super_admin') {
    return errorResponse('Chỉ Super Admin mới được phép xóa toàn bộ giải chạy.', 403, 'FORBIDDEN');
  }

  await deletePineconeNamespace(env, album.album_name);

  await env.ADMIN_DB!.batch([
    env.ADMIN_DB!.prepare('DELETE FROM album_collaborators WHERE album_id = ?').bind(album.id),
    env.ADMIN_DB!.prepare('DELETE FROM photo_bibs WHERE album_id = ?').bind(album.id),
    env.ADMIN_DB!.prepare('DELETE FROM indexed_files WHERE album_id = ?').bind(album.id),
    env.ADMIN_DB!.prepare('DELETE FROM album_sources WHERE album_id = ?').bind(album.id),
    env.ADMIN_DB!.prepare('DELETE FROM albums WHERE id = ?').bind(album.id),
  ]);

  await recordAuditLog(env.ADMIN_DB, {
    actorUsername: auth.user.username,
    actorRole: auth.user.role,
    action: 'album.delete',
    targetType: 'album',
    targetId: album.id,
    targetLabel: album.display_name || album.album_name,
    details: `Xóa toàn bộ giải chạy (namespace: ${album.album_name})`,
  });

  return jsonResponse({ ok: true, deleted_album: album.album_name });
};
