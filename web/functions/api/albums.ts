import {
  CORS_HEADERS,
  Env,
  PINECONE_API_VERSION,
  jsonResponse,
  normalizeBaseUrl,
} from '../types';
import {
  AlbumAccessMeta,
  AlbumVisibility,
  getAlbumAccessMap,
  getAppSettings,
  resolvePublicCoverUrl,
  timingSafeEqualStr,
} from '../lib/db';
import { SessionUser, getAuthenticatedUser } from '../lib/auth';

interface PineconeStatsResponse {
  namespaces?: Record<string, { vectorCount?: number; recordCount?: number }>;
}

export interface AlbumSummary {
  name: string;
  display_name?: string;
  event_date?: string;
  is_pinned?: boolean;
  cover_image_url?: string;
  count?: number;
  visibility?: AlbumVisibility;
  requires_passcode?: boolean;
}

function parseDefaultAlbums(raw?: string): AlbumSummary[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((name) => ({ name, display_name: name, visibility: 'public' as const }));
}

function canViewPrivateAlbum(meta: AlbumAccessMeta, user: SessionUser | null): boolean {
  if (!user) return false;
  if (meta.private_scope === 'owner_only') {
    return user.role === 'super_admin' || user.username === meta.created_by;
  }
  return true;
}

function isAdminOrOwner(meta: AlbumAccessMeta, user: SessionUser | null): boolean {
  if (!user) return false;
  return user.role === 'super_admin' || user.username === meta.created_by;
}

export const onRequestOptions: PagesFunction<Env> = async () => {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
};

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const url = new URL(request.url);
  const requestedAlbum = (url.searchParams.get('album') || '').trim();
  const requestedKey = (url.searchParams.get('key') || '').trim();

  const fallbackAlbums = parseDefaultAlbums(env.DEFAULT_ALBUMS);
  const [settings, accessMap, sessionUser] = await Promise.all([
    getAppSettings(env.ADMIN_DB),
    getAlbumAccessMap(env.ADMIN_DB),
    getAuthenticatedUser(request, env).catch(() => null),
  ]);

  const viewer = sessionUser
    ? {
        username: sessionUser.username,
        display_name: sessionUser.display_name,
        role: sessionUser.role,
      }
    : null;

  const pineconeHost = env.PINECONE_INDEX_HOST
    ? normalizeBaseUrl(env.PINECONE_INDEX_HOST)
    : '';
  const pineconeApiKey = env.PINECONE_API_KEY?.trim() || '';

  const namespaceCounts = new Map<string, number>();
  let source = 'fallback';

  if (pineconeHost && pineconeApiKey) {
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
        for (const [rawName, info] of Object.entries(nsMap)) {
          const name = rawName.trim();
          const count = info.vectorCount ?? info.recordCount ?? 0;
          if (name && count > 0) {
            namespaceCounts.set(name, count);
          }
        }
        if (namespaceCounts.size > 0) {
          source = 'pinecone_namespaces';
        }
      }
    } catch {
      // Giữ fallback
    }
  }

  // Lọc danh sách giải được phép hiển thị cho người dùng hiện tại
  const rawList: Array<{ name: string; count?: number }> =
    namespaceCounts.size > 0
      ? Array.from(namespaceCounts.entries()).map(([name, count]) => ({ name, count }))
      : fallbackAlbums;

  const visibleWithMeta: Array<{ item: AlbumSummary; id: number; eventDate: string; pinned: boolean }> = [];
  for (const item of rawList) {
    const meta = accessMap.get(item.name);
    const coverUrl = meta
      ? resolvePublicCoverUrl(meta.id, meta.cover_ref, meta.updated_at)
      : '';
    if (!meta || meta.visibility === 'public') {
      visibleWithMeta.push({
        item: {
          name: item.name,
          display_name: meta?.display_name || item.name,
          event_date: meta?.event_date || '',
          is_pinned: Boolean(meta?.is_pinned),
          cover_image_url: coverUrl,
          count: item.count,
          visibility: 'public',
        },
        id: meta?.id ?? 0,
        eventDate: meta?.event_date || '',
        pinned: Boolean(meta?.is_pinned),
      });
    } else if (meta.visibility === 'private') {
      if (canViewPrivateAlbum(meta, sessionUser)) {
        visibleWithMeta.push({
          item: {
            name: item.name,
            display_name: meta.display_name || item.name,
            event_date: meta.event_date || '',
            is_pinned: Boolean(meta.is_pinned),
            cover_image_url: coverUrl,
            count: item.count,
            visibility: 'private',
          },
          id: meta.id,
          eventDate: meta.event_date || '',
          pinned: Boolean(meta.is_pinned),
        });
      }
    }
    // visibility === 'unlisted' KHÔNG BAO GIỜ xuất hiện trong danh sách chung
  }

  // Sắp xếp: Ghim lên đầu -> Ngày giải mới nhất -> Giải mới tạo nhất -> A-Z
  visibleWithMeta.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (a.eventDate !== b.eventDate) return b.eventDate.localeCompare(a.eventDate);
    if (a.id !== b.id) return b.id - a.id;
    return (a.item.display_name || a.item.name).localeCompare(
      b.item.display_name || b.item.name,
      'vi'
    );
  });
  const visibleAlbums = visibleWithMeta.map((x) => x.item);

  // Xử lý mở giải qua link trực tiếp (?album=...&key=...)
  let unlockedAlbum: AlbumSummary | null = null;
  let linkError: string | null = null;
  let linkErrorCode: 'INVALID_LINK' | 'AUTH_REQUIRED' | 'NOT_FOUND' | null = null;

  if (requestedAlbum) {
    const meta = accessMap.get(requestedAlbum);
    const faceCount = namespaceCounts.get(requestedAlbum) ?? 0;

    if (meta) {
      const label = meta.display_name || meta.album_name;
      if (meta.visibility === 'unlisted') {
        const staffBypass = isAdminOrOwner(meta, sessionUser);
        const keyValid =
          Boolean(requestedKey) &&
          Boolean(meta.access_token) &&
          timingSafeEqualStr(requestedKey, meta.access_token);

        if (staffBypass || keyValid) {
          unlockedAlbum = {
            name: meta.album_name,
            display_name: label,
            event_date: meta.event_date || '',
            is_pinned: Boolean(meta.is_pinned),
            cover_image_url: resolvePublicCoverUrl(
              meta.id,
              meta.cover_ref,
              meta.updated_at,
              requestedKey || meta.access_token
            ),
            count: faceCount,
            visibility: 'unlisted',
            requires_passcode: Boolean(meta.access_passcode) && !staffBypass,
          };
        } else {
          linkError = 'Đường dẫn truy cập giải nội bộ không hợp lệ hoặc đã bị thu hồi.';
          linkErrorCode = 'INVALID_LINK';
        }
      } else if (meta.visibility === 'private') {
        if (canViewPrivateAlbum(meta, sessionUser)) {
          unlockedAlbum = {
            name: meta.album_name,
            display_name: label,
            event_date: meta.event_date || '',
            is_pinned: Boolean(meta.is_pinned),
            cover_image_url: resolvePublicCoverUrl(meta.id, meta.cover_ref, meta.updated_at),
            count: faceCount,
            visibility: 'private',
            requires_passcode: false,
          };
        } else {
          linkError =
            'Giải chạy này ở chế độ Riêng tư — vui lòng đăng nhập tài khoản nội bộ tại trang quản trị.';
          linkErrorCode = 'AUTH_REQUIRED';
        }
      } else {
        unlockedAlbum = {
          name: meta.album_name,
          display_name: label,
          event_date: meta.event_date || '',
          is_pinned: Boolean(meta.is_pinned),
          cover_image_url: resolvePublicCoverUrl(meta.id, meta.cover_ref, meta.updated_at),
          count: faceCount,
          visibility: 'public',
          requires_passcode: false,
        };
      }
    } else if (namespaceCounts.has(requestedAlbum)) {
      unlockedAlbum = {
        name: requestedAlbum,
        display_name: requestedAlbum,
        count: faceCount,
        visibility: 'public',
        requires_passcode: false,
      };
    } else {
      linkError = 'Không tìm thấy giải chạy theo đường dẫn này.';
      linkErrorCode = 'NOT_FOUND';
    }
  }

  return jsonResponse(
    {
      albums: visibleAlbums,
      settings,
      viewer,
      unlocked_album: unlockedAlbum,
      link_error: linkError,
      link_error_code: linkErrorCode,
      source,
    },
    200,
    { 'Cache-Control': 'no-store' }
  );
};
