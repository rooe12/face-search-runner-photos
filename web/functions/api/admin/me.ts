import { DEFAULT_PUBLIC_APP_URL, Env, jsonResponse } from '../../types';
import { ensureAdminSchema } from '../../lib/db';
import { getAuthenticatedUser } from '../../lib/auth';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const fullCapabilities = {
    d1Ready: Boolean(env.ADMIN_DB),
    modalIndexerReady: Boolean(env.MODAL_INDEX_WEBHOOK_URL?.trim()),
    driveApiKeyReady: Boolean(env.GOOGLE_DRIVE_API_KEY?.trim()),
    publicAppUrl: env.PUBLIC_APP_URL?.trim() || DEFAULT_PUBLIC_APP_URL,
    canonicalRedirect: env.CANONICAL_REDIRECT === 'true',
  };

  if (!env.ADMIN_DB) {
    return jsonResponse({
      authenticated: false,
      needsBootstrap: false,
      user: null,
      capabilities: {
        d1Ready: false,
        modalIndexerReady: false,
        driveApiKeyReady: false,
        publicAppUrl: fullCapabilities.publicAppUrl,
        canonicalRedirect: fullCapabilities.canonicalRedirect,
      },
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
      capabilities: fullCapabilities,
    });
  }

  const user = await getAuthenticatedUser(request, env);
  return jsonResponse({
    authenticated: Boolean(user),
    needsBootstrap: false,
    user,
    // Chỉ trả chi tiết cấu hình nội bộ sau khi đã xác thực
    capabilities: user
      ? fullCapabilities
      : {
          d1Ready: true,
          modalIndexerReady: false,
          driveApiKeyReady: false,
          publicAppUrl: fullCapabilities.publicAppUrl,
          canonicalRedirect: fullCapabilities.canonicalRedirect,
        },
  });
};
