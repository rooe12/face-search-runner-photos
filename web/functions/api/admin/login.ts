import { Env, jsonResponse } from '../../types';
import { ensureAdminSchema } from '../../lib/db';
import {
  AdminUserRow,
  buildSessionCookieHeader,
  createSessionToken,
  verifyPassword,
} from '../../lib/auth';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.ADMIN_DB) {
    return jsonResponse(
      { error: 'Chưa gắn Cloudflare D1 database (ADMIN_DB).', code: 'MISSING_D1' },
      503
    );
  }

  await ensureAdminSchema(env.ADMIN_DB);

  let body: { username?: string; password?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Dữ liệu đăng nhập không hợp lệ.' }, 400);
  }

  const username = (body.username || '').trim().toLowerCase();
  const password = body.password || '';

  if (!username || !password) {
    return jsonResponse({ error: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.' }, 400);
  }

  const row = await env.ADMIN_DB.prepare(
    'SELECT id, username, display_name, password_hash, role, is_active FROM users WHERE username = ?'
  )
    .bind(username)
    .first<AdminUserRow>();

  if (!row || !(await verifyPassword(password, row.password_hash))) {
    return jsonResponse({ error: 'Sai tên đăng nhập hoặc mật khẩu.' }, 401);
  }

  if (row.is_active !== 1) {
    return jsonResponse({ error: 'Tài khoản này đã bị khóa bởi Super Admin.' }, 403);
  }

  await env.ADMIN_DB.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?")
    .bind(row.id)
    .run();

  const user = {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    role: row.role,
  };
  const token = await createSessionToken(user, env);

  return jsonResponse(
    { ok: true, user },
    200,
    { 'Set-Cookie': buildSessionCookieHeader(token, request) }
  );
};
