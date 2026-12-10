import { Env, jsonResponse } from '../../../types';
import { ensureAdminSchema } from '../../../lib/db';
import { getWebhookSecret } from '../../../lib/auth';

interface IndexedFileEntry {
  drive_file_id: string;
  faces_count: number;
  status: string;
}

interface ProgressPayload {
  album_id: number;
  album_name?: string;
  status?: 'queued' | 'indexing' | 'done' | 'error';
  total_photos?: number;
  processed_delta?: number;
  indexed_photos_delta?: number;
  indexed_faces_delta?: number;
  no_face_delta?: number;
  error_delta?: number;
  error_message?: string | null;
  indexed_files?: IndexedFileEntry[];
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.ADMIN_DB) {
    return jsonResponse({ error: 'D1 not bound' }, 503);
  }

  const providedSecret = request.headers.get('X-Webhook-Secret')?.trim() || '';
  const expectedSecret = getWebhookSecret(env);
  if (!providedSecret || providedSecret !== expectedSecret) {
    return jsonResponse({ error: 'Invalid webhook secret' }, 401);
  }

  await ensureAdminSchema(env.ADMIN_DB);

  let body: ProgressPayload;
  try {
    body = (await request.json()) as ProgressPayload;
  } catch {
    return jsonResponse({ error: 'Invalid JSON' }, 400);
  }

  const albumId = Number(body.album_id);
  if (!Number.isInteger(albumId) || albumId <= 0) {
    return jsonResponse({ error: 'Invalid album_id' }, 400);
  }

  const statements: D1PreparedStatement[] = [];

  const sets: string[] = ["updated_at = datetime('now')"];
  const binds: unknown[] = [];

  if (body.album_name && body.album_name.trim()) {
    sets.push('album_name = ?');
    binds.push(body.album_name.trim());
  }
  if (body.status) {
    sets.push('status = ?');
    binds.push(body.status);
    if (body.status === 'done') {
      sets.push("completed_at = datetime('now')");
    }
  }
  if (typeof body.total_photos === 'number') {
    sets.push('total_photos = ?');
    binds.push(body.total_photos);
  }
  if (typeof body.processed_delta === 'number' && body.processed_delta !== 0) {
    sets.push('processed_photos = processed_photos + ?');
    binds.push(body.processed_delta);
  }
  if (typeof body.indexed_photos_delta === 'number' && body.indexed_photos_delta !== 0) {
    sets.push('indexed_photos = indexed_photos + ?');
    binds.push(body.indexed_photos_delta);
  }
  if (typeof body.indexed_faces_delta === 'number' && body.indexed_faces_delta !== 0) {
    sets.push('indexed_faces = indexed_faces + ?');
    binds.push(body.indexed_faces_delta);
  }
  if (typeof body.no_face_delta === 'number' && body.no_face_delta !== 0) {
    sets.push('no_face_photos = no_face_photos + ?');
    binds.push(body.no_face_delta);
  }
  if (typeof body.error_delta === 'number' && body.error_delta !== 0) {
    sets.push('error_count = error_count + ?');
    binds.push(body.error_delta);
  }
  if (body.error_message !== undefined) {
    sets.push('error_message = ?');
    binds.push(body.error_message);
  }

  binds.push(albumId);
  statements.push(
    env.ADMIN_DB.prepare(`UPDATE albums SET ${sets.join(', ')} WHERE id = ?`).bind(...binds)
  );

  if (Array.isArray(body.indexed_files) && body.indexed_files.length > 0) {
    for (const f of body.indexed_files) {
      if (!f.drive_file_id) continue;
      statements.push(
        env.ADMIN_DB.prepare(
          `INSERT OR REPLACE INTO indexed_files (album_id, drive_file_id, faces_count, status, indexed_at)
           VALUES (?, ?, ?, ?, datetime('now'))`
        ).bind(albumId, f.drive_file_id, f.faces_count ?? 0, f.status || 'ok')
      );
    }
  }

  await env.ADMIN_DB.batch(statements);
  return jsonResponse({ ok: true });
};
