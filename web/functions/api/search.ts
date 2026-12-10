import {
  CORS_HEADERS,
  Env,
  FaceMetadata,
  PINECONE_API_VERSION,
  SearchResultItem,
  jsonResponse,
  normalizeBaseUrl,
} from '../types';
import {
  buildBibCandidates,
  checkRateLimit,
  getAlbumAccessMap,
  getAppSettings,
  getClientIp,
  normalizeBibNumber,
  timingSafeEqualStr,
} from '../lib/db';
import { getAuthenticatedUser } from '../lib/auth';

const DEFAULT_THRESHOLD = 0.45;
const DEFAULT_LIMIT = 500;
const MAX_LIMIT = 500;
const MAX_SINGLE_NAMESPACE_TOPK = 1000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB
const MAX_NAMESPACES_PER_SEARCH = 25;
const AI_TIMEOUT_MS = 45_000;
const PINECONE_TIMEOUT_MS = 15_000;

interface EmbedApiResponse {
  embedding?: number[];
  detail?: string;
  error?: string;
  faces_detected?: number;
}

interface PineconeMatch {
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

async function listActiveNamespaces(
  pineconeHost: string,
  pineconeApiKey: string
): Promise<string[]> {
  const res = await fetchWithTimeout(
    `${pineconeHost}/describe_index_stats`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Api-Key': pineconeApiKey,
        'X-Pinecone-Api-Version': PINECONE_API_VERSION,
      },
      body: '{}',
    },
    PINECONE_TIMEOUT_MS
  );

  if (!res.ok) {
    throw new Error(`PINECONE_STATS_${res.status}`);
  }

  const data = (await res.json()) as PineconeStatsResponse;
  const nsMap = data.namespaces ?? {};
  const entries = Object.entries(nsMap)
    .filter(([, info]) => (info.vectorCount ?? info.recordCount ?? 0) > 0)
    .sort(
      (a, b) =>
        (b[1].vectorCount ?? b[1].recordCount ?? 0) -
        (a[1].vectorCount ?? a[1].recordCount ?? 0)
    )
    .slice(0, MAX_NAMESPACES_PER_SEARCH)
    .map(([name]) => name);

  return entries;
}

async function queryPineconeNamespace(
  pineconeHost: string,
  pineconeApiKey: string,
  namespace: string,
  vector: number[],
  topK: number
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
    `${pineconeHost}/query`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Api-Key': pineconeApiKey,
        'X-Pinecone-Api-Version': PINECONE_API_VERSION,
      },
      body: JSON.stringify(body),
    },
    PINECONE_TIMEOUT_MS
  );

  if (!res.ok) {
    throw new Error(`PINECONE_QUERY_${res.status}`);
  }

  const json = (await res.json()) as PineconeQueryResponse;
  return Array.isArray(json.matches) ? json.matches : [];
}

export const onRequestOptions: PagesFunction<Env> = async () => {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  // 0. Rate limit nhẹ theo IP (25 lượt tìm / 10 phút) để bảo vệ hạn mức miễn phí
  const clientIp = getClientIp(request);
  const rl = await checkRateLimit(env.ADMIN_DB, `search:${clientIp}`, 25, 600);
  if (!rl.allowed) {
    return jsonResponse(
      {
        error: `Bạn đã tìm kiếm quá nhanh trong 10 phút qua. Vui lòng thử lại sau ${Math.ceil(rl.retryAfterSeconds / 60)} phút.`,
        code: 'RATE_LIMITED',
      },
      429,
      { 'Retry-After': String(rl.retryAfterSeconds) }
    );
  }

  const pineconeHost = env.PINECONE_INDEX_HOST
    ? normalizeBaseUrl(env.PINECONE_INDEX_HOST)
    : '';
  const pineconeApiKey = env.PINECONE_API_KEY?.trim() || '';
  const aiEmbedApiUrl = env.AI_EMBED_API_URL?.trim() || '';

  let imageBlob: Blob | null = null;
  let imageFilename = 'selfie.jpg';
  let threshold = DEFAULT_THRESHOLD;
  let album = '';
  let limit = DEFAULT_LIMIT;
  let accessKey = '';
  let passcode = '';
  let bibQuery = '';

  const contentType = request.headers.get('content-type') || '';

  try {
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const uploaded = formData.get('image') ?? formData.get('file');

      if (uploaded && typeof uploaded !== 'string') {
        const fileObj = uploaded as unknown as File;
        if (fileObj.size > 0) {
          imageBlob = fileObj;
          imageFilename = fileObj.name || 'selfie.jpg';
        }
      }

      threshold = clamp(parseNumber(formData.get('threshold'), DEFAULT_THRESHOLD), 0.1, 0.95);
      limit = Math.round(clamp(parseNumber(formData.get('limit'), DEFAULT_LIMIT), 1, MAX_LIMIT));
      const albumVal = formData.get('album');
      album = typeof albumVal === 'string' ? albumVal.trim() : '';
      const keyVal = formData.get('access_key') ?? formData.get('key');
      accessKey = typeof keyVal === 'string' ? keyVal.trim() : '';
      const pinVal = formData.get('passcode');
      passcode = typeof pinVal === 'string' ? pinVal.trim() : '';
      bibQuery = normalizeBibNumber(formData.get('bib'));
    } else if (contentType.includes('application/json')) {
      const body = (await request.json()) as {
        image_base64?: string;
        image?: string;
        threshold?: number | string;
        album?: string;
        limit?: number | string;
        access_key?: string;
        key?: string;
        passcode?: string;
        bib?: string;
      };
      const rawBase64 = body.image_base64 || body.image;
      if (rawBase64 && typeof rawBase64 === 'string') {
        const { bytes, mimeType } = decodeBase64Image(rawBase64);
        if (bytes.length > 0) {
          imageBlob = new Blob([bytes.buffer as ArrayBuffer], { type: mimeType });
        }
      }
      threshold = clamp(parseNumber(body.threshold, DEFAULT_THRESHOLD), 0.1, 0.95);
      limit = Math.round(clamp(parseNumber(body.limit, DEFAULT_LIMIT), 1, MAX_LIMIT));
      album = typeof body.album === 'string' ? body.album.trim() : '';
      accessKey =
        typeof (body.access_key || body.key) === 'string'
          ? (body.access_key || body.key)!.trim()
          : '';
      passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
      bibQuery = normalizeBibNumber(body.bib);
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
      { error: 'Không thể đọc dữ liệu tìm kiếm gửi lên. Vui lòng thử lại.', code: 'INVALID_PAYLOAD' },
      400
    );
  }

  if (imageBlob && imageBlob.size > MAX_IMAGE_BYTES) {
    return jsonResponse(
      { error: 'Ảnh vượt quá dung lượng tối đa 10MB.', code: 'IMAGE_TOO_LARGE' },
      413
    );
  }

  const isAllAlbumsRequest = !album || album.toLowerCase() === 'all';
  const [appSettings, accessMap, sessionUser] = await Promise.all([
    getAppSettings(env.ADMIN_DB),
    getAlbumAccessMap(env.ADMIN_DB),
    getAuthenticatedUser(request, env).catch(() => null),
  ]);

  const activeBibQuery = appSettings.enable_bib_search ? bibQuery : '';

  if (!imageBlob && !activeBibQuery) {
    return jsonResponse(
      {
        error: appSettings.enable_bib_search
          ? 'Vui lòng chụp/chọn ảnh khuôn mặt hoặc nhập số BIB để tìm kiếm.'
          : 'Vui lòng chọn hoặc chụp một ảnh khuôn mặt hợp lệ.',
        code: 'MISSING_IMAGE',
      },
      400
    );
  }

  if (imageBlob && (!pineconeHost || !pineconeApiKey || !aiEmbedApiUrl)) {
    return jsonResponse(
      {
        error:
          'Hệ thống chưa được cấu hình đủ biến môi trường (PINECONE_INDEX_HOST, PINECONE_API_KEY, AI_EMBED_API_URL).',
        code: 'MISSING_ENV',
      },
      500
    );
  }

  if (isAllAlbumsRequest) {
    if (!appSettings.allow_all_albums) {
      return jsonResponse(
        {
          error:
            'Tính năng tìm trên "Tất cả giải chạy" hiện đang tắt. Vui lòng chọn một giải chạy cụ thể.',
          code: 'ALBUM_REQUIRED',
        },
        400
      );
    }
  } else {
    const meta = accessMap.get(album);
    if (meta && meta.visibility === 'unlisted') {
      const staffBypass =
        Boolean(sessionUser) &&
        (sessionUser!.role === 'super_admin' || sessionUser!.username === meta.created_by);

      if (!staffBypass) {
        const keyOk =
          Boolean(accessKey) &&
          Boolean(meta.access_token) &&
          timingSafeEqualStr(accessKey, meta.access_token);
        if (!keyOk) {
          return jsonResponse(
            {
              error: 'Bạn cần đường link bí mật hợp lệ để tìm ảnh trong giải nội bộ này.',
              code: 'INVALID_ACCESS_KEY',
            },
            403
          );
        }

        if (meta.access_passcode) {
          const pinOk =
            Boolean(passcode) && timingSafeEqualStr(passcode, meta.access_passcode);
          if (!pinOk) {
            return jsonResponse(
              {
                error: 'Mã PIN / mật khẩu giải chạy không đúng. Vui lòng nhập lại.',
                code: 'INVALID_PASSCODE',
              },
              403
            );
          }
        }
      }
    } else if (meta && meta.visibility === 'private') {
      const allowed =
        Boolean(sessionUser) &&
        (meta.private_scope === 'all_accounts' ||
          sessionUser!.role === 'super_admin' ||
          sessionUser!.username === meta.created_by);
      if (!allowed) {
        return jsonResponse(
          {
            error:
              'Giải chạy này ở chế độ Riêng tư — chỉ dành cho tài khoản nội bộ đã đăng nhập tại /admin.',
            code: 'PRIVATE_ALBUM_AUTH_REQUIRED',
          },
          403
        );
      }
    }
  }

  const dedupedByFileId = new Map<string, SearchResultItem>();
  let truncatedByPinecone = false;

  // Nhánh A: Tìm theo Số BIB trên Cloudflare D1 (siêu nhanh <30ms, miễn phí 0đ)
  const runBibSearch = async () => {
    if (!activeBibQuery || !env.ADMIN_DB) return;
    const candidates = buildBibCandidates(activeBibQuery);
    if (candidates.length === 0) return;

    const placeholders = candidates.map(() => '?').join(', ');
    let sql: string;
    const binds: unknown[] = [...candidates];

    if (!isAllAlbumsRequest) {
      const meta = accessMap.get(album);
      if (!meta) return;
      sql = `
        SELECT pb.drive_file_id, pb.bib_number, pb.thumbnail_url, pb.taken_at,
               a.album_name, a.display_name
        FROM photo_bibs pb
        JOIN albums a ON a.id = pb.album_id
        WHERE pb.album_id = ? AND pb.bib_number IN (${placeholders})
        LIMIT ?
      `;
      binds.unshift(meta.id);
      binds.push(limit);
    } else {
      sql = `
        SELECT pb.drive_file_id, pb.bib_number, pb.thumbnail_url, pb.taken_at,
               a.album_name, a.display_name
        FROM photo_bibs pb
        JOIN albums a ON a.id = pb.album_id
        WHERE (a.visibility IS NULL OR a.visibility = 'public')
          AND pb.bib_number IN (${placeholders})
        LIMIT ?
      `;
      binds.push(limit);
    }

    const bibRows = await env.ADMIN_DB.prepare(sql)
      .bind(...binds)
      .all<{
        drive_file_id: string;
        bib_number: string;
        thumbnail_url: string;
        taken_at: string | null;
        album_name: string;
        display_name: string;
      }>();

    for (const row of bibRows.results || []) {
      const thumb =
        row.thumbnail_url?.trim() || `https://lh3.googleusercontent.com/d/${row.drive_file_id}=w600`;
      const label = (row.display_name || '').trim() || row.album_name || 'Chưa phân loại';
      const existing = dedupedByFileId.get(row.drive_file_id);
      if (existing) {
        existing.match_type = existing.match_type === 'face' ? 'both' : existing.match_type;
        existing.matched_bib = row.bib_number;
      } else {
        dedupedByFileId.set(row.drive_file_id, {
          drive_file_id: row.drive_file_id,
          thumbnail_url: thumb,
          score: 1,
          taken_at: row.taken_at && row.taken_at.trim() !== '' ? row.taken_at.trim() : null,
          album_name: label,
          match_type: 'bib',
          matched_bib: row.bib_number,
        });
      }
    }
  };

  // Nhánh B: Tìm theo Khuôn mặt (Modal AI Embedding -> Pinecone Serverless)
  if (imageBlob) {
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

    const overFetchLimit = Math.min(Math.max(limit * 2, 500), MAX_SINGLE_NAMESPACE_TOPK);

    try {
      let targetNamespaces: string[];

      if (!isAllAlbumsRequest) {
        targetNamespaces = [album];
      } else {
        const allActiveNamespaces = await listActiveNamespaces(pineconeHost, pineconeApiKey);
        targetNamespaces = allActiveNamespaces.filter((ns) => {
          const meta = accessMap.get(ns);
          return !meta || meta.visibility === 'public';
        });
      }

      if (targetNamespaces.length > 0) {
        const perNamespaceTopK =
          targetNamespaces.length === 1
            ? overFetchLimit
            : Math.max(250, Math.ceil(overFetchLimit / Math.min(targetNamespaces.length, 4)));

        const batches = await Promise.all(
          targetNamespaces.map((ns) =>
            queryPineconeNamespace(pineconeHost, pineconeApiKey, ns, embedding, perNamespaceTopK)
          )
        );

        const allMatches = batches.flat();
        truncatedByPinecone = batches.some(
          (batch) =>
            batch.length >= perNamespaceTopK &&
            typeof batch[batch.length - 1]?.score === 'number' &&
            (batch[batch.length - 1].score as number) >= threshold
        );

        for (const match of allMatches) {
          const score = typeof match.score === 'number' ? match.score : 0;
          if (score < threshold) continue;

          const meta = match.metadata || {};
          const driveFileId = meta.drive_file_id?.trim();
          const thumbnailUrl = meta.thumbnail_url?.trim();
          if (!driveFileId || !thumbnailUrl) continue;

          const roundedScore = Math.round(score * 10000) / 10000;
          const existing = dedupedByFileId.get(driveFileId);
          const takenAt =
            meta.taken_at && meta.taken_at.trim() !== '' ? meta.taken_at.trim() : null;
          const rawAlbumName = meta.album_name?.trim() || 'Chưa phân loại';
          const displayLabel = accessMap.get(rawAlbumName)?.display_name || rawAlbumName;

          if (!existing || roundedScore > existing.score) {
            dedupedByFileId.set(driveFileId, {
              drive_file_id: driveFileId,
              thumbnail_url: thumbnailUrl,
              score: roundedScore,
              taken_at: takenAt,
              album_name: displayLabel,
              match_type: 'face',
            });
          }
        }
      }
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return jsonResponse(
        {
          error: isAbort
            ? 'Truy vấn kho ảnh Pinecone bị quá thời gian. Vui lòng thử lại.'
            : 'Không thể tìm kiếm trong Pinecone. Hãy kiểm tra PINECONE_INDEX_HOST và PINECONE_API_KEY.',
          code: isAbort ? 'PINECONE_TIMEOUT' : 'PINECONE_ERROR',
        },
        isAbort ? 504 : 502
      );
    }
  }

  // Gộp thêm kết quả khớp Số BIB (nếu có)
  await runBibSearch();

  // Sắp xếp: ưu tiên ảnh khớp CẢ MẶT + BIB -> sau đó theo độ khớp score giảm dần
  const matchPriority = (t?: string) => (t === 'both' ? 2 : t === 'bib' ? 1 : 0);
  const sortedAll = Array.from(dedupedByFileId.values()).sort((a, b) => {
    const pDiff = matchPriority(b.match_type) - matchPriority(a.match_type);
    if (pDiff !== 0) return pDiff;
    return b.score - a.score;
  });

  const totalMatched = sortedAll.length;
  const results = sortedAll.slice(0, limit);

  return jsonResponse({
    count: results.length,
    total_matched: totalMatched,
    has_more: totalMatched > results.length || truncatedByPinecone,
    limit,
    threshold,
    album: album || 'all',
    bib: activeBibQuery || null,
    results,
  });
};
