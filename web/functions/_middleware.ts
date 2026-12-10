import {
  DEFAULT_PUBLIC_APP_URL,
  Env,
  buildCorsHeaders,
  errorResponse,
  isAllowedOrigin,
  normalizeBaseUrl,
} from './types';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function applySecurityHeaders(headers: Headers, url: URL): void {
  if (!headers.has('X-Content-Type-Options')) {
    headers.set('X-Content-Type-Options', 'nosniff');
  }
  if (!headers.has('X-Frame-Options')) {
    headers.set('X-Frame-Options', 'DENY');
  }
  if (!headers.has('Referrer-Policy')) {
    // Ẩn hoàn toàn query ?key= khi điều hướng ra ngoài từ link giải nội bộ
    headers.set(
      'Referrer-Policy',
      url.searchParams.has('key') ? 'no-referrer' : 'strict-origin-when-cross-origin'
    );
  }
  if (!headers.has('Permissions-Policy')) {
    headers.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()');
  }
  if (url.protocol === 'https:' && !headers.has('Strict-Transport-Security')) {
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const host = url.hostname.toLowerCase();

  // 1. Canonical 301 Redirect: *.pages.dev -> https://photo.1a.com.vn (khi đã bật CANONICAL_REDIRECT=true)
  // Giữ nguyên /api/admin/webhook/progress để không gián đoạn callback từ Modal nếu đang chạy dở
  const isPagesDev =
    host === 'runner-face-search.pages.dev' || host.endsWith('.runner-face-search.pages.dev');
  const isWebhookPath = url.pathname === '/api/admin/webhook/progress';

  if (env.CANONICAL_REDIRECT === 'true' && isPagesDev && !isWebhookPath) {
    const targetBase = normalizeBaseUrl(env.PUBLIC_APP_URL || DEFAULT_PUBLIC_APP_URL);
    const redirectUrl = `${targetBase}${url.pathname}${url.search}`;
    return Response.redirect(redirectUrl, 301);
  }

  const isApiPath = url.pathname.startsWith('/api/');

  // 2. Xử lý CORS Preflight (OPTIONS) tập trung cho toàn bộ /api/*
  if (request.method === 'OPTIONS' && isApiPath) {
    const headers = new Headers(buildCorsHeaders(request, env));
    applySecurityHeaders(headers, url);
    return new Response(null, { status: 204, headers });
  }

  // 3. Phòng thủ CSRF chiều sâu cho các thao tác ghi vào /api/admin/* (trừ webhook từ Modal)
  if (
    url.pathname.startsWith('/api/admin/') &&
    !isWebhookPath &&
    MUTATING_METHODS.has(request.method.toUpperCase())
  ) {
    const secFetchSite = (request.headers.get('Sec-Fetch-Site') || '').toLowerCase();
    const origin = (request.headers.get('Origin') || '').trim();
    const isCrossSite = secFetchSite === 'cross-site';
    const hasInvalidOrigin = Boolean(origin) && !isAllowedOrigin(origin, env, request);

    if (isCrossSite || hasInvalidOrigin) {
      const rejected = errorResponse(
        'Yêu cầu bị từ chối vì nguồn gửi (Origin) không hợp lệ.',
        403,
        'CSRF_ORIGIN_REJECTED'
      );
      applySecurityHeaders(rejected.headers, url);
      return rejected;
    }
  }

  // 4. Thực thi handler kèm Error Boundary tập trung (không để lộ stack trace)
  let response: Response;
  try {
    response = await next();
  } catch {
    response = isApiPath
      ? errorResponse('Hệ thống gặp sự cố tạm thời. Vui lòng thử lại sau.', 500, 'INTERNAL_ERROR')
      : new Response('Internal Server Error', { status: 500 });
  }

  const patched = new Response(response.body, response);
  applySecurityHeaders(patched.headers, url);

  if (isApiPath) {
    const corsHeaders = buildCorsHeaders(request, env);
    for (const [k, v] of Object.entries(corsHeaders)) {
      patched.headers.set(k, v);
    }
  }

  return patched;
};
