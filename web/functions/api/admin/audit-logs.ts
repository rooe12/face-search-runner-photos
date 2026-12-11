import { Env, jsonResponse } from '../../types';
import { requireAdmin } from '../../lib/auth';
import { ensureAdminSchema } from '../../lib/db';

interface AuditLogRow {
  id: number;
  actor_username: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  target_label: string;
  details: string;
  created_at: string;
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdmin(request, env, 'super_admin');
  if ('error' in auth) return auth.error;

  if (!env.ADMIN_DB) {
    return jsonResponse({ logs: [] });
  }

  await ensureAdminSchema(env.ADMIN_DB);

  const url = new URL(request.url);
  const rawLimit = Number(url.searchParams.get('limit') || '150');
  const limit = Number.isFinite(rawLimit) ? Math.min(300, Math.max(10, Math.trunc(rawLimit))) : 150;
  const query = (url.searchParams.get('q') || '').trim().toLowerCase();

  let rows: AuditLogRow[] = [];
  if (query) {
    const like = `%${query}%`;
    const res = await env.ADMIN_DB.prepare(
      `SELECT id, actor_username, actor_role, action, target_type, target_id, target_label, details, created_at
       FROM audit_logs
       WHERE LOWER(actor_username) LIKE ?
          OR LOWER(action) LIKE ?
          OR LOWER(target_label) LIKE ?
          OR LOWER(details) LIKE ?
       ORDER BY id DESC
       LIMIT ?`
    )
      .bind(like, like, like, like, limit)
      .all<AuditLogRow>();
    rows = res.results || [];
  } else {
    const res = await env.ADMIN_DB.prepare(
      `SELECT id, actor_username, actor_role, action, target_type, target_id, target_label, details, created_at
       FROM audit_logs
       ORDER BY id DESC
       LIMIT ?`
    )
      .bind(limit)
      .all<AuditLogRow>();
    rows = res.results || [];
  }

  return jsonResponse({ logs: rows }, 200, { 'Cache-Control': 'no-store' });
};
