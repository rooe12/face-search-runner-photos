import { Env, errorResponse, jsonResponse, parseJsonBody } from '../../types';
import { requireAdmin } from '../../lib/auth';
import { getAppSettings, recordAuditLog, setAppSetting } from '../../lib/db';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(request, env);
  if ('error' in auth) return auth.error;

  const settings = await getAppSettings(env.ADMIN_DB);
  return jsonResponse({ settings }, 200, { 'Cache-Control': 'no-store' });
};

export const onRequestPatch: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(request, env, 'super_admin');
  if ('error' in auth) return auth.error;

  if (!env.ADMIN_DB) {
    return errorResponse('Chưa gắn Cloudflare D1 database (ADMIN_DB).', 503, 'MISSING_D1');
  }

  const parsed = await parseJsonBody<{
    allow_all_albums?: unknown;
    enable_bib_search?: unknown;
    enable_watermark?: unknown;
    enable_donate?: unknown;
  }>(request);
  if ('error' in parsed) return parsed.error;
  const body = parsed.data;

  const updates: Array<{ key: string; val: string }> = [];
  if (body.allow_all_albums !== undefined) {
    if (typeof body.allow_all_albums !== 'boolean') {
      return errorResponse('allow_all_albums phải là boolean.', 400);
    }
    updates.push({ key: 'allow_all_albums', val: body.allow_all_albums ? '1' : '0' });
  }

  if (body.enable_bib_search !== undefined) {
    if (typeof body.enable_bib_search !== 'boolean') {
      return errorResponse('enable_bib_search phải là boolean.', 400);
    }
    updates.push({ key: 'enable_bib_search', val: body.enable_bib_search ? '1' : '0' });
  }

  if (body.enable_watermark !== undefined) {
    if (typeof body.enable_watermark !== 'boolean') {
      return errorResponse('enable_watermark phải là boolean.', 400);
    }
    updates.push({ key: 'enable_watermark', val: body.enable_watermark ? '1' : '0' });
  }

  if (body.enable_donate !== undefined) {
    if (typeof body.enable_donate !== 'boolean') {
      return errorResponse('enable_donate phải là boolean.', 400);
    }
    updates.push({ key: 'enable_donate', val: body.enable_donate ? '1' : '0' });
  }

  if (updates.length === 0) {
    return errorResponse(
      'Cần cung cấp ít nhất một trường cài đặt hợp lệ (allow_all_albums, enable_bib_search, enable_watermark hoặc enable_donate).',
      400
    );
  }

  for (const u of updates) {
    await setAppSetting(env.ADMIN_DB, u.key, u.val, auth.user.username);
  }

  await recordAuditLog(env.ADMIN_DB, {
    actorUsername: auth.user.username,
    actorRole: auth.user.role,
    action: 'settings.update',
    targetType: 'settings',
    targetLabel: 'Cài đặt hệ thống',
    details: updates.map((u) => `${u.key}=${u.val === '1' ? 'BẬT' : 'TẮT'}`).join(' • '),
  });

  const settings = await getAppSettings(env.ADMIN_DB);
  return jsonResponse({ ok: true, settings }, 200, { 'Cache-Control': 'no-store' });
};
