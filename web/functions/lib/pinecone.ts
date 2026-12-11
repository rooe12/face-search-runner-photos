import { Env, FaceMetadata, PINECONE_API_VERSION, normalizeBaseUrl } from '../types';

export interface PineconeMatch {
  id: string;
  score?: number;
  metadata?: FaceMetadata;
}

interface PineconeQueryResponse {
  matches?: PineconeMatch[];
  namespace?: string;
}

interface PineconeStatsResponse {
  namespaces?: Record<string, { vectorCount?: number; recordCount?: number }>;
  totalVectorCount?: number;
}

const DEFAULT_PINECONE_TIMEOUT_MS = 15_000;

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

export function getPineconeConfig(env: Env): { host: string; apiKey: string } {
  const host = env.PINECONE_INDEX_HOST ? normalizeBaseUrl(env.PINECONE_INDEX_HOST) : '';
  const apiKey = env.PINECONE_API_KEY?.trim() || '';
  return { host, apiKey };
}

function buildPineconeHeaders(apiKey: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'Api-Key': apiKey,
    'X-Pinecone-Api-Version': PINECONE_API_VERSION,
  };
}

export async function fetchPineconeStats(
  env: Env,
  timeoutMs = DEFAULT_PINECONE_TIMEOUT_MS
): Promise<{ namespaces: Record<string, number>; totalVectors: number; ok: boolean }> {
  const { host, apiKey } = getPineconeConfig(env);
  if (!host || !apiKey) {
    return { namespaces: {}, totalVectors: 0, ok: false };
  }

  try {
    const res = await fetchWithTimeout(
      `${host}/describe_index_stats`,
      {
        method: 'POST',
        headers: buildPineconeHeaders(apiKey),
        body: '{}',
      },
      timeoutMs
    );
    if (!res.ok) {
      return { namespaces: {}, totalVectors: 0, ok: false };
    }
    const data = (await res.json()) as PineconeStatsResponse;
    const namespaces: Record<string, number> = {};
    let sum = 0;
    for (const [rawName, info] of Object.entries(data.namespaces ?? {})) {
      const name = rawName.trim();
      const count = info.vectorCount ?? info.recordCount ?? 0;
      if (name && count > 0) {
        namespaces[name] = count;
        sum += count;
      }
    }
    return {
      namespaces,
      totalVectors: typeof data.totalVectorCount === 'number' ? data.totalVectorCount : sum,
      ok: true,
    };
  } catch {
    return { namespaces: {}, totalVectors: 0, ok: false };
  }
}

export async function listActiveNamespaces(
  host: string,
  apiKey: string,
  maxNamespaces: number,
  timeoutMs = DEFAULT_PINECONE_TIMEOUT_MS
): Promise<string[]> {
  const res = await fetchWithTimeout(
    `${host}/describe_index_stats`,
    {
      method: 'POST',
      headers: buildPineconeHeaders(apiKey),
      body: '{}',
    },
    timeoutMs
  );

  if (!res.ok) {
    throw new Error(`PINECONE_STATS_${res.status}`);
  }

  const data = (await res.json()) as PineconeStatsResponse;
  const nsMap = data.namespaces ?? {};
  return Object.entries(nsMap)
    .filter(([, info]) => (info.vectorCount ?? info.recordCount ?? 0) > 0)
    .sort(
      (a, b) =>
        (b[1].vectorCount ?? b[1].recordCount ?? 0) -
        (a[1].vectorCount ?? a[1].recordCount ?? 0)
    )
    .slice(0, maxNamespaces)
    .map(([name]) => name);
}

export async function queryPineconeNamespace(
  host: string,
  apiKey: string,
  namespace: string,
  vector: number[],
  topK: number,
  timeoutMs = DEFAULT_PINECONE_TIMEOUT_MS
): Promise<PineconeMatch[]> {
  const body: Record<string, unknown> = {
    vector,
    topK,
    includeValues: false,
    includeMetadata: true,
  };
  if (namespace) {
    body.namespace = namespace;
  }

  const res = await fetchWithTimeout(
    `${host}/query`,
    {
      method: 'POST',
      headers: buildPineconeHeaders(apiKey),
      body: JSON.stringify(body),
    },
    timeoutMs
  );

  if (!res.ok) {
    throw new Error(`PINECONE_QUERY_${res.status}`);
  }

  const json = (await res.json()) as PineconeQueryResponse;
  return Array.isArray(json.matches) ? json.matches : [];
}

export async function deletePineconeVectors(
  env: Env,
  namespace: string,
  vectorIds: string[]
): Promise<void> {
  const { host, apiKey } = getPineconeConfig(env);
  if (!host || !apiKey || vectorIds.length === 0) return;

  // Pinecone giới hạn tối đa 1.000 IDs/request
  for (let i = 0; i < vectorIds.length; i += 1000) {
    const batch = vectorIds.slice(i, i + 1000);
    try {
      await fetchWithTimeout(
        `${host}/vectors/delete`,
        {
          method: 'POST',
          headers: buildPineconeHeaders(apiKey),
          body: JSON.stringify({ ids: batch, namespace }),
        },
        DEFAULT_PINECONE_TIMEOUT_MS
      );
    } catch {
      // Tiếp tục dọn D1 ngay cả khi Pinecone lỗi tạm thời
    }
  }
}

export async function deletePineconeNamespace(env: Env, namespace: string): Promise<void> {
  const { host, apiKey } = getPineconeConfig(env);
  if (!host || !apiKey || !namespace) return;

  try {
    await fetchWithTimeout(
      `${host}/vectors/delete`,
      {
        method: 'POST',
        headers: buildPineconeHeaders(apiKey),
        body: JSON.stringify({ deleteAll: true, namespace }),
      },
      DEFAULT_PINECONE_TIMEOUT_MS
    );
  } catch {
    // Tiếp tục dọn D1 ngay cả khi Pinecone lỗi tạm thời
  }
}

interface PineconeListResponse {
  vectors?: Array<{ id?: string }>;
  pagination?: { next?: string };
}

/**
 * Đếm số ảnh duy nhất (theo prefix drive_file_id trong vector ID) của 1 namespace trên Pinecone.
 * Chỉ dùng một lần để tự động đồng bộ số ảnh cho các giải legacy chưa có total_photos trên D1.
 */
export async function countPineconeNamespacePhotos(
  env: Env,
  namespace: string,
  maxPages = 40
): Promise<number | null> {
  const { host, apiKey } = getPineconeConfig(env);
  if (!host || !apiKey || !namespace) return null;

  const uniqueFiles = new Set<string>();
  let paginationToken: string | undefined;
  let pages = 0;

  try {
    while (pages < maxPages) {
      pages += 1;
      let url = `${host}/vectors/list?namespace=${encodeURIComponent(namespace)}&limit=100`;
      if (paginationToken) {
        url += `&paginationToken=${encodeURIComponent(paginationToken)}`;
      }
      const res = await fetchWithTimeout(
        url,
        {
          method: 'GET',
          headers: buildPineconeHeaders(apiKey),
        },
        DEFAULT_PINECONE_TIMEOUT_MS
      );
      if (!res.ok) return null;

      const data = (await res.json()) as PineconeListResponse;
      for (const item of data.vectors ?? []) {
        const id = item.id || '';
        if (!id) continue;
        const colonIdx = id.indexOf(':');
        const fileId =
          colonIdx > 0
            ? id.slice(0, colonIdx)
            : id.includes('_')
              ? id.slice(0, id.lastIndexOf('_'))
              : id;
        if (fileId) uniqueFiles.add(fileId);
      }

      const nextToken = data.pagination?.next;
      if (!nextToken) {
        return uniqueFiles.size;
      }
      paginationToken = nextToken;
    }
    // Vượt giới hạn maxPages (tránh chạm hạn mức subrequest của Worker) -> không ghi số thiếu
    return null;
  } catch {
    return null;
  }
}

