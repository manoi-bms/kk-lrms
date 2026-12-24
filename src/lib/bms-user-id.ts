// Edge-safe: imported by auth.config.ts, which the middleware loads, so this
// uses the global Web Crypto and no Node module.

const PREFIX = 'bms:';

export interface BmsUserIdentityKey {
  userCid?: string | null;
  hospitalCode?: string | null;
  name?: string | null;
}

/**
 * Derive an opaque, non-reversible user identifier for BMS sessions (P0-1).
 * NEVER use the raw BMS `sessionId` as `user.id`, because `user.id` is shared
 * across presence (`/api/online-users`), video-call directories, and audit logs.
 * 28 chars (`bms:` + 24 hex) fits `audit_logs.user_id VARCHAR(36)` and stays
 * deterministic per person across BMS sessions.
 */
export async function deriveBmsUserId(identity: BmsUserIdentityKey): Promise<string> {
  const stableKey =
    identity.userCid?.trim() ||
    [identity.hospitalCode?.trim(), identity.name?.trim()].filter(Boolean).join(':');
  const material = stableKey || crypto.randomUUID();
  const secret =
    process.env.ENCRYPTION_KEY ||
    process.env.NEXTAUTH_SECRET ||
    'kk-lrms-fallback-bms-user-id-salt';
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(`bms-user:${material}`));
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${PREFIX}${hex.slice(0, 24)}`;
}

/**
 * Sign-ins from before deriveBmsUserId carry the raw BMS session id, and an
 * open tab keeps renewing them, so they are converted each time they are read.
 */
export async function safeUserId(
  id: string,
  authProvider: string | undefined,
  identity: BmsUserIdentityKey,
): Promise<string> {
  return authProvider === 'bms' && !id.startsWith(PREFIX) ? deriveBmsUserId(identity) : id;
}
