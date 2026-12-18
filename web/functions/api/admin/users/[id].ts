import { Env, errorResponse, jsonResponse, parseJsonBody } from '../../../types';
import { AdminRole, hashPassword, requireAdmin, validatePasswordInput } from '../../../lib/auth';
import {
  PhotographerTier,
  generatePhotographerApiKey,
  normalizeEmail,
  normalizeEventDate,
  normalizeTier,
  recordAuditLog,
} from '../../../lib/db';

export const onRequestPatch: PagesFunction<Env> = async ({ request, env, params }) => {
  const auth = await requireAdmin(request, env, 'super_admin');
  if ('error' in auth) return auth.error;

  const targetId = Number(params.id);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    return errorResponse('ID tài khoản không hợp lệ.', 400);
  }

  const parsed = await parseJsonBody<{
    display_name?: string;
    email?: string;
    role?: AdminRole;
    tier?: PhotographerTier;
    expires_at?: string;
    regenerate_api_key?: boolean;
    is_active?: boolean;
    password?: string;
  }>(request, 'Dữ liệu không hợp lệ.');
  if ('error' in parsed) return parsed.error;
  const body = parsed.data;

  if (targetId === auth.user.id && body.is_active === false) {
    return errorResponse('Không thể tự khóa tài khoản của chính bạn.', 400);
  }
  if (targetId === auth.user.id && body.role === 'photographer') {
    return errorResponse('Không thể tự hạ quyền Super Admin của chính bạn.', 400);
  }

  const updates: string[] = [];
  const binds: unknown[] = [];
  const notes: string[] = [];

  if (typeof body.display_name === 'string' && body.display_name.trim()) {
    updates.push('display_name = ?');
    binds.push(body.display_name.trim().slice(0, 80));
    notes.push(`Đổi tên hiển thị`);
  }
  if (body.email !== undefined) {
    const emailCheck = normalizeEmail(body.email);
    if (!emailCheck.ok) {
      return errorResponse(emailCheck.error, 400, 'INVALID_EMAIL');
    }
    const nextEmail = emailCheck.value;
    if (nextEmail) {
      const dupEmail = await env.ADMIN_DB!.prepare(
        "SELECT id FROM users WHERE id != ? AND TRIM(email) != '' AND LOWER(email) = ? LIMIT 1"
      )
        .bind(targetId, nextEmail)
        .first();
      if (dupEmail) {
        return errorResponse(
          `Email "${nextEmail}" đã được sử dụng cho tài khoản khác.`,
          409,
          'DUPLICATE_EMAIL'
        );
      }
    }
    updates.push('email = ?');
    binds.push(nextEmail);
    notes.push(nextEmail ? `Email: ${nextEmail}` : 'Gỡ email');
  }
  if (body.role === 'super_admin' || body.role === 'photographer') {
    updates.push('role = ?');
    binds.push(body.role);
    notes.push(`Vai trò: ${body.role}`);
  }
  if (body.tier !== undefined) {
    const nextTier = normalizeTier(body.tier);
    updates.push('tier = ?');
    binds.push(nextTier);
    notes.push(`Đổi hạng: ${nextTier.toUpperCase()}`);
  }
  if (body.expires_at !== undefined) {
    const nextExp = normalizeEventDate(body.expires_at);
    updates.push('expires_at = ?');
    binds.push(nextExp);
    notes.push(nextExp ? `Hạn dùng: ${nextExp}` : 'Bỏ ngày hết hạn');
  }
  if (body.regenerate_api_key === true) {
    updates.push('api_key = ?');
    binds.push(generatePhotographerApiKey());
    notes.push('Tạo lại API Key');
  }
  if (typeof body.is_active === 'boolean') {
    updates.push('is_active = ?');
    binds.push(body.is_active ? 1 : 0);
    notes.push(body.is_active ? 'Mở khóa tài khoản' : 'Khóa tài khoản');
  }
  if (typeof body.password === 'string' && body.password.length > 0) {
    const pwdError = validatePasswordInput(body.password);
    if (pwdError) {
      return errorResponse(pwdError.replace('Mật khẩu', 'Mật khẩu mới'), 400);
    }
    updates.push('password_hash = ?');
    binds.push(await hashPassword(body.password));
    notes.push('Đặt lại mật khẩu');
  }

  if (updates.length === 0) {
    return errorResponse('Không có thay đổi nào được gửi lên.', 400);
  }

  binds.push(targetId);
  const updated = await env.ADMIN_DB!.prepare(
    `UPDATE users SET ${updates.join(', ')} WHERE id = ?
     RETURNING id, username, display_name, email, role, tier, api_key, expires_at, is_active, created_at, last_login_at`
  )
    .bind(...binds)
    .first<{ id: number; username: string }>();

  if (!updated) {
    return errorResponse('Không tìm thấy tài khoản.', 404);
  }

  await recordAuditLog(env.ADMIN_DB, {
    actorUsername: auth.user.username,
    actorRole: auth.user.role,
    action: 'user.update',
    targetType: 'user',
    targetId,
    targetLabel: `@${updated.username}`,
    details: notes.join(' • '),
  });

  return jsonResponse({ ok: true, user: updated });
};

export const onRequestDelete: PagesFunction<Env> = async ({ request, env, params }) => {
  const auth = await requireAdmin(request, env, 'super_admin');
  if ('error' in auth) return auth.error;

  const targetId = Number(params.id);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    return errorResponse('ID tài khoản không hợp lệ.', 400);
  }
  if (targetId === auth.user.id) {
    return errorResponse('Không thể tự xóa tài khoản đang đăng nhập.', 400);
  }

  const targetUser = await env.ADMIN_DB!.prepare('SELECT username FROM users WHERE id = ?')
    .bind(targetId)
    .first<{ username: string }>();

  if (targetUser?.username) {
    await env.ADMIN_DB!.batch([
      env.ADMIN_DB!.prepare('DELETE FROM album_collaborators WHERE username = ?').bind(
        targetUser.username
      ),
      env.ADMIN_DB!.prepare('DELETE FROM users WHERE id = ?').bind(targetId),
    ]);
    await recordAuditLog(env.ADMIN_DB, {
      actorUsername: auth.user.username,
      actorRole: auth.user.role,
      action: 'user.delete',
      targetType: 'user',
      targetId,
      targetLabel: `@${targetUser.username}`,
      details: `Xóa tài khoản @${targetUser.username}`,
    });
  } else {
    await env.ADMIN_DB!.prepare('DELETE FROM users WHERE id = ?').bind(targetId).run();
  }
  return jsonResponse({ ok: true });
};
