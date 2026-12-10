import { Env, errorResponse, jsonResponse, parseJsonBody } from '../../types';
import { checkRateLimit, ensureAdminSchema, getClientIp } from '../../lib/db';
import {
  buildSessionCookieHeader,
  createSessionToken,
  hashPassword,
  validatePasswordInput,
} from '../../lib/auth';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.ADMIN_DB) {
    return errorResponse('Chưa gắn Cloudflare D1 database (ADMIN_DB).', 503, 'MISSING_D1');
  }

  const clientIp = getClientIp(request);
  const rl = await checkRateLimit(env.ADMIN_DB, `bootstrap:${clientIp}`, 5, 900);
  if (!rl.allowed) {
    return errorResponse(
      `Quá nhiều yêu cầu khởi tạo. Vui lòng thử lại sau ${Math.ceil(rl.retryAfterSeconds / 60)} phút.`,
      429,
      'RATE_LIMITED',
      { 'Retry-After': String(rl.retryAfterSeconds) }
    );
  }

  await ensureAdminSchema(env.ADMIN_DB);

  const existing = await env.ADMIN_DB.prepare('SELECT COUNT(*) as cnt FROM users').first<{
    cnt: number;
  }>();
  if ((existing?.cnt ?? 0) > 0) {
    return errorResponse(
      'Hệ thống đã có tài khoản quản trị. Hãy đăng nhập thay vì khởi tạo lại.',
      409,
      'ALREADY_BOOTSTRAPPED'
    );
  }

  const parsed = await parseJsonBody<{
    username?: string;
    display_name?: string;
    password?: string;
  }>(request);
  if ('error' in parsed) return parsed.error;

  const username = (parsed.data.username || '').trim().toLowerCase();
  const displayName = (parsed.data.display_name || username).trim().slice(0, 80);
  const password = parsed.data.password || '';

  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return errorResponse('Tên đăng nhập từ 3–32 ký tự (chữ thường, số, ., _, -).', 400);
  }
  const pwdError = validatePasswordInput(password);
  if (pwdError) {
    return errorResponse(pwdError, 400);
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
    return errorResponse('Không thể tạo tài khoản Super Admin.', 500);
  }

  const token = await createSessionToken(inserted, env, request);
  return jsonResponse(
    { ok: true, user: inserted },
    201,
    { 'Set-Cookie': buildSessionCookieHeader(token, request) }
  );
};
