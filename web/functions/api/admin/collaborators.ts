import { Env, jsonResponse } from '../../types';
import { requireAdmin } from '../../lib/auth';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(request, env);
  if ('error' in auth) return auth.error;

  const { results } = await env.ADMIN_DB!.prepare(
    `SELECT username, display_name, role
     FROM users
     WHERE is_active = 1
     ORDER BY role ASC, display_name ASC, username ASC`
  ).all<{ username: string; display_name: string; role: string }>();

  return jsonResponse({
    collaborators: (results || []).map((u) => ({
      username: (u.username || '').trim().toLowerCase(),
      display_name: (u.display_name || u.username || '').trim(),
      role: u.role === 'super_admin' ? 'super_admin' : 'photographer',
    })),
  });
};
