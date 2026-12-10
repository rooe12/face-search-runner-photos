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
}

export function isAdminOrOwner(
  album: Pick<AlbumPermissionSubject, 'created_by'>,
  user: SessionUser | null
): boolean {
  if (!user) return false;
  return user.role === 'super_admin' || user.username === (album.created_by || '');
}

export function canViewPrivateAlbum(
  album: Pick<AlbumPermissionSubject, 'private_scope' | 'created_by'>,
  user: SessionUser | null
): boolean {
  if (!user) return false;
  const scope = normalizePrivateScope(album.private_scope);
  if (scope === 'owner_only') {
    return isAdminOrOwner(album, user);
  }
  return true;
}

export function canManageAlbum(
  album: Pick<AlbumPermissionSubject, 'visibility' | 'private_scope' | 'created_by'>,
  user: SessionUser
): boolean {
  if (user.role === 'super_admin') return true;
  if (
    normalizeVisibility(album.visibility) === 'private' &&
    normalizePrivateScope(album.private_scope) === 'owner_only'
  ) {
    return (album.created_by || '') === user.username;
  }
  return true;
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
    return isAdminOrOwner(album, user) || isValidUnlistedKey(album, providedKey);
  }
  if (vis === 'private') {
    return canViewPrivateAlbum(album, user);
  }
  return false;
}
