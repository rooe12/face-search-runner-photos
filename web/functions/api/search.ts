import {
  Env,
  SearchResultItem,
  errorResponse,
  jsonResponse,
  normalizeBaseUrl,
} from '../types';
import {
  buildBibCandidates,
  checkRateLimit,
  getAlbumAccessMap,
  getAppSettings,
  getClientIp,
  isDateExpired,
  normalizeBibNumber,
  timingSafeEqualStr,
} from '../lib/db';
import { getAuthenticatedUser } from '../lib/auth';
import {
  canViewPrivateAlbum,
  isAdminOrOwner,
  isValidUnlistedKey,
} from '../lib/access';
import {
  fetchWithTimeout,
  getPineconeConfig,
  listActiveNamespaces,
  queryPineconeNamespace,
} from '../lib/pinecone';

const DEFAULT_THRESHOLD = 0.45;
const DEFAULT_LIMIT = 500;
const MAX_LIMIT = 500;
const MAX_SINGLE_NAMESPACE_TOPK = 1000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB
const MAX_NAMESPACES_PER_SEARCH = 25;
const AI_TIMEOUT_MS = 45_000;

interface EmbedApiResponse {
  embedding?: number[];
  detail?: string;
  error?: string;
  faces_detected?: number;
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

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  // 0. Rate limit theo IP (25 lượt tìm / 10 phút) để bảo vệ hạn mức miễn phí
  const clientIp = getClientIp(request);
  const rl = await checkRateLimit(env.ADMIN_DB, `search:${clientIp}`, 25, 600);
  if (!rl.allowed) {
    return errorResponse(
      `Bạn đã tìm kiếm quá nhanh trong 10 phút qua. Vui lòng thử lại sau ${Math.ceil(rl.retryAfterSeconds / 60)} phút.`,
      429,
      'RATE_LIMITED',
      { 'Retry-After': String(rl.retryAfterSeconds) }
    );
  }

  const { host: pineconeHost, apiKey: pineconeApiKey } = getPineconeConfig(env);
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
      return errorResponse(
        'Định dạng yêu cầu không hỗ trợ. Hãy gửi multipart/form-data hoặc JSON base64.',
        415,
        'UNSUPPORTED_CONTENT_TYPE'
      );
    }
  } catch {
    return errorResponse(
      'Không thể đọc dữ liệu tìm kiếm gửi lên. Vui lòng thử lại.',
      400,
      'INVALID_PAYLOAD'
    );
  }

  if (imageBlob && imageBlob.size > MAX_IMAGE_BYTES) {
    return errorResponse('Ảnh vượt quá dung lượng tối đa 10MB.', 413, 'IMAGE_TOO_LARGE');
  }

  const isAllAlbumsRequest = !album || album.toLowerCase() === 'all';
  const [appSettings, accessMap, sessionUser] = await Promise.all([
    getAppSettings(env.ADMIN_DB),
    getAlbumAccessMap(env.ADMIN_DB),
    getAuthenticatedUser(request, env).catch(() => null),
  ]);

  if (appSettings.maintenance_mode && !sessionUser) {
    return errorResponse(
      'Hệ thống đang bảo trì nâng cấp tạm thời. Vui lòng quay lại sau ít phút!',
      503,
      'MAINTENANCE_MODE'
    );
  }

  const activeBibQuery = appSettings.enable_bib_search ? bibQuery : '';

  if (!imageBlob && !activeBibQuery) {
    return errorResponse(
      appSettings.enable_bib_search
        ? 'Vui lòng chụp/chọn ảnh khuôn mặt hoặc nhập số BIB để tìm kiếm.'
        : 'Vui lòng chọn hoặc chụp một ảnh khuôn mặt hợp lệ.',
      400,
      'MISSING_IMAGE'
    );
  }

  if (imageBlob && (!pineconeHost || !pineconeApiKey || !aiEmbedApiUrl)) {
    return errorResponse(
      'Hệ thống chưa được cấu hình đủ biến môi trường (PINECONE_INDEX_HOST, PINECONE_API_KEY, AI_EMBED_API_URL).',
      500,
      'MISSING_ENV'
    );
  }

  if (isAllAlbumsRequest) {
    if (!appSettings.allow_all_albums) {
      return errorResponse(
        'Tính năng tìm trên "Tất cả giải chạy" hiện đang tắt. Vui lòng chọn một giải chạy cụ thể.',
        400,
        'ALBUM_REQUIRED'
      );
    }
  } else {
    const meta = accessMap.get(album);
    const staffBypass = meta ? isAdminOrOwner(meta, sessionUser) : false;
    if (meta && !staffBypass) {
      if (meta.approval_status !== 'active') {
        return errorResponse('Giải chạy này đang chờ Quản trị viên phê duyệt.', 403, 'PENDING_APPROVAL');
      }
      if (appSettings.enable_auto_expire && isDateExpired(meta.expires_at)) {
        return errorResponse('Giải chạy này đã hết hạn lưu trữ công khai.', 410, 'ALBUM_EXPIRED');
      }
    }
    if (meta && meta.visibility === 'unlisted') {
      const staffBypass = isAdminOrOwner(meta, sessionUser);

      if (!staffBypass) {
        if (!isValidUnlistedKey(meta, accessKey)) {
          return errorResponse(
            'Bạn cần đường link bí mật hợp lệ để tìm ảnh trong giải nội bộ này.',
            403,
            'INVALID_ACCESS_KEY'
          );
        }

        if (meta.access_passcode) {
          const pinOk =
            Boolean(passcode) && timingSafeEqualStr(passcode, meta.access_passcode);
          if (!pinOk) {
            return errorResponse(
              'Mã PIN / mật khẩu giải chạy không đúng. Vui lòng nhập lại.',
              403,
              'INVALID_PASSCODE'
            );
          }
        }
      }
    } else if (meta && meta.visibility === 'private') {
      if (!canViewPrivateAlbum(meta, sessionUser)) {
        return errorResponse(
          'Giải chạy này ở chế độ Riêng tư — chỉ dành cho tài khoản nội bộ đã đăng nhập tại /admin.',
          403,
          'PRIVATE_ALBUM_AUTH_REQUIRED'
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
          return errorResponse(
            aiJson.detail ||
              aiJson.error ||
              'Không phát hiện thấy khuôn mặt rõ nét trong ảnh. Hãy thử chụp gần hơn, đủ sáng và bỏ kính râm.',
            422,
            'NO_FACE_DETECTED'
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
        return errorResponse(
          'Dịch vụ AI trả về vector khuôn mặt không hợp lệ.',
          502,
          'INVALID_EMBEDDING'
        );
      }

      embedding = aiJson.embedding;
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return errorResponse(
        isAbort
          ? 'Dịch vụ AI đang khởi động từ chế độ ngủ (cold start). Vui lòng bấm "Tìm lại" sau 5 giây.'
          : 'Không thể kết nối tới dịch vụ AI trích xuất khuôn mặt.',
        isAbort ? 504 : 502,
        isAbort ? 'AI_TIMEOUT' : 'AI_UNREACHABLE'
      );
    }

    const overFetchLimit = Math.min(Math.max(limit * 2, 500), MAX_SINGLE_NAMESPACE_TOPK);

    try {
      let targetNamespaces: string[];

      if (!isAllAlbumsRequest) {
        targetNamespaces = [album];
      } else {
        const allActiveNamespaces = await listActiveNamespaces(
          pineconeHost,
          pineconeApiKey,
          MAX_NAMESPACES_PER_SEARCH
        );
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
      return errorResponse(
        isAbort
          ? 'Truy vấn kho ảnh Pinecone bị quá thời gian. Vui lòng thử lại.'
          : 'Không thể tìm kiếm trong Pinecone. Hãy kiểm tra PINECONE_INDEX_HOST và PINECONE_API_KEY.',
        isAbort ? 504 : 502,
        isAbort ? 'PINECONE_TIMEOUT' : 'PINECONE_ERROR'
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
