import {
  DEFAULT_PUBLIC_APP_URL,
  Env,
  buildCorsHeaders,
  normalizeBaseUrl,
} from './types';

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const host = url.hostname.toLowerCase();

  // 1. Canonical 301 Redirect: *.pages.dev -> https://photo.1a.com.vn (khi đã bật CANONICAL_REDIRECT=true)
  // Giữ nguyên /api/admin/webhook/progress để không làm gián đoạn callback từ Modal nếu đang chạy dở
  const isPagesDev =
    host === 'runner-face-search.pages.dev' || host.endsWith('.runner-face-search.pages.dev');
  const isWebhookPath = url.pathname === '/api/admin/webhook/progress';

  if (env.CANONICAL_REDIRECT === 'true' && isPagesDev && !isWebhookPath) {
    const targetBase = normalizeBaseUrl(env.PUBLIC_APP_URL || DEFAULT_PUBLIC_APP_URL);
    const redirectUrl = `${targetBase}${url.pathname}${url.search}`;
    return Response.redirect(redirectUrl, 301);
  }

  // 2. Xử lý CORS Preflight (OPTIONS) chuẩn cho toàn bộ /api/*
  if (request.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
    return new Response(null, {
      status: 204,
      headers: buildCorsHeaders(request, env),
    });
  }

  // 3. Gắn header CORS động (strict allowlist photo.1a.com.vn & *.1a.com.vn) cho mọi phản hồi /api/*
  const response = await next();
  if (!url.pathname.startsWith('/api/')) {
    return response;
  }

  const corsHeaders = buildCorsHeaders(request, env);
  const patched = new Response(response.body, response);
  for (const [k, v] of Object.entries(corsHeaders)) {
    patched.headers.set(k, v);
  }
  return patched;
};
