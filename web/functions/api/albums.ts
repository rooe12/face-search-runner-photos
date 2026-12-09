import { CORS_HEADERS, Env, QdrantFacePayload, jsonResponse, normalizeBaseUrl } from '../types';

interface FacetHit {
  value: string | number | boolean;
  count: number;
}

interface QdrantFacetResponse {
  result?: {
    hits?: FacetHit[];
  };
}

interface QdrantScrollResponse {
  result?: {
    points?: Array<{ payload?: QdrantFacePayload }>;
  };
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

  const qdrantUrl = env.QDRANT_URL ? normalizeBaseUrl(env.QDRANT_URL) : '';
  const qdrantApiKey = env.QDRANT_API_KEY?.trim() || '';
  const qdrantCollection = env.QDRANT_COLLECTION?.trim() || 'runner_faces';

  if (!qdrantUrl || !qdrantApiKey) {
    return jsonResponse(
      { albums: fallbackAlbums, source: 'fallback' },
      200,
      { 'Cache-Control': 'public, max-age=60' }
    );
  }

  // Thử Qdrant Facet API trước (nhanh, chuẩn xác khi đã có keyword index cho album_name)
  try {
    const facetRes = await fetch(
      `${qdrantUrl}/collections/${encodeURIComponent(qdrantCollection)}/facet`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-key': qdrantApiKey,
        },
        body: JSON.stringify({
          key: 'album_name',
          limit: 100,
          exact: false,
        }),
      }
    );

    if (facetRes.ok) {
      const facetJson = (await facetRes.json()) as QdrantFacetResponse;
      const hits = facetJson.result?.hits ?? [];
      const albums: AlbumSummary[] = hits
        .filter((h) => typeof h.value === 'string' && h.value.trim().length > 0)
        .map((h) => ({
          name: String(h.value).trim(),
          count: h.count,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'vi'));

      if (albums.length > 0) {
        return jsonResponse(
          { albums, source: 'qdrant_facet' },
          200,
          { 'Cache-Control': 'public, max-age=120' }
        );
      }
    }
  } catch {
    // Chuyển sang fallback scroll
  }

  // Fallback: lấy mẫu qua scroll nếu chưa tạo facet index
  try {
    const scrollRes = await fetch(
      `${qdrantUrl}/collections/${encodeURIComponent(qdrantCollection)}/points/scroll`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-key': qdrantApiKey,
        },
        body: JSON.stringify({
          limit: 250,
          with_payload: ['album_name'],
          with_vector: false,
        }),
      }
    );

    if (scrollRes.ok) {
      const scrollJson = (await scrollRes.json()) as QdrantScrollResponse;
      const points = scrollJson.result?.points ?? [];
      const uniqueNames = new Set<string>();
      for (const p of points) {
        const name = p.payload?.album_name?.trim();
        if (name) uniqueNames.add(name);
      }
      const albums = Array.from(uniqueNames)
        .sort((a, b) => a.localeCompare(b, 'vi'))
        .map((name) => ({ name }));

      if (albums.length > 0) {
        return jsonResponse(
          { albums, source: 'qdrant_scroll' },
          200,
          { 'Cache-Control': 'public, max-age=120' }
        );
      }
    }
  } catch {
    // Trả fallback
  }

  return jsonResponse(
    { albums: fallbackAlbums, source: 'fallback' },
    200,
    { 'Cache-Control': 'public, max-age=60' }
  );
};
