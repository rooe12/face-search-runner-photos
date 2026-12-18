import { Env, errorResponse, jsonResponse, parseJsonBody } from '../../types';
import { AdminRole, hashPassword, requireAdmin, validatePasswordInput } from '../../lib/auth';
import {
  PhotographerTier,
  generatePhotographerApiKey,
  normalizeEmail,
  normalizeEventDate,
  normalizeTier,
  recordAuditLog,
} from '../../lib/db';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(request, env, 'super_admin');
  if ('error' in auth) return auth.error;

  const { results } = await env.ADMIN_DB!.prepare(
    `SELECT u.id, u.username, u.display_name, u.email, u.role, u.tier, u.api_key, u.expires_at,
            u.is_active, u.created_at, u.last_login_at,
            COALESCE(s.albums_count, 0) AS albums_count,
            COALESCE(s.total_photos, 0) AS total_photos
     FROM users u
     LEFT JOIN (
       SELECT LOWER(created_by) AS owner_key,
              COUNT(*) AS albums_count,
              SUM(CASE WHEN total_photos > 0 THEN total_photos ELSE indexed_photos END) AS total_photos
       FROM albums
       GROUP BY LOWER(created_by)
     ) s ON s.owner_key = LOWER(u.username)
     ORDER BY u.id ASC`
  ).all();

  return jsonResponse({ users: results || [] });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(request, env, 'super_admin');
  if ('error' in auth) return auth.error;

  const parsed = await parseJsonBody<{
    username?: string;
    display_name?: string;
    email?: string;
    password?: string;
    role?: AdminRole;
    tier?: PhotographerTier;
    expires_at?: string;
  }>(request);
  if ('error' in parsed) return parsed.error;

  const username = (parsed.data.username || '').trim().toLowerCase();
  const displayName = (parsed.data.display_name || username).trim().slice(0, 80);
  const emailCheck = normalizeEmail(parsed.data.email);
  if (!emailCheck.ok) {
    return errorResponse(emailCheck.error, 400, 'INVALID_EMAIL');
  }
  const email = emailCheck.value;
  const password = parsed.data.password || '';
  const role: AdminRole = parsed.data.role === 'super_admin' ? 'super_admin' : 'photographer';
  const tier: PhotographerTier = role === 'super_admin' ? 'event' : normalizeTier(parsed.data.tier);
  const expiresAt = normalizeEventDate(parsed.data.expires_at);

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

  if (email) {
    const dupEmail = await env.ADMIN_DB!.prepare(
      "SELECT id FROM users WHERE TRIM(email) != '' AND LOWER(email) = ? LIMIT 1"
    )
      .bind(email)
      .first();
    if (dupEmail) {
      return errorResponse(`Email "${email}" đã được sử dụng cho tài khoản khác.`, 409, 'DUPLICATE_EMAIL');
    }
  }

  const passwordHash = await hashPassword(password);
  const apiKey = generatePhotographerApiKey();
  const created = await env.ADMIN_DB!.prepare(
    `INSERT INTO users (username, display_name, email, password_hash, role, tier, api_key, expires_at, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
     RETURNING id, username, display_name, email, role, tier, api_key, expires_at, is_active, created_at, last_login_at`
  )
    .bind(username, displayName, email, passwordHash, role, tier, apiKey, expiresAt)
    .first();

  await recordAuditLog(env.ADMIN_DB, {
    actorUsername: auth.user.username,
    actorRole: auth.user.role,
    action: 'user.create',
    targetType: 'user',
    targetLabel: `@${username}`,
    details: `Tạo tài khoản "${displayName}" (${role}, hạng ${tier.toUpperCase()}${email ? `, email ${email}` : ''}${expiresAt ? `, hạn ${expiresAt}` : ''})`,
  });

  return jsonResponse({ ok: true, user: created }, 201);
};
