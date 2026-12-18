import { Env, errorResponse, jsonResponse, parseJsonBody } from '../../types';
import {
  checkRateLimit,
  ensureAdminSchema,
  getClientIp,
  recordAuditLog,
} from '../../lib/db';
import { hashPassword, sha256Hex, validatePasswordInput } from '../../lib/auth';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.ADMIN_DB) {
    return errorResponse('Chưa gắn Cloudflare D1 database (ADMIN_DB).', 503, 'MISSING_D1');
  }

  const clientIp = getClientIp(request);
  const ipRl = await checkRateLimit(env.ADMIN_DB, `reset_ip:${clientIp}`, 5, 900);
  if (!ipRl.allowed) {
    return errorResponse(
      `Bạn đã thử đặt lại mật khẩu quá nhiều lần. Vui lòng thử lại sau ${Math.ceil(ipRl.retryAfterSeconds / 60)} phút.`,
      429,
      'RATE_LIMITED',
      { 'Retry-After': String(ipRl.retryAfterSeconds) }
    );
  }

  await ensureAdminSchema(env.ADMIN_DB);

  const parsed = await parseJsonBody<{ token?: string; new_password?: string }>(
    request,
    'Dữ liệu đặt lại mật khẩu không hợp lệ.'
  );
  if ('error' in parsed) return parsed.error;

  const rawToken = (parsed.data.token || '').trim();
  const newPassword = parsed.data.new_password || '';

  if (!rawToken || rawToken.length < 16 || rawToken.length > 256) {
    return errorResponse(
      'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.',
      400,
      'INVALID_TOKEN'
    );
  }

  const pwdError = validatePasswordInput(newPassword);
  if (pwdError) {
    return errorResponse(pwdError.replace('Mật khẩu', 'Mật khẩu mới'), 400);
  }

  const tokenHash = await sha256Hex(rawToken);
  const nowSec = Math.floor(Date.now() / 1000);

  const row = await env.ADMIN_DB.prepare(
    `SELECT t.id AS token_id, t.user_id, u.username, u.role, u.is_active
     FROM password_reset_tokens t
     JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = ? AND t.used_at IS NULL AND t.expires_at > ?
     LIMIT 1`
  )
    .bind(tokenHash, nowSec)
    .first<{
      token_id: number;
      user_id: number;
      username: string;
      role: string;
      is_active: number;
    }>();

  if (!row || row.is_active !== 1) {
    return errorResponse(
      'Liên kết đặt lại mật khẩu không hợp lệ, đã được sử dụng hoặc đã hết hạn (15 phút). Vui lòng yêu cầu gửi lại email.',
      400,
      'TOKEN_EXPIRED_OR_INVALID'
    );
  }

  const nextHash = await hashPassword(newPassword);

  await env.ADMIN_DB.batch([
    env.ADMIN_DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(
      nextHash,
      row.user_id
    ),
    env.ADMIN_DB.prepare(
      'UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL'
    ).bind(nowSec, row.user_id),
  ]);

  await recordAuditLog(env.ADMIN_DB, {
    actorUsername: row.username,
    actorRole: row.role,
    action: 'auth.reset_password',
    targetType: 'user',
    targetId: row.user_id,
    targetLabel: `@${row.username}`,
    details: 'Đặt lại mật khẩu thành công qua email khôi phục',
  });

  return jsonResponse({
    ok: true,
    message: 'Đặt lại mật khẩu thành công! Bạn có thể đăng nhập bằng mật khẩu mới.',
  });
};
