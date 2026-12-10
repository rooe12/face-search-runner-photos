import { Env, jsonResponse } from '../../types';
import { AdminRole, hashPassword, requireAdmin } from '../../lib/auth';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(request, env, 'super_admin');
  if ('error' in auth) return auth.error;

  const { results } = await env.ADMIN_DB!.prepare(
    `SELECT id, username, display_name, role, is_active, created_at, last_login_at
     FROM users
     ORDER BY id ASC`
  ).all();

  return jsonResponse({ users: results || [] });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(request, env, 'super_admin');
  if ('error' in auth) return auth.error;

  let body: {
    username?: string;
    display_name?: string;
    password?: string;
    role?: AdminRole;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Dữ liệu JSON không hợp lệ.' }, 400);
  }

  const username = (body.username || '').trim().toLowerCase();
  const displayName = (body.display_name || username).trim();
  const password = body.password || '';
  const role: AdminRole = body.role === 'super_admin' ? 'super_admin' : 'photographer';

  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return jsonResponse(
      { error: 'Tên đăng nhập từ 3–32 ký tự (chữ thường, số, ., _, -).' },
      400
    );
  }
  if (password.length < 8) {
    return jsonResponse({ error: 'Mật khẩu phải dài tối thiểu 8 ký tự.' }, 400);
  }

  const dup = await env.ADMIN_DB!.prepare('SELECT id FROM users WHERE username = ?')
    .bind(username)
    .first();
  if (dup) {
    return jsonResponse({ error: `Tên đăng nhập "${username}" đã tồn tại.` }, 409);
  }

  const passwordHash = await hashPassword(password);
  const created = await env.ADMIN_DB!.prepare(
    `INSERT INTO users (username, display_name, password_hash, role, is_active)
     VALUES (?, ?, ?, ?, 1)
     RETURNING id, username, display_name, role, is_active, created_at, last_login_at`
  )
    .bind(username, displayName, passwordHash, role)
    .first();

  return jsonResponse({ ok: true, user: created }, 201);
};
