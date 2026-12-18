import { Env, errorResponse, isLocalRequest } from '../types';
import { ensureAdminSchema, normalizeTier, PhotographerTier } from './db';

export type AdminRole = 'super_admin' | 'photographer';

export interface AdminUserRow {
  id: number;
  username: string;
  display_name: string;
  email?: string;
  password_hash: string;
  role: AdminRole;
  tier?: PhotographerTier;
  api_key?: string;
  expires_at?: string;
  is_active: number;
  created_at: string;
  last_login_at: string | null;
}

export interface SessionUser {
  id: number;
  username: string;
  display_name: string;
  email: string;
  role: AdminRole;
  tier: PhotographerTier;
  api_key: string;
  expires_at: string;
}

const SESSION_COOKIE_NAME = 'runrooe_admin_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 giờ
const PBKDF2_ITERATIONS = 100_000;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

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

function getSigningSecret(env: Env, request?: Request): string {
  const explicit = env.SESSION_SECRET?.trim();
  if (explicit) return explicit;
  const fallback = env.PINECONE_API_KEY?.trim();
  if (fallback) return `runrooe-session::${fallback}`;
  if (request && isLocalRequest(request)) {
    return 'runrooe-local-dev-only-secret';
  }
  throw new Error('MISSING_SESSION_SECRET');
}

export function validatePasswordInput(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Mật khẩu phải dài tối thiểu ${MIN_PASSWORD_LENGTH} ký tự.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Mật khẩu không được vượt quá ${MAX_PASSWORD_LENGTH} ký tự.`;
  }
  return null;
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
  if (password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
    return false;
  }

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

export async function createSessionToken(
  user: Pick<SessionUser, 'id' | 'username' | 'role'>,
  env: Env,
  request?: Request
): Promise<string> {
  const payload = {
    uid: user.id,
    u: user.username,
    r: user.role,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encodedPayload = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const sig = await signHmac(encodedPayload, getSigningSecret(env, request));
  return `${encodedPayload}.${toBase64Url(sig)}`;
}

async function verifySessionToken(
  token: string,
  env: Env,
  request?: Request
): Promise<{ uid: number; u: string; r: AdminRole } | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSig] = parts;

  try {
    const expectedSig = await signHmac(encodedPayload, getSigningSecret(env, request));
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

function readCookie(request: Request, name: string): string | null {
  const cookieHeader = request.headers.get('Cookie');
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) {
      try {
        return decodeURIComponent(rest.join('='));
      } catch {
        return null;
      }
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

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(input));
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export async function getAuthenticatedUser(
  request: Request,
  env: Env
): Promise<SessionUser | null> {
  if (!env.ADMIN_DB) return null;
  const token = readCookie(request, SESSION_COOKIE_NAME);
  if (!token) return null;

  const claims = await verifySessionToken(token, env, request);
  if (!claims) return null;

  await ensureAdminSchema(env.ADMIN_DB);
  const row = await env.ADMIN_DB.prepare(
    'SELECT id, username, display_name, email, role, tier, api_key, expires_at, is_active FROM users WHERE id = ?'
  )
    .bind(claims.uid)
    .first<
      Pick<
        AdminUserRow,
        'id' | 'username' | 'display_name' | 'email' | 'role' | 'tier' | 'api_key' | 'expires_at' | 'is_active'
      >
    >();

  if (!row || row.is_active !== 1) return null;

  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    email: (row.email || '').trim().toLowerCase(),
    role: row.role,
    tier: normalizeTier(row.tier),
    api_key: (row.api_key || '').trim(),
    expires_at: (row.expires_at || '').trim(),
  };
}

export async function requireAdmin(
  request: Request,
  env: Env,
  requiredRole?: AdminRole
): Promise<{ user: SessionUser } | { error: Response }> {
  if (!env.ADMIN_DB) {
    return {
      error: errorResponse(
        'Chưa gắn Cloudflare D1 database (binding ADMIN_DB) cho trang quản trị.',
        503,
        'MISSING_D1'
      ),
    };
  }

  const user = await getAuthenticatedUser(request, env);
  if (!user) {
    return {
      error: errorResponse('Vui lòng đăng nhập quản trị viên.', 401, 'UNAUTHORIZED'),
    };
  }

  if (requiredRole === 'super_admin' && user.role !== 'super_admin') {
    return {
      error: errorResponse('Chức năng này chỉ dành cho Super Admin.', 403, 'FORBIDDEN'),
    };
  }

  return { user };
}

export function getWebhookSecret(env: Env): string {
  const explicit = env.INDEX_WEBHOOK_SECRET?.trim();
  if (explicit) return explicit;
  return getSigningSecret(env);
}
