import { Env, jsonResponse } from '../types';
import {
  AlbumAccessMeta,
  AlbumVisibility,
  DonateMode,
  TIER_POLICIES,
  WatermarkPosition,
  getAlbumAccessMap,
  getAppSettings,
  isDateExpired,
  resolveEffectiveTier,
  resolvePublicCoverUrl,
  resolvePublicWatermarkUrl,
} from '../lib/db';
import { getAuthenticatedUser } from '../lib/auth';
import {
  canViewPrivateAlbum,
  isAdminOrOwner,
  isValidUnlistedKey,
} from '../lib/access';
import { countPineconeNamespacePhotos, fetchPineconeStats } from '../lib/pinecone';

interface AlbumWatermarkPublic {
  url: string;
  position: WatermarkPosition;
  opacity: number;
  scale: number;
}

interface AlbumDonatePublic {
  bank_code: string;
  account_no: string;
  account_name: string;
  message: string;
  mode: DonateMode;
}

interface AlbumSummary {
  name: string;
  display_name?: string;
  event_date?: string;
  is_pinned?: boolean;
  cover_image_url?: string;
  photo_count?: number;
  face_count?: number;
  count?: number;
  visibility?: AlbumVisibility;
  requires_passcode?: boolean;
  watermark?: AlbumWatermarkPublic;
  donate?: AlbumDonatePublic;
}

function buildPublicWatermark(
  meta: AlbumAccessMeta | undefined,
  globalEnabled: boolean,
  accessKey?: string
): AlbumWatermarkPublic | undefined {
  if (!globalEnabled || !meta || !meta.watermark_enabled || !meta.watermark_ref) {
    return undefined;
  }
  const url = resolvePublicWatermarkUrl(meta.id, meta.watermark_ref, meta.updated_at, accessKey);
  if (!url) return undefined;
  return {
    url,
    position: meta.watermark_position,
    opacity: meta.watermark_opacity,
    scale: meta.watermark_scale,
  };
}

function buildPublicDonate(
  meta: AlbumAccessMeta | undefined,
  globalEnabled: boolean,
  tiersEnabled: boolean
): AlbumDonatePublic | undefined {
  if (!globalEnabled || !meta || !meta.donate_enabled) return undefined;
  if (!meta.donate_bank_code || !meta.donate_account_no) return undefined;
  let mode: DonateMode = 'full';
  if (tiersEnabled) {
    const effTier = resolveEffectiveTier(meta.owner_tier, meta.owner_expires_at, meta.owner_role);
    mode = TIER_POLICIES[effTier].donateMode;
  }
  return {
    bank_code: meta.donate_bank_code,
    account_no: meta.donate_account_no,
    account_name: meta.donate_account_name,
    message: meta.donate_message,
    mode,
  };
}

function resolveAlbumPhotoCount(meta?: AlbumAccessMeta): number | undefined {
  if (!meta) return undefined;
  const total = meta.total_photos > 0 ? meta.total_photos : meta.indexed_photos;
  return total > 0 ? total : undefined;
}

function parseDefaultAlbums(raw?: string): AlbumSummary[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((name) => ({ name, display_name: name, visibility: 'public' as const }));
}

let lastBgPineconeSyncAt = 0;
const BG_PINECONE_SYNC_INTERVAL_MS = 10 * 60 * 1000;

async function syncMissingPineconeAlbumsToD1(
  env: Env,
  accessMap: Map<string, AlbumAccessMeta>
): Promise<void> {
  if (!env.ADMIN_DB) return;
  try {
    const pcStats = await fetchPineconeStats(env, 8000);
    if (!pcStats.ok) return;
    for (const [nsName, faceCount] of Object.entries(pcStats.namespaces)) {
      if (faceCount <= 0) continue;
      const existing = accessMap.get(nsName);
      if (!existing) {
        const photoCount = (await countPineconeNamespacePhotos(env, nsName)) ?? 0;
        await env.ADMIN_DB.prepare(
          `INSERT OR IGNORE INTO albums
            (album_name, drive_folder_id, drive_url, status, total_photos, indexed_photos, indexed_faces, created_by, completed_at)
           VALUES (?, '', '', 'done', ?, ?, ?, 'system-sync', datetime('now'))`
        )
          .bind(nsName, photoCount, photoCount, faceCount)
          .run();
      } else if (
        existing.total_photos === 0 &&
        existing.indexed_photos === 0 &&
        existing.indexed_faces === 0
      ) {
        const photoCount = (await countPineconeNamespacePhotos(env, nsName)) ?? 0;
        await env.ADMIN_DB.prepare(
          `UPDATE albums
           SET total_photos = ?, indexed_photos = ?, indexed_faces = ?, updated_at = datetime('now')
           WHERE id = ? AND total_photos = 0 AND indexed_photos = 0`
        )
          .bind(photoCount, photoCount, faceCount, existing.id)
          .run();
      }
    }
  } catch {
    // Đồng bộ nền không ảnh hưởng request chính
  }
}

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

  // Đọc trực tiếp danh sách giải đã có ảnh từ Cloudflare D1 (~50ms, bỏ qua hop Pinecone Mỹ ~1.5s)
  const d1ReadyAlbums = Array.from(accessMap.values()).filter(
    (meta) => meta.total_photos > 0 || meta.indexed_photos > 0 || meta.indexed_faces > 0
  );

  const namespaceCounts = new Map<string, number>();
  let source = 'd1';
  let rawList: Array<{ name: string; count?: number }> = [];

  if (d1ReadyAlbums.length > 0) {
    rawList = d1ReadyAlbums.map((meta) => {
      if (meta.indexed_faces > 0) {
        namespaceCounts.set(meta.album_name, meta.indexed_faces);
      }
      return {
        name: meta.album_name,
        count: meta.indexed_faces > 0 ? meta.indexed_faces : undefined,
      };
    });

    // Đồng bộ nền các giải legacy/mới từ Pinecone về D1 tối đa 1 lần/10 phút (không làm chậm response)
    const now = Date.now();
    if (env.ADMIN_DB && now - lastBgPineconeSyncAt > BG_PINECONE_SYNC_INTERVAL_MS) {
      lastBgPineconeSyncAt = now;
      context.waitUntil(syncMissingPineconeAlbumsToD1(env, accessMap));
    }
  } else {
    // Fallback chỉ khi D1 chưa có dữ liệu (cài đặt mới hoặc chưa gắn ADMIN_DB)
    const pcStats = await fetchPineconeStats(env);
    for (const [ns, cnt] of Object.entries(pcStats.namespaces)) {
      namespaceCounts.set(ns, cnt);
    }
    source = namespaceCounts.size > 0 ? 'pinecone_namespaces' : 'fallback';
    rawList =
      namespaceCounts.size > 0
        ? Array.from(namespaceCounts.entries()).map(([name, count]) => ({ name, count }))
        : fallbackAlbums;

    if (env.ADMIN_DB && namespaceCounts.size > 0) {
      for (const item of rawList) {
        const meta = accessMap.get(item.name);
        if (meta && meta.total_photos === 0 && meta.indexed_photos === 0 && (item.count ?? 0) > 0) {
          const counted = await countPineconeNamespacePhotos(env, item.name);
          if (counted && counted > 0) {
            meta.total_photos = counted;
            meta.indexed_photos = counted;
            try {
              await env.ADMIN_DB.prepare(
                `UPDATE albums
                 SET total_photos = ?, indexed_photos = ?, updated_at = datetime('now')
                 WHERE id = ? AND total_photos = 0 AND indexed_photos = 0`
              )
                .bind(counted, counted, meta.id)
                .run();
            } catch {
              // Không chặn API nếu ghi D1 lỗi tạm thời
            }
          }
          break;
        }
      }
    }
  }

  const visibleWithMeta: Array<{
    item: AlbumSummary;
    id: number;
    eventDate: string;
    pinned: boolean;
  }> = [];

  for (const item of rawList) {
    const meta = accessMap.get(item.name);
    const staffBypass = meta ? isAdminOrOwner(meta, sessionUser) : false;
    // Ẩn giải chưa được duyệt hoặc đã quá hạn (khi bật enable_auto_expire) đối với khách
    if (meta && !staffBypass) {
      if (meta.approval_status !== 'active') continue;
      if (settings.enable_auto_expire && isDateExpired(meta.expires_at)) continue;
    }

    const coverUrl = meta
      ? resolvePublicCoverUrl(meta.id, meta.cover_ref, meta.updated_at)
      : '';
    const photoCount = resolveAlbumPhotoCount(meta);
    const faceCount = item.count;
    const watermark = buildPublicWatermark(meta, settings.enable_watermark);
    const donate = buildPublicDonate(meta, settings.enable_donate, settings.enable_tiers);

    if (!meta || meta.visibility === 'public') {
      visibleWithMeta.push({
        item: {
          name: item.name,
          display_name: meta?.display_name || item.name,
          event_date: meta?.event_date || '',
          is_pinned: Boolean(meta?.is_pinned),
          cover_image_url: coverUrl,
          photo_count: photoCount,
          face_count: faceCount,
          count: photoCount ?? faceCount,
          visibility: 'public',
          ...(watermark ? { watermark } : {}),
          ...(donate ? { donate } : {}),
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
            photo_count: photoCount,
            face_count: faceCount,
            count: photoCount ?? faceCount,
            visibility: 'private',
            ...(watermark ? { watermark } : {}),
            ...(donate ? { donate } : {}),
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
    const photoCount = resolveAlbumPhotoCount(meta);

    if (meta) {
      const staffBypass = isAdminOrOwner(meta, sessionUser);
      if (!staffBypass && meta.approval_status !== 'active') {
        linkError = 'Giải chạy này đang chờ Quản trị viên phê duyệt hiển thị.';
        linkErrorCode = 'NOT_FOUND';
      } else if (!staffBypass && settings.enable_auto_expire && isDateExpired(meta.expires_at)) {
        linkError = 'Giải chạy này đã hết hạn lưu trữ công khai.';
        linkErrorCode = 'NOT_FOUND';
      } else {
        const label = meta.display_name || meta.album_name;
        const donate = buildPublicDonate(meta, settings.enable_donate, settings.enable_tiers);
        if (meta.visibility === 'unlisted') {
          const keyValid = isValidUnlistedKey(meta, requestedKey);

          if (staffBypass || keyValid) {
            const effKey = requestedKey || meta.access_token;
            const watermark = buildPublicWatermark(meta, settings.enable_watermark, effKey);
            unlockedAlbum = {
              name: meta.album_name,
              display_name: label,
              event_date: meta.event_date || '',
              is_pinned: Boolean(meta.is_pinned),
              cover_image_url: resolvePublicCoverUrl(
                meta.id,
                meta.cover_ref,
                meta.updated_at,
                effKey
              ),
              photo_count: photoCount,
              face_count: faceCount,
              count: photoCount ?? faceCount,
              visibility: 'unlisted',
              requires_passcode: Boolean(meta.access_passcode) && !staffBypass,
              ...(watermark ? { watermark } : {}),
              ...(donate ? { donate } : {}),
            };
          } else {
            linkError = 'Đường dẫn truy cập giải nội bộ không hợp lệ hoặc đã bị thu hồi.';
            linkErrorCode = 'INVALID_LINK';
          }
        } else if (meta.visibility === 'private') {
          if (canViewPrivateAlbum(meta, sessionUser)) {
            const watermark = buildPublicWatermark(meta, settings.enable_watermark);
            unlockedAlbum = {
              name: meta.album_name,
              display_name: label,
              event_date: meta.event_date || '',
              is_pinned: Boolean(meta.is_pinned),
              cover_image_url: resolvePublicCoverUrl(meta.id, meta.cover_ref, meta.updated_at),
              photo_count: photoCount,
              face_count: faceCount,
              count: photoCount ?? faceCount,
              visibility: 'private',
              requires_passcode: false,
              ...(watermark ? { watermark } : {}),
              ...(donate ? { donate } : {}),
            };
          } else {
            linkError =
              'Giải chạy này ở chế độ Riêng tư — vui lòng đăng nhập tài khoản nội bộ tại trang quản trị.';
            linkErrorCode = 'AUTH_REQUIRED';
          }
        } else {
          const watermark = buildPublicWatermark(meta, settings.enable_watermark);
          unlockedAlbum = {
            name: meta.album_name,
            display_name: label,
            event_date: meta.event_date || '',
            is_pinned: Boolean(meta.is_pinned),
            cover_image_url: resolvePublicCoverUrl(meta.id, meta.cover_ref, meta.updated_at),
            photo_count: photoCount,
            face_count: faceCount,
            count: photoCount ?? faceCount,
            visibility: 'public',
            requires_passcode: false,
            ...(watermark ? { watermark } : {}),
            ...(donate ? { donate } : {}),
          };
        }
      }
    } else if (namespaceCounts.has(requestedAlbum)) {
      unlockedAlbum = {
        name: requestedAlbum,
        display_name: requestedAlbum,
        face_count: faceCount,
        count: faceCount,
        visibility: 'public',
        requires_passcode: false,
      };
    } else {
      linkError = 'Không tìm thấy giải chạy theo đường dẫn này.';
      linkErrorCode = 'NOT_FOUND';
    }
  }

  const isPublicCacheable = !sessionUser && !requestedAlbum;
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
    {
      'Cache-Control': isPublicCacheable
        ? 'public, max-age=15, s-maxage=30, stale-while-revalidate=120'
        : 'private, no-store',
    }
  );
};
