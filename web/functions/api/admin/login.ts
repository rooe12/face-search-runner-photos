import { Env, errorResponse, jsonResponse, parseJsonBody } from '../../types';
import { checkRateLimit, ensureAdminSchema, getClientIp } from '../../lib/db';
import {
  AdminUserRow,
  buildSessionCookieHeader,
  createSessionToken,
  verifyPassword,
} from '../../lib/auth';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.ADMIN_DB) {
    return errorResponse('Chưa gắn Cloudflare D1 database (ADMIN_DB).', 503, 'MISSING_D1');
  }

  const clientIp = getClientIp(request);
  const ipRl = await checkRateLimit(env.ADMIN_DB, `login_ip:${clientIp}`, 10, 900);
  if (!ipRl.allowed) {
    return errorResponse(
      `Quá nhiều lượt đăng nhập từ địa chỉ mạng này. Vui lòng thử lại sau ${Math.ceil(ipRl.retryAfterSeconds / 60)} phút.`,
      429,
      'RATE_LIMITED',
      { 'Retry-After': String(ipRl.retryAfterSeconds) }
    );
  }

  await ensureAdminSchema(env.ADMIN_DB);

  const parsed = await parseJsonBody<{
    username?: string;
    identifier?: string;
    password?: string;
  }>(request, 'Dữ liệu đăng nhập không hợp lệ.');
  if ('error' in parsed) return parsed.error;

  const identifier = (parsed.data.identifier || parsed.data.username || '').trim().toLowerCase();
  const password = parsed.data.password || '';

  if (!identifier || !password) {
    return errorResponse('Vui lòng nhập đầy đủ email / tên đăng nhập và mật khẩu.', 400);
  }

  const userRl = await checkRateLimit(
    env.ADMIN_DB,
    `login_user:${clientIp}:${identifier.slice(0, 48)}`,
    5,
    900
  );
  if (!userRl.allowed) {
    return errorResponse(
      `Bạn đã thử đăng nhập tài khoản này quá nhiều lần. Vui lòng đợi ${Math.ceil(userRl.retryAfterSeconds / 60)} phút.`,
      429,
      'RATE_LIMITED',
      { 'Retry-After': String(userRl.retryAfterSeconds) }
    );
  }

  const row = await env.ADMIN_DB.prepare(
    `SELECT id, username, display_name, email, password_hash, role, tier, api_key, expires_at, is_active
     FROM users
     WHERE LOWER(username) = ? OR (TRIM(email) != '' AND LOWER(email) = ?)
     LIMIT 1`
  )
    .bind(identifier, identifier)
    .first<AdminUserRow>();

  if (!row || !(await verifyPassword(password, row.password_hash))) {
    return errorResponse('Sai email / tên đăng nhập hoặc mật khẩu.', 401, 'INVALID_CREDENTIALS');
  }

  if (row.is_active !== 1) {
    return errorResponse('Tài khoản này đã bị khóa bởi Super Admin.', 403, 'ACCOUNT_DISABLED');
  }

  await env.ADMIN_DB.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?")
    .bind(row.id)
    .run();

  const user = {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    email: (row.email || '').trim().toLowerCase(),
    role: row.role,
    tier: row.tier || 'free',
    api_key: row.api_key || '',
    expires_at: row.expires_at || '',
  };
  const token = await createSessionToken(user, env, request);

  return jsonResponse(
    { ok: true, user },
    200,
    { 'Set-Cookie': buildSessionCookieHeader(token, request) }
  );
};
