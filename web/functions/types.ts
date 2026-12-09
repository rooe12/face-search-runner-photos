export interface Env {
  QDRANT_URL: string;
  QDRANT_API_KEY: string;
  QDRANT_COLLECTION?: string;
  AI_EMBED_API_URL: string;
  AI_EMBED_API_KEY?: string;
  DEFAULT_ALBUMS?: string;
}

export interface QdrantFacePayload {
  drive_file_id?: string;
  thumbnail_url?: string;
  album_name?: string;
  taken_at?: string | null;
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

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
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
  return url.trim().replace(/\/+$/, '');
}
