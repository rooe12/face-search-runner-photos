import { Env, errorResponse, jsonResponse, parseJsonBody } from '../../types';
import { requireAdmin, verifyPassword } from '../../lib/auth';
import { normalizeEmail, recordAuditLog } from '../../lib/db';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(request, env);
  if ('error' in auth) return auth.error;

  const parsed = await parseJsonBody<{ current_password?: string; email?: string }>(
    request,
    'Dữ liệu không hợp lệ.'
  );
  if ('error' in parsed) return parsed.error;

  const currentPassword = parsed.data.current_password || '';
  const emailCheck = normalizeEmail(parsed.data.email);
  if (!emailCheck.ok) {
    return errorResponse(emailCheck.error, 400, 'INVALID_EMAIL');
  }
  const nextEmail = emailCheck.value;

  const row = await env.ADMIN_DB!.prepare('SELECT password_hash, email FROM users WHERE id = ?')
    .bind(auth.user.id)
    .first<{ password_hash: string; email: string }>();

  if (!row || !(await verifyPassword(currentPassword, row.password_hash))) {
    return errorResponse('Mật khẩu hiện tại không đúng.', 400, 'INVALID_PASSWORD');
  }

  if (nextEmail) {
    const dup = await env.ADMIN_DB!.prepare(
      "SELECT id FROM users WHERE id != ? AND TRIM(email) != '' AND LOWER(email) = ? LIMIT 1"
    )
      .bind(auth.user.id, nextEmail)
      .first();
    if (dup) {
      return errorResponse(
        `Email "${nextEmail}" đã được liên kết với một tài khoản khác.`,
        409,
        'DUPLICATE_EMAIL'
      );
    }
  }

  await env.ADMIN_DB!.prepare('UPDATE users SET email = ? WHERE id = ?')
    .bind(nextEmail, auth.user.id)
    .run();

  await recordAuditLog(env.ADMIN_DB, {
    actorUsername: auth.user.username,
    actorRole: auth.user.role,
    action: 'user.update_email',
    targetType: 'user',
    targetId: auth.user.id,
    targetLabel: `@${auth.user.username}`,
    details: nextEmail ? `Cập nhật email khôi phục: ${nextEmail}` : 'Gỡ email khôi phục',
  });

  return jsonResponse({ ok: true, email: nextEmail });
};
