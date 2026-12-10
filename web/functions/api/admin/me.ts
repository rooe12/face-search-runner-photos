import { Env, jsonResponse } from '../../types';
import { ensureAdminSchema } from '../../lib/db';
import { getAuthenticatedUser } from '../../lib/auth';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const capabilities = {
    d1Ready: Boolean(env.ADMIN_DB),
    modalIndexerReady: Boolean(env.MODAL_INDEX_WEBHOOK_URL?.trim()),
    driveApiKeyReady: Boolean(env.GOOGLE_DRIVE_API_KEY?.trim()),
    publicAppUrl: env.PUBLIC_APP_URL?.trim() || 'https://photo.1a.com.vn',
    canonicalRedirect: env.CANONICAL_REDIRECT === 'true',
  };

  if (!env.ADMIN_DB) {
    return jsonResponse({
      authenticated: false,
      needsBootstrap: false,
      user: null,
      capabilities,
    });
  }

  await ensureAdminSchema(env.ADMIN_DB);

  const countRow = await env.ADMIN_DB.prepare('SELECT COUNT(*) as cnt FROM users').first<{
    cnt: number;
  }>();
  const needsBootstrap = (countRow?.cnt ?? 0) === 0;

  if (needsBootstrap) {
    return jsonResponse({
      authenticated: false,
      needsBootstrap: true,
      user: null,
      capabilities,
    });
  }

  const user = await getAuthenticatedUser(request, env);
  return jsonResponse({
    authenticated: Boolean(user),
    needsBootstrap: false,
    user,
    capabilities,
  });
};
