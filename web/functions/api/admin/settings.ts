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

  let body: { allow_all_albums?: unknown };
  try {
    body = (await request.json()) as { allow_all_albums?: unknown };
  } catch {
    return jsonResponse({ error: 'Dữ liệu JSON không hợp lệ.' }, 400);
  }

  if (typeof body.allow_all_albums !== 'boolean') {
    return jsonResponse(
      { error: 'Trường allow_all_albums phải là giá trị boolean (true/false).' },
      400
    );
  }

  await setAppSetting(
    env.ADMIN_DB,
    'allow_all_albums',
    body.allow_all_albums ? '1' : '0',
    auth.user.username
  );

  const settings = await getAppSettings(env.ADMIN_DB);
  return jsonResponse({ ok: true, settings }, 200, { 'Cache-Control': 'no-store' });
};
