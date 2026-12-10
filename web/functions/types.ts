export interface Env {
  PINECONE_INDEX_HOST: string;
  PINECONE_API_KEY: string;
  AI_EMBED_API_URL: string;
  AI_EMBED_API_KEY?: string;
  DEFAULT_ALBUMS?: string;

  // Admin & Cloudflare D1 + Modal Background Indexer
  ADMIN_DB?: D1Database;
  SESSION_SECRET?: string;
  MODAL_INDEX_WEBHOOK_URL?: string;
  INDEX_WEBHOOK_SECRET?: string;
  GOOGLE_DRIVE_API_KEY?: string;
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
}

export const PINECONE_API_VERSION = '2024-07';

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Webhook-Secret',
};

export function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

export function normalizeBaseUrl(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}
