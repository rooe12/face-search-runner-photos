import { Env, jsonResponse } from '../../types';
import { ensureAdminSchema } from '../../lib/db';
import {
  buildSessionCookieHeader,
  createSessionToken,
  hashPassword,
} from '../../lib/auth';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.ADMIN_DB) {
    return jsonResponse(
      { error: 'Chưa gắn Cloudflare D1 database (ADMIN_DB).', code: 'MISSING_D1' },
      503
    );
  }

  await ensureAdminSchema(env.ADMIN_DB);

  const existing = await env.ADMIN_DB.prepare('SELECT COUNT(*) as cnt FROM users').first<{
    cnt: number;
  }>();
  if ((existing?.cnt ?? 0) > 0) {
    return jsonResponse(
      { error: 'Hệ thống đã có tài khoản quản trị. Hãy đăng nhập thay vì khởi tạo lại.' },
      409
    );
  }

  let body: { username?: string; display_name?: string; password?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Dữ liệu JSON không hợp lệ.' }, 400);
  }

  const username = (body.username || '').trim().toLowerCase();
  const displayName = (body.display_name || username).trim();
  const password = body.password || '';

  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return jsonResponse(
      { error: 'Tên đăng nhập từ 3–32 ký tự (chữ thường, số, ., _, -).' },
      400
    );
  }
  if (password.length < 8) {
    return jsonResponse({ error: 'Mật khẩu phải dài tối thiểu 8 ký tự.' }, 400);
  }

  const passwordHash = await hashPassword(password);
  const inserted = await env.ADMIN_DB.prepare(
    `INSERT INTO users (username, display_name, password_hash, role, is_active, last_login_at)
     VALUES (?, ?, ?, 'super_admin', 1, datetime('now'))
     RETURNING id, username, display_name, role`
  )
    .bind(username, displayName, passwordHash)
    .first<{ id: number; username: string; display_name: string; role: 'super_admin' }>();

  if (!inserted) {
    return jsonResponse({ error: 'Không thể tạo tài khoản Super Admin.' }, 500);
  }

  const token = await createSessionToken(inserted, env);
  return jsonResponse(
    { ok: true, user: inserted },
    201,
    { 'Set-Cookie': buildSessionCookieHeader(token, request) }
  );
};
