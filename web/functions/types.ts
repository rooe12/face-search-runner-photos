export interface Env {
  PINECONE_INDEX_HOST: string;
  PINECONE_API_KEY: string;
  AI_EMBED_API_URL: string;
  AI_EMBED_API_KEY?: string;
  DEFAULT_ALBUMS?: string;

  // Custom Domain & CORS
  PUBLIC_APP_URL?: string;
  ALLOWED_ORIGINS?: string;
  CANONICAL_REDIRECT?: string;

  // Admin & Cloudflare D1 + Modal Background Indexer
  ADMIN_DB?: D1Database;
  SESSION_SECRET?: string;
  MODAL_INDEX_WEBHOOK_URL?: string;
  INDEX_WEBHOOK_SECRET?: string;
  GOOGLE_DRIVE_API_KEY?: string;

  // Email khôi phục mật khẩu (Resend HTTP API miễn phí 0đ)
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
}

export interface FaceMetadata {
  drive_file_id?: string;
  thumbnail_url?: string;
  album_name?: string;
  taken_at?: string;
  face_index?: number;
  det_score?: number;
}

export interface SearchResultItem {
  drive_file_id: string;
  thumbnail_url: string;
  score: number;
  taken_at: string | null;
  album_name: string;
  match_type?: 'face' | 'bib' | 'both';
  matched_bib?: string;
}

export const PINECONE_API_VERSION = '2024-07';
export const DEFAULT_PUBLIC_APP_URL = 'https://photo.1a.com.vn';

const CORS_BASE_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Webhook-Secret',
};

export function normalizeBaseUrl(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export function isLocalRequest(request: Request): boolean {
  try {
    const host = new URL(request.url).hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1';
  } catch {
    return false;
  }
}

export function isAllowedOrigin(origin: string, env: Env, request?: Request): boolean {
  if (!origin) return false;

  const explicit = (env.ALLOWED_ORIGINS || 'https://photo.1a.com.vn,https://1a.com.vn')
    .split(',')
    .map((s) => normalizeBaseUrl(s))
    .filter(Boolean);

  if (explicit.includes(origin)) return true;

  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    // Cho phép toàn bộ subdomain *.1a.com.vn trên HTTPS
    if (parsed.protocol === 'https:' && (host === '1a.com.vn' || host.endsWith('.1a.com.vn'))) {
      return true;
    }
    // Cho phép domain pages.dev khi chưa bật redirect cứng
    if (
      parsed.protocol === 'https:' &&
      env.CANONICAL_REDIRECT !== 'true' &&
      (host === 'runner-face-search.pages.dev' || host.endsWith('.runner-face-search.pages.dev'))
    ) {
      return true;
    }
    // Chỉ cho phép localhost/127.0.0.1 khi bản thân server cũng đang chạy ở local dev
    if ((host === 'localhost' || host === '127.0.0.1') && request && isLocalRequest(request)) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

export function buildCorsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin')?.trim() || '';
  const headers: Record<string, string> = {
    ...CORS_BASE_HEADERS,
    Vary: 'Origin',
  };

  if (origin && isAllowedOrigin(origin, env, request)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Credentials'] = 'true';
  }

  return headers;
}

export function resolveCallbackOrigin(request: Request, env: Env): string {
  const reqOrigin = new URL(request.url).origin;
  const publicUrl = normalizeBaseUrl(env.PUBLIC_APP_URL || DEFAULT_PUBLIC_APP_URL);

  if (env.CANONICAL_REDIRECT === 'true' || reqOrigin === publicUrl) {
    return publicUrl;
  }
  return reqOrigin;
}

export function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  });
}

export function errorResponse(
  error: string,
  status = 400,
  code?: string,
  extraHeaders: Record<string, string> = {}
): Response {
  return jsonResponse(code ? { error, code } : { error }, status, extraHeaders);
}

export async function parseJsonBody<T>(
  request: Request,
  invalidMessage = 'Dữ liệu JSON không hợp lệ.'
): Promise<{ data: T } | { error: Response }> {
  try {
    const data = (await request.json()) as T;
    if (!data || typeof data !== 'object') {
      return { error: errorResponse(invalidMessage, 400, 'INVALID_JSON') };
    }
    return { data };
  } catch {
    return { error: errorResponse(invalidMessage, 400, 'INVALID_JSON') };
  }
}
