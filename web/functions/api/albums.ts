import {
  CORS_HEADERS,
  Env,
  PINECONE_API_VERSION,
  jsonResponse,
  normalizeBaseUrl,
} from '../types';
import { getAppSettings } from '../lib/db';

interface PineconeStatsResponse {
  namespaces?: Record<string, { vectorCount?: number; recordCount?: number }>;
}

export interface AlbumSummary {
  name: string;
  count?: number;
}

function parseDefaultAlbums(raw?: string): AlbumSummary[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((name) => ({ name }));
}

export const onRequestOptions: PagesFunction<Env> = async () => {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
};

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { env } = context;
  const fallbackAlbums = parseDefaultAlbums(env.DEFAULT_ALBUMS);
  const settings = await getAppSettings(env.ADMIN_DB);

  const pineconeHost = env.PINECONE_INDEX_HOST
    ? normalizeBaseUrl(env.PINECONE_INDEX_HOST)
    : '';
  const pineconeApiKey = env.PINECONE_API_KEY?.trim() || '';

  if (!pineconeHost || !pineconeApiKey) {
    return jsonResponse(
      { albums: fallbackAlbums, settings, source: 'fallback' },
      200,
      { 'Cache-Control': 'no-store' }
    );
  }

  try {
    const res = await fetch(`${pineconeHost}/describe_index_stats`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Api-Key': pineconeApiKey,
        'X-Pinecone-Api-Version': PINECONE_API_VERSION,
      },
      body: '{}',
    });

    if (res.ok) {
      const json = (await res.json()) as PineconeStatsResponse;
      const nsMap = json.namespaces ?? {};

      const albums: AlbumSummary[] = Object.entries(nsMap)
        .filter(([name, info]) => {
          const count = info.vectorCount ?? info.recordCount ?? 0;
          return name.trim().length > 0 && count > 0;
        })
        .map(([name, info]) => ({
          name: name.trim(),
          count: info.vectorCount ?? info.recordCount ?? 0,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'vi'));

      if (albums.length > 0) {
        return jsonResponse(
          { albums, settings, source: 'pinecone_namespaces' },
          200,
          { 'Cache-Control': 'no-store' }
        );
      }
    }
  } catch {
    // Fallback phía dưới
  }

  return jsonResponse(
    { albums: fallbackAlbums, settings, source: 'fallback' },
    200,
    { 'Cache-Control': 'no-store' }
  );
};
