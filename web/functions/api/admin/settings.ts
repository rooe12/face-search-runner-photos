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

  const parsed = await parseJsonBody<Record<string, unknown>>(request);
  if ('error' in parsed) return parsed.error;
  const body = parsed.data;

  const ALLOWED_BOOLEAN_KEYS = [
    'allow_all_albums',
    'enable_bib_search',
    'enable_watermark',
    'enable_donate',
    'enable_tiers',
    'require_approval',
    'enable_auto_expire',
    'maintenance_mode',
  ] as const;

  const updates: Array<{ key: string; val: string }> = [];
  for (const key of ALLOWED_BOOLEAN_KEYS) {
    if (body[key] !== undefined) {
      if (typeof body[key] !== 'boolean') {
        return errorResponse(`${key} phải là boolean.`, 400);
      }
      updates.push({ key, val: body[key] ? '1' : '0' });
    }
  }

  if (updates.length === 0) {
    return errorResponse(
      `Cần cung cấp ít nhất một trường cài đặt hợp lệ (${ALLOWED_BOOLEAN_KEYS.join(', ')}).`,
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
