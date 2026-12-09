import {
  CORS_HEADERS,
  Env,
  QdrantFacePayload,
  SearchResultItem,
  jsonResponse,
  normalizeBaseUrl,
} from '../types';

const DEFAULT_THRESHOLD = 0.45;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB
const AI_TIMEOUT_MS = 45_000;
const QDRANT_TIMEOUT_MS = 15_000;

interface EmbedApiResponse {
  embedding?: number[];
  detail?: string;
  error?: string;
  faces_detected?: number;
}

interface QdrantSearchHit {
  id: string | number;
  score: number;
  payload?: QdrantFacePayload;
}

interface QdrantSearchResponse {
  result?: QdrantSearchHit[];
  status?: string | { error?: string };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function parseNumber(raw: unknown, fallback: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function decodeBase64Image(input: string): { bytes: Uint8Array; mimeType: string } {
  let mimeType = 'image/jpeg';
  let base64Data = input.trim();

  const dataUriMatch = base64Data.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s);
  if (dataUriMatch) {
    mimeType = dataUriMatch[1];
    base64Data = dataUriMatch[2];
  }

  const cleaned = base64Data.replace(/\s+/g, '');
  const binaryString = atob(cleaned);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return { bytes, mimeType };
}

function resolveEmbedEndpoint(rawUrl: string): string {
  const cleaned = normalizeBaseUrl(rawUrl);
  if (cleaned.endsWith('/embed')) {
    return cleaned;
  }
  return `${cleaned}/embed`;
}

async function fetchWithTimeout(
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

export const onRequestOptions: PagesFunction<Env> = async () => {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  const qdrantUrl = env.QDRANT_URL ? normalizeBaseUrl(env.QDRANT_URL) : '';
  const qdrantApiKey = env.QDRANT_API_KEY?.trim() || '';
  const qdrantCollection = env.QDRANT_COLLECTION?.trim() || 'runner_faces';
  const aiEmbedApiUrl = env.AI_EMBED_API_URL?.trim() || '';

  if (!qdrantUrl || !qdrantApiKey || !aiEmbedApiUrl) {
    return jsonResponse(
      {
        error:
          'Hệ thống chưa được cấu hình đủ biến môi trường (QDRANT_URL, QDRANT_API_KEY, AI_EMBED_API_URL).',
        code: 'MISSING_ENV',
      },
      500
    );
  }

  let imageBlob: Blob | null = null;
  let imageFilename = 'selfie.jpg';
  let threshold = DEFAULT_THRESHOLD;
  let album = '';
  let limit = DEFAULT_LIMIT;

  const contentType = request.headers.get('content-type') || '';

  try {
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const uploaded = formData.get('image') ?? formData.get('file');

      if (!uploaded || typeof uploaded === 'string') {
        return jsonResponse(
          { error: 'Vui lòng chọn hoặc chụp một ảnh khuôn mặt hợp lệ.', code: 'MISSING_IMAGE' },
          400
        );
      }

      const fileObj = uploaded as unknown as File;
      imageBlob = fileObj;
      imageFilename = fileObj.name || 'selfie.jpg';
      threshold = clamp(parseNumber(formData.get('threshold'), DEFAULT_THRESHOLD), 0.1, 0.95);
      limit = Math.round(clamp(parseNumber(formData.get('limit'), DEFAULT_LIMIT), 1, MAX_LIMIT));
      const albumVal = formData.get('album');
      album = typeof albumVal === 'string' ? albumVal.trim() : '';
    } else if (contentType.includes('application/json')) {
      const body = (await request.json()) as {
        image_base64?: string;
        image?: string;
        threshold?: number | string;
        album?: string;
        limit?: number | string;
      };
      const rawBase64 = body.image_base64 || body.image;
      if (!rawBase64 || typeof rawBase64 !== 'string') {
        return jsonResponse(
          { error: 'Thiếu dữ liệu ảnh base64 trong yêu cầu.', code: 'MISSING_IMAGE' },
          400
        );
      }
      const { bytes, mimeType } = decodeBase64Image(rawBase64);
      imageBlob = new Blob([bytes.buffer as ArrayBuffer], { type: mimeType });
      threshold = clamp(parseNumber(body.threshold, DEFAULT_THRESHOLD), 0.1, 0.95);
      limit = Math.round(clamp(parseNumber(body.limit, DEFAULT_LIMIT), 1, MAX_LIMIT));
      album = typeof body.album === 'string' ? body.album.trim() : '';
    } else {
      return jsonResponse(
        {
          error: 'Định dạng yêu cầu không hỗ trợ. Hãy gửi multipart/form-data hoặc JSON base64.',
          code: 'UNSUPPORTED_CONTENT_TYPE',
        },
        415
      );
    }
  } catch {
    return jsonResponse(
      { error: 'Không thể đọc dữ liệu ảnh gửi lên. Vui lòng thử lại.', code: 'INVALID_PAYLOAD' },
      400
    );
  }

  if (!imageBlob || imageBlob.size === 0) {
    return jsonResponse(
      { error: 'Ảnh tải lên bị rỗng. Vui lòng chọn lại ảnh.', code: 'EMPTY_IMAGE' },
      400
    );
  }

  if (imageBlob.size > MAX_IMAGE_BYTES) {
    return jsonResponse(
      { error: 'Ảnh vượt quá dung lượng tối đa 10MB.', code: 'IMAGE_TOO_LARGE' },
      413
    );
  }

  // 1. Gọi AI Embedding Service lấy vector khuôn mặt 512 chiều
  const embedEndpoint = resolveEmbedEndpoint(aiEmbedApiUrl);
  const aiFormData = new FormData();
  aiFormData.append('file', imageBlob, imageFilename);

  const aiHeaders: Record<string, string> = {};
  if (env.AI_EMBED_API_KEY?.trim()) {
    aiHeaders['X-API-Key'] = env.AI_EMBED_API_KEY.trim();
  }

  let embedding: number[];
  try {
    const aiRes = await fetchWithTimeout(
      embedEndpoint,
      {
        method: 'POST',
        headers: aiHeaders,
        body: aiFormData,
      },
      AI_TIMEOUT_MS
    );

    const aiJson = (await aiRes.json().catch(() => ({}))) as EmbedApiResponse;

    if (!aiRes.ok) {
      if (aiRes.status === 422 || aiRes.status === 400) {
        return jsonResponse(
          {
            error:
              aiJson.detail ||
              aiJson.error ||
              'Không phát hiện thấy khuôn mặt rõ nét trong ảnh. Hãy thử chụp gần hơn, đủ sáng và bỏ kính râm.',
            code: 'NO_FACE_DETECTED',
          },
          422
        );
      }

      return jsonResponse(
        {
          error:
            'Dịch vụ AI nhận diện đang khởi động hoặc tạm bận. Vui lòng đợi vài giây rồi thử lại.',
          code: 'AI_SERVICE_ERROR',
          upstream_status: aiRes.status,
        },
        502
      );
    }

    if (!Array.isArray(aiJson.embedding) || aiJson.embedding.length !== 512) {
      return jsonResponse(
        {
          error: 'Dịch vụ AI trả về vector khuôn mặt không hợp lệ.',
          code: 'INVALID_EMBEDDING',
        },
        502
      );
    }

    embedding = aiJson.embedding;
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return jsonResponse(
      {
        error: isAbort
          ? 'Dịch vụ AI đang khởi động từ chế độ ngủ (cold start). Vui lòng bấm "Tìm lại" sau 5 giây.'
          : 'Không thể kết nối tới dịch vụ AI trích xuất khuôn mặt.',
        code: isAbort ? 'AI_TIMEOUT' : 'AI_UNREACHABLE',
      },
      isAbort ? 504 : 502
    );
  }

  // 2. Truy vấn Qdrant Cloud REST API bằng Cosine Similarity
  const overFetchLimit = Math.min(limit * 3, 200);
  const qdrantPayload: Record<string, unknown> = {
    vector: embedding,
    limit: overFetchLimit,
    score_threshold: threshold,
    with_payload: true,
    with_vector: false,
  };

  if (album && album.toLowerCase() !== 'all') {
    qdrantPayload.filter = {
      must: [
        {
          key: 'album_name',
          match: { value: album },
        },
      ],
    };
  }

  try {
    const qdrantRes = await fetchWithTimeout(
      `${qdrantUrl}/collections/${encodeURIComponent(qdrantCollection)}/points/search`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-key': qdrantApiKey,
        },
        body: JSON.stringify(qdrantPayload),
      },
      QDRANT_TIMEOUT_MS
    );

    const qdrantJson = (await qdrantRes.json().catch(() => ({}))) as QdrantSearchResponse;

    if (!qdrantRes.ok) {
      return jsonResponse(
        {
          error: 'Không thể tìm kiếm trong kho vector Qdrant Cloud. Hãy kiểm tra collection và API key.',
          code: 'QDRANT_ERROR',
          upstream_status: qdrantRes.status,
        },
        502
      );
    }

    const hits = Array.isArray(qdrantJson.result) ? qdrantJson.result : [];

    // 3. Nhóm & loại bỏ trùng lặp theo drive_file_id, giữ điểm score cao nhất
    const dedupedByFileId = new Map<string, SearchResultItem>();

    for (const hit of hits) {
      const payload = hit.payload || {};
      const driveFileId = payload.drive_file_id?.trim();
      const thumbnailUrl = payload.thumbnail_url?.trim();

      if (!driveFileId || !thumbnailUrl) {
        continue;
      }

      const roundedScore = Math.round(hit.score * 10000) / 10000;
      const existing = dedupedByFileId.get(driveFileId);

      if (!existing || roundedScore > existing.score) {
        dedupedByFileId.set(driveFileId, {
          drive_file_id: driveFileId,
          thumbnail_url: thumbnailUrl,
          score: roundedScore,
          taken_at: payload.taken_at ?? null,
          album_name: payload.album_name?.trim() || 'Chưa phân loại',
        });
      }
    }

    const results = Array.from(dedupedByFileId.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    return jsonResponse({
      count: results.length,
      threshold,
      album: album || 'all',
      results,
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return jsonResponse(
      {
        error: isAbort
          ? 'Truy vấn kho ảnh bị quá thời gian. Vui lòng thử lại.'
          : 'Không thể kết nối tới Qdrant Cloud.',
        code: isAbort ? 'QDRANT_TIMEOUT' : 'QDRANT_UNREACHABLE',
      },
      isAbort ? 504 : 502
    );
  }
};
