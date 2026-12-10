import { Env, jsonResponse } from '../../types';
import { hashPassword, requireAdmin, verifyPassword } from '../../lib/auth';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(request, env);
  if ('error' in auth) return auth.error;

  let body: { current_password?: string; new_password?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Dữ liệu không hợp lệ.' }, 400);
  }

  const currentPassword = body.current_password || '';
  const newPassword = body.new_password || '';

  if (newPassword.length < 8) {
    return jsonResponse({ error: 'Mật khẩu mới phải dài tối thiểu 8 ký tự.' }, 400);
  }

  const row = await env.ADMIN_DB!.prepare('SELECT password_hash FROM users WHERE id = ?')
    .bind(auth.user.id)
    .first<{ password_hash: string }>();

  if (!row || !(await verifyPassword(currentPassword, row.password_hash))) {
    return jsonResponse({ error: 'Mật khẩu hiện tại không đúng.' }, 400);
  }

  const nextHash = await hashPassword(newPassword);
  await env.ADMIN_DB!.prepare('UPDATE users SET password_hash = ? WHERE id = ?')
    .bind(nextHash, auth.user.id)
    .run();

  return jsonResponse({ ok: true });
};
