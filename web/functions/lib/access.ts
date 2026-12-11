import { SessionUser } from './auth';
import {
  normalizePrivateScope,
  normalizeVisibility,
  timingSafeEqualStr,
} from './db';

export interface AlbumPermissionSubject {
  visibility?: string;
  private_scope?: string;
  access_token?: string;
  access_passcode?: string;
  created_by?: string;
  collaborators?: string[];
}

export function isAdminOrOwner(
  album: Pick<AlbumPermissionSubject, 'created_by'>,
  user: SessionUser | null
): boolean {
  if (!user) return false;
  if (user.role === 'super_admin') return true;
  return (album.created_by || '').trim().toLowerCase() === user.username.trim().toLowerCase();
}

export function isAlbumCollaborator(
  album: Pick<AlbumPermissionSubject, 'collaborators'>,
  user: SessionUser | null
): boolean {
  if (!user || !Array.isArray(album.collaborators) || album.collaborators.length === 0) {
    return false;
  }
  const uname = user.username.trim().toLowerCase();
  return album.collaborators.some((c) => c.trim().toLowerCase() === uname);
}

export function canViewPrivateAlbum(
  album: Pick<AlbumPermissionSubject, 'private_scope' | 'created_by' | 'collaborators'>,
  user: SessionUser | null
): boolean {
  if (!user) return false;
  const scope = normalizePrivateScope(album.private_scope);
  if (scope === 'owner_only') {
    return isAdminOrOwner(album, user) || isAlbumCollaborator(album, user);
  }
  return true;
}

/**
 * Mô hình B (Tách biệt + Mời cộng tác):
 * Trong trang Admin, chỉ Super Admin, người tạo giải (owner) hoặc cộng tác viên được mời
 * mới nhìn thấy giải chạy và được phép nạp link Drive vào giải đó.
 */
export function canManageAlbum(
  album: Pick<AlbumPermissionSubject, 'created_by' | 'collaborators'>,
  user: SessionUser
): boolean {
  return isAdminOrOwner(album, user) || isAlbumCollaborator(album, user);
}

export function isValidUnlistedKey(
  album: Pick<AlbumPermissionSubject, 'access_token'>,
  providedKey: string
): boolean {
  const expected = (album.access_token || '').trim();
  const actual = providedKey.trim();
  if (!expected || !actual) return false;
  return timingSafeEqualStr(actual, expected);
}

/**
 * Kiểm tra quyền xem tài nguyên (ảnh bìa, ảnh gốc) thuộc một giải chạy.
 */
export function canAccessAlbumMedia(
  album: AlbumPermissionSubject,
  user: SessionUser | null,
  providedKey = ''
): boolean {
  const vis = normalizeVisibility(album.visibility);
  if (vis === 'public') return true;
  if (vis === 'unlisted') {
    return (
      isAdminOrOwner(album, user) ||
      isAlbumCollaborator(album, user) ||
      isValidUnlistedKey(album, providedKey)
    );
  }
  if (vis === 'private') {
    return canViewPrivateAlbum(album, user);
  }
  return false;
}
