import { Env, jsonResponse } from '../../types';
import { requireAdmin } from '../../lib/auth';
import { getAppSettings, setAppSetting } from '../../lib/db';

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
    return jsonResponse({ error: 'Chưa gắn Cloudflare D1 database (ADMIN_DB).' }, 503);
  }

  let body: { allow_all_albums?: unknown; enable_bib_search?: unknown };
  try {
    body = (await request.json()) as { allow_all_albums?: unknown; enable_bib_search?: unknown };
  } catch {
    return jsonResponse({ error: 'Dữ liệu JSON không hợp lệ.' }, 400);
  }

  const updates: Array<{ key: string; val: string }> = [];
  if (body.allow_all_albums !== undefined) {
    if (typeof body.allow_all_albums !== 'boolean') {
      return jsonResponse({ error: 'allow_all_albums phải là boolean.' }, 400);
    }
    updates.push({ key: 'allow_all_albums', val: body.allow_all_albums ? '1' : '0' });
  }

  if (body.enable_bib_search !== undefined) {
    if (typeof body.enable_bib_search !== 'boolean') {
      return jsonResponse({ error: 'enable_bib_search phải là boolean.' }, 400);
    }
    updates.push({ key: 'enable_bib_search', val: body.enable_bib_search ? '1' : '0' });
  }

  if (updates.length === 0) {
    return jsonResponse(
      { error: 'Cần cung cấp ít nhất một trường cài đặt hợp lệ (allow_all_albums hoặc enable_bib_search).' },
      400
    );
  }

  for (const u of updates) {
    await setAppSetting(env.ADMIN_DB, u.key, u.val, auth.user.username);
  }

  const settings = await getAppSettings(env.ADMIN_DB);
  return jsonResponse({ ok: true, settings }, 200, { 'Cache-Control': 'no-store' });
};
