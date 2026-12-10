import { Env, jsonResponse } from '../types';
import { ensureAdminSchema } from './db';

export type AdminRole = 'super_admin' | 'photographer';

export interface AdminUserRow {
  id: number;
  username: string;
  display_name: string;
  password_hash: string;
  role: AdminRole;
  is_active: number;
  created_at: string;
  last_login_at: string | null;
}

export interface SessionUser {
  id: number;
  username: string;
  display_name: string;
  role: AdminRole;
}

export const SESSION_COOKIE_NAME = 'runrooe_admin_session';
const LEGACY_SESSION_COOKIE_NAME = 'runsnap_admin_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 giờ
const PBKDF2_ITERATIONS = 100_000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function getSigningSecret(env: Env): string {
  const explicit = env.SESSION_SECRET?.trim();
  if (explicit) return explicit;
  const fallback = env.PINECONE_API_KEY?.trim();
  if (fallback) return `runsnap-session::${fallback}`;
  return 'runsnap-local-dev-secret-change-in-prod';
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt,
      iterations: PBKDF2_ITERATIONS,
    },
    keyMaterial,
    256
  );
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${toBase64Url(salt)}$${toBase64Url(
    new Uint8Array(derived)
  )}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;

  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 10_000) return false;

  const salt = fromBase64Url(parts[2]);
  const expected = fromBase64Url(parts[3]);

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: salt.buffer as ArrayBuffer,
      iterations,
    },
    keyMaterial,
    expected.length * 8
  );

  return constantTimeEqual(new Uint8Array(derived), expected);
}

async function signHmac(message: string, secret: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return new Uint8Array(sig);
}

export async function createSessionToken(user: SessionUser, env: Env): Promise<string> {
  const payload = {
    uid: user.id,
    u: user.username,
    r: user.role,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encodedPayload = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const sig = await signHmac(encodedPayload, getSigningSecret(env));
  return `${encodedPayload}.${toBase64Url(sig)}`;
}

export async function verifySessionToken(
  token: string,
  env: Env
): Promise<{ uid: number; u: string; r: AdminRole } | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSig] = parts;

  try {
    const expectedSig = await signHmac(encodedPayload, getSigningSecret(env));
    const providedSig = fromBase64Url(encodedSig);
    if (!constantTimeEqual(expectedSig, providedSig)) return null;

    const payload = JSON.parse(decoder.decode(fromBase64Url(encodedPayload))) as {
      uid?: number;
      u?: string;
      r?: AdminRole;
      exp?: number;
    };
    if (!payload.uid || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      uid: payload.uid,
      u: payload.u || '',
      r: payload.r === 'super_admin' ? 'super_admin' : 'photographer',
    };
  } catch {
    return null;
  }
}

export function readCookie(request: Request, name: string): string | null {
  const cookieHeader = request.headers.get('Cookie');
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

export function buildSessionCookieHeader(token: string, request: Request): string {
  const isHttps = new URL(request.url).protocol === 'https:';
  const secureFlag = isHttps ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(
    token
  )}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}${secureFlag}`;
}

export function buildLogoutCookieHeader(request: Request): string {
  const isHttps = new URL(request.url).protocol === 'https:';
  const secureFlag = isHttps ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`;
}

export async function getAuthenticatedUser(
  request: Request,
  env: Env
): Promise<SessionUser | null> {
  if (!env.ADMIN_DB) return null;
  const token =
    readCookie(request, SESSION_COOKIE_NAME) || readCookie(request, LEGACY_SESSION_COOKIE_NAME);
  if (!token) return null;

  const claims = await verifySessionToken(token, env);
  if (!claims) return null;

  await ensureAdminSchema(env.ADMIN_DB);
  const row = await env.ADMIN_DB.prepare(
    'SELECT id, username, display_name, role, is_active FROM users WHERE id = ?'
  )
    .bind(claims.uid)
    .first<Pick<AdminUserRow, 'id' | 'username' | 'display_name' | 'role' | 'is_active'>>();

  if (!row || row.is_active !== 1) return null;

  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    role: row.role,
  };
}

export async function requireAdmin(
  request: Request,
  env: Env,
  requiredRole?: AdminRole
): Promise<{ user: SessionUser } | { error: Response }> {
  if (!env.ADMIN_DB) {
    return {
      error: jsonResponse(
        {
          error: 'Chưa gắn Cloudflare D1 database (binding ADMIN_DB) cho trang quản trị.',
          code: 'MISSING_D1',
        },
        503
      ),
    };
  }

  const user = await getAuthenticatedUser(request, env);
  if (!user) {
    return {
      error: jsonResponse({ error: 'Vui lòng đăng nhập quản trị viên.', code: 'UNAUTHORIZED' }, 401),
    };
  }

  if (requiredRole === 'super_admin' && user.role !== 'super_admin') {
    return {
      error: jsonResponse(
        { error: 'Chức năng này chỉ dành cho Super Admin.', code: 'FORBIDDEN' },
        403
      ),
    };
  }

  return { user };
}

export function getWebhookSecret(env: Env): string {
  return env.INDEX_WEBHOOK_SECRET?.trim() || getSigningSecret(env);
}
