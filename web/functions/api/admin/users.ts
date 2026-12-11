import { Env, errorResponse, jsonResponse, parseJsonBody } from '../../types';
import { AdminRole, hashPassword, requireAdmin, validatePasswordInput } from '../../lib/auth';
import { recordAuditLog } from '../../lib/db';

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

  const parsed = await parseJsonBody<{
    username?: string;
    display_name?: string;
    password?: string;
    role?: AdminRole;
  }>(request);
  if ('error' in parsed) return parsed.error;

  const username = (parsed.data.username || '').trim().toLowerCase();
  const displayName = (parsed.data.display_name || username).trim().slice(0, 80);
  const password = parsed.data.password || '';
  const role: AdminRole = parsed.data.role === 'super_admin' ? 'super_admin' : 'photographer';

  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return errorResponse('Tên đăng nhập từ 3–32 ký tự (chữ thường, số, ., _, -).', 400);
  }
  const pwdError = validatePasswordInput(password);
  if (pwdError) {
    return errorResponse(pwdError, 400);
  }

  const dup = await env.ADMIN_DB!.prepare('SELECT id FROM users WHERE username = ?')
    .bind(username)
    .first();
  if (dup) {
    return errorResponse(`Tên đăng nhập "${username}" đã tồn tại.`, 409, 'DUPLICATE_USERNAME');
  }

  const passwordHash = await hashPassword(password);
  const created = await env.ADMIN_DB!.prepare(
    `INSERT INTO users (username, display_name, password_hash, role, is_active)
     VALUES (?, ?, ?, ?, 1)
     RETURNING id, username, display_name, role, is_active, created_at, last_login_at`
  )
    .bind(username, displayName, passwordHash, role)
    .first();

  await recordAuditLog(env.ADMIN_DB, {
    actorUsername: auth.user.username,
    actorRole: auth.user.role,
    action: 'user.create',
    targetType: 'user',
    targetLabel: `@${username}`,
    details: `Tạo tài khoản "${displayName}" (${role})`,
  });

  return jsonResponse({ ok: true, user: created }, 201);
};
