import {
  Env,
  errorResponse,
  jsonResponse,
  parseJsonBody,
  resolveCallbackOrigin,
} from '../../types';
import {
  checkRateLimit,
  ensureAdminSchema,
  generateAccessToken,
  getClientIp,
  normalizeEmail,
  recordAuditLog,
} from '../../lib/db';
import { sha256Hex } from '../../lib/auth';
import { isEmailServiceConfigured, sendPasswordResetEmail } from '../../lib/email';

const RESET_TOKEN_TTL_SECONDS = 15 * 60; // 15 phút
const NEUTRAL_SUCCESS_MESSAGE =
  'Nếu email này đã được liên kết với tài khoản đang hoạt động, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu. Vui lòng kiểm tra Hộp thư đến (và mục Spam/Quảng cáo).';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.ADMIN_DB) {
    return errorResponse('Chưa gắn Cloudflare D1 database (ADMIN_DB).', 503, 'MISSING_D1');
  }

  if (!isEmailServiceConfigured(env)) {
    return errorResponse(
      'Tính năng gửi email đặt lại mật khẩu chưa được cấu hình (thiếu RESEND_API_KEY). Vui lòng liên hệ Super Admin để được đặt lại mật khẩu thủ công.',
      503,
      'EMAIL_NOT_CONFIGURED'
    );
  }

  const clientIp = getClientIp(request);
  const ipRl = await checkRateLimit(env.ADMIN_DB, `forgot_ip:${clientIp}`, 3, 900);
  if (!ipRl.allowed) {
    return errorResponse(
      `Bạn đã gửi quá nhiều yêu cầu đặt lại mật khẩu. Vui lòng thử lại sau ${Math.ceil(ipRl.retryAfterSeconds / 60)} phút.`,
      429,
      'RATE_LIMITED',
      { 'Retry-After': String(ipRl.retryAfterSeconds) }
    );
  }

  await ensureAdminSchema(env.ADMIN_DB);

  const parsed = await parseJsonBody<{ email?: string }>(
    request,
    'Dữ liệu yêu cầu không hợp lệ.'
  );
  if ('error' in parsed) return parsed.error;

  const emailCheck = normalizeEmail(parsed.data.email);
  if (!emailCheck.ok || !emailCheck.value) {
    return errorResponse('Vui lòng nhập địa chỉ email hợp lệ.', 400, 'INVALID_EMAIL');
  }
  const email = emailCheck.value;

  const emailRl = await checkRateLimit(
    env.ADMIN_DB,
    `forgot_email:${email.slice(0, 64)}`,
    2,
    900
  );
  if (!emailRl.allowed) {
    return errorResponse(
      `Email này vừa yêu cầu đặt lại mật khẩu gần đây. Vui lòng đợi ${Math.ceil(emailRl.retryAfterSeconds / 60)} phút hoặc kiểm tra hộp thư.`,
      429,
      'RATE_LIMITED',
      { 'Retry-After': String(emailRl.retryAfterSeconds) }
    );
  }

  const user = await env.ADMIN_DB.prepare(
    `SELECT id, username, display_name, role, is_active
     FROM users
     WHERE TRIM(email) != '' AND LOWER(email) = ?
     LIMIT 1`
  )
    .bind(email)
    .first<{
      id: number;
      username: string;
      display_name: string;
      role: string;
      is_active: number;
    }>();

  // Chống dò email (anti-enumeration): luôn trả 200 nếu không tìm thấy hoặc tài khoản bị khóa
  if (!user || user.is_active !== 1) {
    return jsonResponse({ ok: true, message: NEUTRAL_SUCCESS_MESSAGE });
  }

  const rawToken = generateAccessToken(48);
  const tokenHash = await sha256Hex(rawToken);
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = nowSec + RESET_TOKEN_TTL_SECONDS;

  await env.ADMIN_DB.batch([
    env.ADMIN_DB.prepare(
      'DELETE FROM password_reset_tokens WHERE expires_at < ? OR used_at IS NOT NULL'
    ).bind(nowSec - 3600),
    env.ADMIN_DB.prepare(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES (?, ?, ?)`
    ).bind(user.id, tokenHash, expiresAt),
  ]);

  const origin = resolveCallbackOrigin(request, env);
  const resetUrl = `${origin}/admin?reset_token=${encodeURIComponent(rawToken)}`;

  const sendRes = await sendPasswordResetEmail(env, {
    to: email,
    displayName: user.display_name,
    username: user.username,
    resetUrl,
  });

  if (!sendRes.ok) {
    // Xóa token vừa tạo nếu gửi email thất bại
    await env.ADMIN_DB.prepare('DELETE FROM password_reset_tokens WHERE token_hash = ?')
      .bind(tokenHash)
      .run()
      .catch(() => {});
    return errorResponse(
      'Không thể gửi email đặt lại mật khẩu lúc này. Vui lòng thử lại sau hoặc liên hệ Super Admin.',
      502,
      'EMAIL_SEND_FAILED'
    );
  }

  await recordAuditLog(env.ADMIN_DB, {
    actorUsername: user.username,
    actorRole: user.role,
    action: 'auth.forgot_password',
    targetType: 'user',
    targetId: user.id,
    targetLabel: `@${user.username}`,
    details: `Gửi email đặt lại mật khẩu tới ${email}`,
  });

  return jsonResponse({ ok: true, message: NEUTRAL_SUCCESS_MESSAGE });
};
