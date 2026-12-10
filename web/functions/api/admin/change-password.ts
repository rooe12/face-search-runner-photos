import { Env, errorResponse, jsonResponse, parseJsonBody } from '../../types';
import {
  hashPassword,
  requireAdmin,
  validatePasswordInput,
  verifyPassword,
} from '../../lib/auth';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(request, env);
  if ('error' in auth) return auth.error;

  const parsed = await parseJsonBody<{ current_password?: string; new_password?: string }>(
    request,
    'Dữ liệu không hợp lệ.'
  );
  if ('error' in parsed) return parsed.error;

  const currentPassword = parsed.data.current_password || '';
  const newPassword = parsed.data.new_password || '';

  const pwdError = validatePasswordInput(newPassword);
  if (pwdError) {
    return errorResponse(pwdError.replace('Mật khẩu', 'Mật khẩu mới'), 400);
  }

  const row = await env.ADMIN_DB!.prepare('SELECT password_hash FROM users WHERE id = ?')
    .bind(auth.user.id)
    .first<{ password_hash: string }>();

  if (!row || !(await verifyPassword(currentPassword, row.password_hash))) {
    return errorResponse('Mật khẩu hiện tại không đúng.', 400);
  }

  const nextHash = await hashPassword(newPassword);
  await env.ADMIN_DB!.prepare('UPDATE users SET password_hash = ? WHERE id = ?')
    .bind(nextHash, auth.user.id)
    .run();

  return jsonResponse({ ok: true });
};
