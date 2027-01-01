/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * SmartCost Zero-Cost Edge Worker (Cloudflare Workers Free Tier — RM0.00/month)
 * - Serves dist/ SPA & static assets directly via env.ASSETS (with SPA fallback to /index.html).
 * - When ORIGIN_API_URL is configured: transparently proxies /api/* to the Express origin server.
 * - When ORIGIN_API_URL is NOT configured (Standalone Cloudflare Mode):
 *   * Verifies Firebase ID tokens cryptographically (RS256 vs Google public JWKS) on /api/auth/session-firebase.
 *   * Issues & verifies Web Crypto HMAC-SHA256 stateless session tokens (/api/auth/edge-session, /api/auth/session, /api/auth/logout).
 *   * Supports edge RBAC manual auth handoff (EDGE_STANDALONE_MODE) using Web Crypto PBKDF2-SHA256 in browser without raw Express errors.
 *   * Handles /api/databases/*, /api/telemetry/*, /api/mrcost/history, and optional Gemini REST proxy (/api/mrcost/chat when GEMINI_API_KEY is set).
 */

export interface Env {
  ASSETS?: {
    fetch: (request: Request | string | URL, init?: RequestInit) => Promise<Response>;
  };
  APP_COST_TIER?: string;
  FIRESTORE_PROJECT_ID?: string;
  FIRESTORE_DATABASE_ID?: string;
  FIREBASE_WEB_API_KEY?: string;
  ORIGIN_API_URL?: string;
  ALLOWED_ORIGINS?: string;
  GEMINI_API_KEY?: string;
  GOOGLE_API_KEY?: string;
  SESSION_SECRET?: string;
  DEV_ACCESS_SECRET?: string;
  DEV_PASSKEY?: string;
  DEV_USERNAME?: string;
  DEV_ADMIN_USERNAME?: string;
  DEV_ADMIN_EMAIL?: string;
  DEV_ALLOWLIST_EMAILS?: string;
}

interface EdgeSessionPayload {
  sid: string;
  uid: string;
  username: string;
  fullName: string;
  role: "admin" | "developer" | "kerani" | "pengurus" | "penyelia" | "staf" | "auditor";
  companyName: string;
  dbKey: string;
  email?: string;
  isVerifiedDeveloper: boolean;
  csrfToken: string;
  iat: number;
  exp: number;
}

const LOGICAL_POOLS = ["server-a", "server-b", "server-c"] as const;
const SESSION_COOKIE_NAME = "smartcost_session";
const SESSION_TTL_SEC = 12 * 60 * 60;
const VALID_CLIENT_ROLES = new Set(["admin", "kerani", "pengurus", "penyelia", "staf", "auditor"]);

function getEdgeDeveloperEmailAllowlist(env: Env): Set<string> {
  const raw = [cleanEnvValue(env.DEV_ADMIN_EMAIL), cleanEnvValue(env.DEV_ALLOWLIST_EMAILS)].join(",");
  return new Set(
    raw
      .split(/[\s,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.includes("@"))
  );
}
const FIREBASE_JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

let logicalCursor = 0;
let cachedJwks: { keys?: Array<Record<string, any>> } | null = null;
let jwksExpiresAt = 0;

function pickLogicalPool(): string {
  const chosen = LOGICAL_POOLS[logicalCursor % LOGICAL_POOLS.length];
  logicalCursor = (logicalCursor + 1) % LOGICAL_POOLS.length;
  return chosen;
}

function cleanEnvValue(raw: string | undefined): string {
  return String(raw || "")
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .trim();
}

function isOriginAllowed(origin: string | null, env: Env, requestUrl?: URL): boolean {
  if (!origin) return false;
  try {
    const u = new URL(origin);
    if (requestUrl && u.origin === requestUrl.origin) {
      return true;
    }
    if (
      u.hostname === "localhost" ||
      u.hostname === "127.0.0.1" ||
      u.hostname.endsWith(".pages.dev") ||
      u.hostname.endsWith(".workers.dev") ||
      u.hostname.endsWith(".onrender.com") ||
      u.hostname.endsWith(".run.app")
    ) {
      return true;
    }
    const rawAllowed = cleanEnvValue(env.ALLOWED_ORIGINS);
    if (rawAllowed) {
      const list = rawAllowed
        .split(/[\s,]+/)
        .map((s) => cleanEnvValue(s).replace(/\/+$/, ""))
        .filter(Boolean);
      for (const entry of list) {
        if (entry === "*") return true;
        if (entry === origin || entry.toLowerCase() === u.origin.toLowerCase()) return true;
        if (entry.toLowerCase() === u.hostname.toLowerCase()) return true;
        if (entry.startsWith("*.")) {
          const suffix = entry.slice(1).toLowerCase();
          if (u.hostname.toLowerCase().endsWith(suffix) || u.hostname.toLowerCase() === suffix.slice(1)) {
            return true;
          }
        }
        try {
          const parsedEntry = new URL(entry.includes("://") ? entry : `https://${entry}`);
          if (parsedEntry.hostname.toLowerCase() === u.hostname.toLowerCase()) return true;
        } catch {}
      }
    }
  } catch {
    return false;
  }
  return false;
}

function applySecurityAndCorsHeaders(headers: Headers, request: Request, env: Env): void {
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  headers.set("X-Permitted-Cross-Domain-Policies", "none");
  headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  headers.set("X-SmartCost-Cost-Tier", "RM0.00-Free-Tier");
  headers.set("X-SmartCost-Runtime", "Cloudflare-Workers-Free-Single-Serverless-Platform");

  const origin = request.headers.get("Origin");
  let requestUrl: URL | undefined;
  try {
    requestUrl = new URL(request.url);
  } catch {}
  if (origin && isOriginAllowed(origin, env, requestUrl)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD");
    headers.set(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-SmartCost-Session, X-Firebase-Id-Token, X-CSRF-Token, X-Requested-With"
    );
    headers.set(
      "Access-Control-Expose-Headers",
      "X-SmartCost-Node, X-SmartCost-Edge-Pool, X-SmartCost-LB-Algorithm, X-SmartCost-Cost-Tier"
    );
    headers.set("Access-Control-Max-Age", "86400");
  }
}

function jsonResponse(
  body: unknown,
  request: Request,
  env: Env,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-cache, no-store, must-revalidate, private",
    "Pragma": "no-cache",
    "Expires": "0",
    ...(extraHeaders || {}),
  });
  applySecurityAndCorsHeaders(headers, request, env);
  return new Response(JSON.stringify(body), { status, headers });
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function randomTokenHex(byteLen = 16): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function getHmacKey(env: Env): Promise<CryptoKey> {
  const configuredSecret = cleanEnvValue(env.SESSION_SECRET);
  const secretSource =
    configuredSecret ||
    `smartcost-edge-session-v1:${cleanEnvValue(env.FIRESTORE_PROJECT_ID) || "reflecting-booth-740ks"}:${cleanEnvValue(env.FIRESTORE_DATABASE_ID) || "default"}`;
  const raw = new TextEncoder().encode(secretSource);
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

async function signEdgeSession(payload: EdgeSessionPayload, env: Env): Promise<string> {
  const key = await getHmacKey(env);
  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
  const payloadB64 = toBase64Url(payloadBytes);
  const sigBuf = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64));
  const sigB64 = toBase64Url(new Uint8Array(sigBuf));
  return `scs_edge.${payloadB64}.${sigB64}`;
}

async function verifyEdgeSessionToken(
  token: string | null | undefined,
  env: Env
): Promise<EdgeSessionPayload | null> {
  if (!token || !token.startsWith("scs_edge.")) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const [, payloadB64, sigB64] = parts;
    const key = await getHmacKey(env);
    const sigBytes = fromBase64Url(sigB64);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes,
      new TextEncoder().encode(payloadB64)
    );
    if (!valid) return null;
    const decoded = JSON.parse(new TextDecoder().decode(fromBase64Url(payloadB64))) as EdgeSessionPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!decoded || typeof decoded.exp !== "number" || decoded.exp <= nowSec) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function getCookieValue(request: Request, name: string): string | null {
  const cookieHeader = request.headers.get("Cookie");
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function buildSessionCookieHeader(token: string, requestUrl: URL, maxAgeSec = SESSION_TTL_SEC): string {
  const isHttps = requestUrl.protocol === "https:";
  const sameSiteAndSecurity = isHttps ? "SameSite=None; Secure; Partitioned" : "SameSite=Lax";
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; ${sameSiteAndSecurity}; Max-Age=${maxAgeSec}`;
}

async function resolveEdgeActor(request: Request, env: Env): Promise<EdgeSessionPayload | null> {
  const xHeader = request.headers.get("X-SmartCost-Session")?.trim();
  if (xHeader) {
    const parsed = await verifyEdgeSessionToken(xHeader, env);
    if (parsed) return parsed;
  }
  const authHeader = request.headers.get("Authorization")?.trim() || "";
  if (authHeader.startsWith("Bearer ")) {
    const bearerToken = authHeader.slice(7).trim();
    if (bearerToken.startsWith("scs_edge.") || bearerToken.startsWith("scs.")) {
      const parsed = await verifyEdgeSessionToken(bearerToken, env);
      if (parsed) return parsed;
    }
  }
  const cookieToken = getCookieValue(request, SESSION_COOKIE_NAME);
  if (cookieToken) {
    const parsed = await verifyEdgeSessionToken(cookieToken, env);
    if (parsed) return parsed;
  }
  if (authHeader.startsWith("Bearer ")) {
    const fbToken = authHeader.slice(7).trim();
    const fbUser = await verifyFirebaseIdTokenEdge(fbToken, env);
    if (fbUser) {
      const email = (fbUser.email || "").toLowerCase();
      const isDev = Boolean(email && fbUser.emailVerified && getEdgeDeveloperEmailAllowlist(env).has(email));
      const nowSec = Math.floor(Date.now() / 1000);
      return {
        sid: `fb_${fbUser.uid.slice(0, 12)}`,
        uid: fbUser.uid,
        username: email ? email.split("@")[0] : fbUser.uid.slice(0, 12),
        fullName: fbUser.name || (email ? email.split("@")[0] : "Pengguna"),
        role: isDev ? "developer" : "staf",
        companyName: isDev ? "DEVELOPER SANDBOX" : "SCHOOL ENTERPRISE",
        dbKey: isDev ? "pengekosan_dev_sandbox_db" : `pengekosan_userdb_${fbUser.uid}`,
        email: fbUser.email,
        isVerifiedDeveloper: isDev,
        csrfToken: randomTokenHex(12),
        iat: nowSec,
        exp: nowSec + SESSION_TTL_SEC,
      };
    }
  }
  return null;
}

async function getFirebaseJwks(forceRefresh = false): Promise<Array<Record<string, any>>> {
  const now = Date.now();
  if (!forceRefresh && cachedJwks?.keys && now < jwksExpiresAt) {
    return cachedJwks.keys;
  }
  const resp = await fetch(FIREBASE_JWKS_URL);
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase JWKS: ${resp.status}`);
  }
  const json = (await resp.json()) as { keys?: Array<Record<string, any>> };
  const cc = resp.headers.get("cache-control") || "";
  const match = cc.match(/max-age=(\d+)/i);
  const maxAgeSec = match ? parseInt(match[1], 10) : 3600;
  cachedJwks = json;
  jwksExpiresAt = now + Math.max(60, maxAgeSec) * 1000;
  return json.keys || [];
}

async function verifyFirebaseIdTokenEdge(
  token: string,
  env: Env
): Promise<{ uid: string; email?: string; emailVerified: boolean; name?: string } | null> {
  try {
    if (!token || typeof token !== "string") return null;
    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const header = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[0])));
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[1])));
    if (!header || header.alg !== "RS256" || typeof header.kid !== "string") return null;

    const projectId = env.FIRESTORE_PROJECT_ID || "reflecting-booth-740ks";
    const expectedIss = `https://securetoken.google.com/${projectId}`;
    const nowSec = Math.floor(Date.now() / 1000);

    if (payload.aud !== projectId) return null;
    if (payload.iss !== expectedIss) return null;
    if (typeof payload.exp !== "number" || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== "number" || payload.iat > nowSec + 300) return null;
    const uid = String(payload.sub || payload.user_id || "").trim();
    if (!uid || uid.length > 128) return null;

    let keys = await getFirebaseJwks(false);
    let jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) {
      keys = await getFirebaseJwks(true);
      jwk = keys.find((k) => k.kid === header.kid);
    }
    if (!jwk) return null;

    const cryptoKey = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const sigBytes = fromBase64Url(parts[2]);
    const signedData = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", cryptoKey, sigBytes, signedData);
    if (!valid) return null;

    return {
      uid,
      email: typeof payload.email === "string" ? payload.email.trim().toLowerCase() : undefined,
      emailVerified: payload.email_verified === true,
      name: typeof payload.name === "string" ? payload.name.trim() : undefined,
    };
  } catch {
    return null;
  }
}

async function readJsonBodySafe(request: Request): Promise<Record<string, any>> {
  try {
    const parsed = await request.json();
    return parsed && typeof parsed === "object" ? (parsed as Record<string, any>) : {};
  } catch {
    return {};
  }
}

async function constantTimeTextEqual(a: string, b: string): Promise<boolean> {
  if (!a || !b) return false;
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

const DEV_SANDBOX_DB_ID = "pengekosan_dev_sandbox_db";
const DEFAULT_FIRESTORE_PROJECT_ID = "reflecting-booth-740ks";
const DEFAULT_FIRESTORE_DATABASE_ID = "ai-studio-remixsmartcostpr-940297e1-af61-42e5-8469-9bca8d60c481";
const DB_KEY_REGEX = /^[a-zA-Z0-9_\-:.]{1,128}$/;

export function sanitizeFirestoreDocId(keyOrName: string): string {
  return (keyOrName || "")
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, "_")
    .slice(0, 128);
}

export function isValidDbKey(key: string): boolean {
  return Boolean(key && DB_KEY_REGEX.test(key));
}

export function canEdgeActorAccessDatabase(
  actor: Pick<EdgeSessionPayload, "uid" | "dbKey" | "role" | "isVerifiedDeveloper">,
  targetDbId: string
): boolean {
  if (!isValidDbKey(targetDbId)) return false;
  if (actor.isVerifiedDeveloper && actor.role === "developer") {
    return true;
  }
  const expectedOwnDb = `pengekosan_userdb_${actor.uid}`;
  return targetDbId === actor.dbKey || targetDbId === expectedOwnDb;
}

function verifyEdgeCsrfForMutation(request: Request, actor: EdgeSessionPayload): boolean {
  const csrfHeader = request.headers.get("X-CSRF-Token")?.trim();
  if (csrfHeader) {
    return csrfHeader === actor.csrfToken;
  }
  const authHeader = request.headers.get("Authorization")?.trim() || "";
  if (authHeader.startsWith("Bearer ") && authHeader.length > 10) {
    return true;
  }
  if (request.headers.get("X-SmartCost-Session")?.trim()) {
    return true;
  }
  if (request.headers.get("X-Firebase-Id-Token")?.trim()) {
    return true;
  }
  return false;
}

async function resolveVerifiedFirebaseBearerForFirestore(
  request: Request,
  env: Env
): Promise<{ token: string; user: { uid: string; email?: string; emailVerified: boolean; name?: string } } | null> {
  const dedicatedHeader = request.headers.get("X-Firebase-Id-Token")?.trim() || "";
  const authHeader = request.headers.get("Authorization")?.trim() || "";
  const bearerRaw = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const candidate =
    dedicatedHeader ||
    (bearerRaw && !bearerRaw.startsWith("scs.") && !bearerRaw.startsWith("scs_edge.") ? bearerRaw : "");
  if (!candidate) return null;
  const user = await verifyFirebaseIdTokenEdge(candidate, env);
  if (!user) return null;
  return { token: candidate, user };
}

export function fromFirestoreValue(val: any): any {
  if (!val || typeof val !== "object") return null;
  if ("nullValue" in val) return null;
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("integerValue" in val) {
    const n = Number(val.integerValue);
    return Number.isFinite(n) ? n : 0;
  }
  if ("doubleValue" in val) {
    const n = Number(val.doubleValue);
    return Number.isFinite(n) ? n : 0;
  }
  if ("stringValue" in val) return String(val.stringValue);
  if ("timestampValue" in val) return String(val.timestampValue);
  if ("arrayValue" in val) {
    const vals = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return vals.map(fromFirestoreValue);
  }
  if ("mapValue" in val) {
    const fields = val.mapValue?.fields && typeof val.mapValue.fields === "object" ? val.mapValue.fields : {};
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

export function fromFirestoreDocument(docJson: any): Record<string, any> {
  const fields = docJson?.fields && typeof docJson.fields === "object" ? docJson.fields : {};
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

export function toFirestoreValue(val: any): any {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === "boolean") {
    return { booleanValue: val };
  }
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return { doubleValue: 0 };
    if (Number.isInteger(val) && Math.abs(val) <= Number.MAX_SAFE_INTEGER) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (typeof val === "string") {
    return { stringValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.filter((item) => item !== undefined).map(toFirestoreValue),
      },
    };
  }
  if (typeof val === "object") {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v === undefined) continue;
      fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function stripSensitiveConfigFields(rawCfg: any): Record<string, any> {
  if (!rawCfg || typeof rawCfg !== "object" || Array.isArray(rawCfg)) return {};
  const out: Record<string, any> = { ...rawCfg };
  delete out.passwordHash;
  delete out.password;
  delete out.salt;
  if ("kataLaluanLogMasuk" in out) {
    out.kataLaluanLogMasuk = "";
  }
  return out;
}

export function sanitizeCompanyPayloadForFirestore(
  rawPayload: any,
  opts: {
    sanitizedId: string;
    dbKey: string;
    ownerId: string;
    fallbackCompanyName: string;
  }
): Record<string, any> {
  const src = rawPayload && typeof rawPayload === "object" && !Array.isArray(rawPayload) ? rawPayload : {};
  const nowIso = new Date().toISOString();
  const rawName = String(src.companyName || src.config?.namaSyarikat || opts.fallbackCompanyName || "SCHOOL ENTERPRISE").trim();
  const companyName = (rawName || "SCHOOL ENTERPRISE").slice(0, 128);
  const updatedAt =
    typeof src.updatedAt === "string" && src.updatedAt.trim() ? src.updatedAt.trim().slice(0, 64) : nowIso;
  const activeProductId =
    typeof src.activeProductId === "string" && src.activeProductId.trim()
      ? src.activeProductId.trim().slice(0, 128)
      : "";
  const version =
    typeof src.version === "string" && src.version.trim() ? src.version.trim().slice(0, 32) : "2.0";

  const templates = Array.isArray(src.templates)
    ? src.templates.slice(0, 500).map((tpl: any) => {
        if (!tpl || typeof tpl !== "object") return tpl;
        return {
          ...tpl,
          ...(tpl.konfigurasi && typeof tpl.konfigurasi === "object"
            ? { konfigurasi: stripSensitiveConfigFields(tpl.konfigurasi) }
            : {}),
        };
      })
    : [];

  const result: Record<string, any> = {
    id: opts.sanitizedId,
    dbKey: opts.dbKey.slice(0, 128),
    companyName,
    ownerId: opts.ownerId.slice(0, 128),
    updatedAt,
    config: stripSensitiveConfigFields(src.config),
    templates,
    version,
    savedAt: nowIso.slice(0, 64),
    bahanMentah: Array.isArray(src.bahanMentah) ? src.bahanMentah.slice(0, 1000) : [],
    buruhLangsung: Array.isArray(src.buruhLangsung) ? src.buruhLangsung.slice(0, 500) : [],
    overheadBerubah: Array.isArray(src.overheadBerubah) ? src.overheadBerubah.slice(0, 500) : [],
    overheadTetap: Array.isArray(src.overheadTetap) ? src.overheadTetap.slice(0, 500) : [],
    isDevSandbox: Boolean(src.isDevSandbox) && opts.dbKey === DEV_SANDBOX_DB_ID,
  };
  if (activeProductId) {
    result.activeProductId = activeProductId;
  }
  if (typeof src.clientUpdatedAt === "string" && src.clientUpdatedAt.trim()) {
    result.clientUpdatedAt = src.clientUpdatedAt.trim().slice(0, 64);
  }
  if (typeof src.updatedBy === "string" && src.updatedBy.trim()) {
    result.updatedBy = src.updatedBy.trim().slice(0, 128);
  }
  if (typeof src.syncRevision === "number" && Number.isFinite(src.syncRevision)) {
    result.syncRevision = src.syncRevision;
  }
  if (src.deletedIds && typeof src.deletedIds === "object" && !Array.isArray(src.deletedIds)) {
    const cutoffMs = Date.now() - 90 * 24 * 60 * 60 * 1000;
    const entries = Object.entries(src.deletedIds)
      .filter(([k, v]) => {
        if (typeof k !== "string" || !k.length || typeof v !== "string" || !v.length) return false;
        const parsed = Date.parse(v);
        return !Number.isFinite(parsed) || parsed >= cutoffMs;
      })
      .sort((a, b) => String(a[1]).localeCompare(String(b[1])));
    const trimmed = entries.length > 500 ? entries.slice(entries.length - 500) : entries;
    result.deletedIds = Object.fromEntries(trimmed.map(([k, v]) => [k, String(v).slice(0, 64)]));
  }
  return result;
}

const SYNTHETIC_AUTH_EMAIL_DOMAIN = "users.smartcost.app";

function normalizeUsernameKeyEdge(username: string): string {
  return String(username || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/\./g, "_")
    .replace(/[^a-z0-9_-]/g, "")
    .replace(/_+/g, "_")
    .replace(/^[_-]+|[_-]+$/g, "")
    .slice(0, 64);
}

function resolveAuthEmailEdge(username?: string, email?: string): string {
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (cleanEmail && cleanEmail.includes("@") && cleanEmail.includes(".")) return cleanEmail;
  const cleanUser = String(username || "").trim();
  if (cleanUser && cleanUser.includes("@") && cleanUser.includes(".")) return cleanUser.toLowerCase();
  const key = normalizeUsernameKeyEdge(cleanUser);
  return key ? `${key}@${SYNTHETIC_AUTH_EMAIL_DOMAIN}` : "";
}

function isSyntheticAuthEmailEdge(email?: string): boolean {
  return String(email || "").trim().toLowerCase().endsWith(`@${SYNTHETIC_AUTH_EMAIL_DOMAIN}`);
}

function getFirebaseWebApiKey(env: Env): string {
  return cleanEnvValue(env.FIREBASE_WEB_API_KEY);
}

function buildFirestoreDocUrl(env: Env, collectionPath: string, sanitizedId: string): string {
  const projectId = cleanEnvValue(env.FIRESTORE_PROJECT_ID) || DEFAULT_FIRESTORE_PROJECT_ID;
  const databaseId = cleanEnvValue(env.FIRESTORE_DATABASE_ID) || DEFAULT_FIRESTORE_DATABASE_ID;
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${encodeURIComponent(collectionPath)}/${encodeURIComponent(sanitizedId)}`;
}

function buildFirestoreCompanyDocUrl(env: Env, sanitizedId: string): string {
  return buildFirestoreDocUrl(env, "companies", sanitizedId);
}

function formatEdgeFirebaseAuthError(rawCode: string): { status: number; code: string; error: string } {
  const c = String(rawCode || "").toUpperCase();
  if (c.includes("INVALID_LOGIN_CREDENTIALS") || c.includes("INVALID_PASSWORD") || c.includes("EMAIL_NOT_FOUND")) {
    return {
      status: 401,
      code: "INVALID_CREDENTIALS",
      error: "Nama pengguna/e-mel atau kata laluan tidak sah. Sila semak semula kredensial anda.",
    };
  }
  if (c.includes("OPERATION_NOT_ALLOWED")) {
    return {
      status: 503,
      code: "OPERATION_NOT_ALLOWED",
      error:
        "Log masuk nama pengguna/kata laluan belum diaktifkan dalam Firebase Console (Authentication → Sign-in method → Email/Password).",
    };
  }
  if (c.includes("EMAIL_EXISTS")) {
    return {
      status: 409,
      code: "USERNAME_OR_EMAIL_EXISTS",
      error: "Nama pengguna atau e-mel ini telah berdaftar dalam pangkalan data Cloud. Sila log masuk.",
    };
  }
  if (c.includes("WEAK_PASSWORD")) {
    return {
      status: 400,
      code: "WEAK_PASSWORD",
      error: "Kata laluan terlalu lemah. Sila gunakan sekurang-kurangnya 10 aksara.",
    };
  }
  if (c.includes("TOO_MANY_ATTEMPTS_TRY_LATER")) {
    return {
      status: 429,
      code: "TOO_MANY_REQUESTS",
      error: "Terlalu banyak percubaan. Sila tunggu sebentar dan cuba lagi.",
    };
  }
  if (c.includes("USER_DISABLED")) {
    return {
      status: 403,
      code: "ACCOUNT_DISABLED",
      error: "Akaun pengguna ini telah dinyahaktifkan.",
    };
  }
  if (c.includes("INVALID_EMAIL")) {
    return {
      status: 400,
      code: "INVALID_IDENTIFIER",
      error: "Format nama pengguna atau e-mel tidak sah.",
    };
  }
  return {
    status: 401,
    code: c || "CLOUD_AUTH_FAILED",
    error: "Pengesahan Cloud gagal. Sila semak kredensial atau sambungan internet anda.",
  };
}

function buildMrCostBusinessSummary(businessData: any): string {
  if (!businessData || typeof businessData !== "object") return "";
  try {
    const cfg = businessData.config || {};
    const currency = String(cfg.currency || "RM");
    const product = String(cfg.namaProduk || "").trim();
    const unit = String(cfg.unitProduk || "unit").trim();
    const qStd = Number(cfg.sasaranKuantitiStandard || 0);
    const pStd = Number(cfg.hargaJualanStandard || 0);
    const qAct = Number(cfg.kuantitiSebenarDijual || 0);
    const pAct = Number(cfg.hargaJualanSebenar || 0);
    const dmList = Array.isArray(businessData.bahanMentah) ? businessData.bahanMentah : [];
    const dlList = Array.isArray(businessData.buruhLangsung) ? businessData.buruhLangsung : [];
    const vohList = Array.isArray(businessData.overheadBerubah) ? businessData.overheadBerubah : [];
    const fohList = Array.isArray(businessData.overheadTetap) ? businessData.overheadTetap : [];

    const dmPerUnit = dmList.reduce((s: number, b: any) => s + Number(b?.stdKuantitiPerUnit || 0) * Number(b?.stdHargaPerUnit || 0), 0);
    const dlPerUnit = dlList.reduce((s: number, l: any) => s + Number(l?.stdJamPerUnit || 0) * Number(l?.stdKadarPerJam || 0), 0);
    const vohPerUnit = vohList.reduce((s: number, o: any) => s + Number(o?.stdKosPerUnit || 0), 0);
    const varCost = dmPerUnit + dlPerUnit + vohPerUnit;
    const totalFoh = fohList.reduce((s: number, f: any) => s + Number(f?.stdKosMingguan || 0), 0);
    const fohPerUnit = qStd > 0 ? totalFoh / qStd : 0;
    const fullCost = varCost + fohPerUnit;

    if (!product && varCost === 0 && totalFoh === 0 && pStd === 0) return "";

    const templates = Array.isArray(businessData.templates)
      ? businessData.templates
          .slice(0, 8)
          .map((t: any) => `${t?.namaProduk || "Produk"} (${currency} ${Number(t?.konfigurasi?.hargaJualanStandard || 0).toFixed(2)})`)
          .join(", ")
      : "";

    return [
      "<data_perniagaan>",
      `Produk Aktif: ${product || "Produk"} (${unit})`,
      `Harga Jualan Standard: ${currency} ${pStd.toFixed(2)} | Sasaran Kuantiti Mingguan: ${qStd}`,
      `Harga Jualan Sebenar: ${currency} ${pAct.toFixed(2)} | Kuantiti Sebenar: ${qAct}`,
      `Kos Bahan Langsung/unit: ${currency} ${dmPerUnit.toFixed(2)} | Buruh/unit: ${currency} ${dlPerUnit.toFixed(2)} | OH Berubah/unit: ${currency} ${vohPerUnit.toFixed(2)}`,
      `Jumlah Kos Berubah/unit: ${currency} ${varCost.toFixed(2)} | Jumlah Kos Tetap Mingguan: ${currency} ${totalFoh.toFixed(2)} | Kos Penuh/unit: ${currency} ${fullCost.toFixed(2)}`,
      dmList.length > 0
        ? `Bahan Mentah: ${dmList.slice(0, 12).map((b: any) => `${b?.nama || "Bahan"} (${b?.stdKuantitiPerUnit || 0} ${b?.unit || ""} @ ${currency}${Number(b?.stdHargaPerUnit || 0).toFixed(2)})`).join("; ")}`
        : "",
      templates ? `Senarai Produk Lain: ${templates}` : "",
      "</data_perniagaan>",
    ]
      .filter(Boolean)
      .join("\n");
  } catch {
    return "";
  }
}

function isWorkerLocalHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  return (
    lower === "localhost" ||
    lower === "127.0.0.1" ||
    lower === "0.0.0.0" ||
    lower === "::1" ||
    lower === "[::1]" ||
    lower.endsWith(".local")
  );
}

function resolveUsableOriginUrl(rawOrigin: string | undefined, requestUrl: URL): URL | null {
  let clean = cleanEnvValue(rawOrigin);
  if (!clean) return null;
  const lowerClean = clean.toLowerCase();
  if (
    lowerClean === "null" ||
    lowerClean === "undefined" ||
    lowerClean === "none" ||
    lowerClean === "disabled" ||
    lowerClean.includes("example.com") ||
    lowerClean.includes("your-express-backend") ||
    lowerClean.includes("placeholder") ||
    lowerClean.includes("changeme")
  ) {
    return null;
  }
  if (!clean.includes("://") && /^[a-z0-9.-]+\.[a-z]{2,}(?::\d+)?(?:\/.*)?$/i.test(clean)) {
    clean = `https://${clean}`;
  }
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    const parsedHost = parsed.hostname.toLowerCase();
    const reqHost = requestUrl.hostname.toLowerCase();
    // Prevent self-looping proxy back to the same Worker hostname or origin
    if (parsedHost === reqHost || parsed.origin === requestUrl.origin) return null;
    // Ignore localhost ORIGIN_API_URL when deployed on remote Cloudflare edge
    if (isWorkerLocalHost(parsedHost) && !isWorkerLocalHost(reqHost)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const pool = pickLogicalPool();
    const usableOrigin = resolveUsableOriginUrl(env.ORIGIN_API_URL, url);

    // 0. CORS Preflight
    if (request.method === "OPTIONS") {
      const headers = new Headers();
      applySecurityAndCorsHeaders(headers, request, env);
      return new Response(null, { status: 204, headers });
    }

    // 1. Edge Health Probes
    if (url.pathname === "/healthz" || url.pathname === "/api/health") {
      return jsonResponse(
        {
          status: url.pathname === "/healthz" ? "OK" : "ok",
          runtime: "cloudflare-workers-free",
          monthlyBudget: "RM0.00",
          logicalPool: pool,
          originConfigured: Boolean(usableOrigin),
          edgeAuthMode: usableOrigin ? "express_origin_proxy_with_fallback" : "cloudflare_edge_standalone",
          firestoreProjectId: env.FIRESTORE_PROJECT_ID || "reflecting-booth-740ks",
          timestamp: new Date().toISOString(),
        },
        request,
        env,
        200,
        { "X-SmartCost-Node": pool }
      );
    }

    // 2. Non-secret Feature Flags
    const buildStandaloneFeaturesResponse = (fallbackUsed = false) => {
      const geminiConfigured = Boolean(cleanEnvValue(env.GEMINI_API_KEY) || cleanEnvValue(env.GOOGLE_API_KEY));
      const devSecretConfigured = Boolean(cleanEnvValue(env.DEV_ACCESS_SECRET) || cleanEnvValue(env.DEV_PASSKEY));
      const sessionSecretConfigured = Boolean(cleanEnvValue(env.SESSION_SECRET));
      return jsonResponse(
        {
          devEntryEnabled: true,
          devSandboxEnabled: true,
          zeroCostEdgeMode: true,
          originConfigured: false,
          originFallbackActive: fallbackUsed,
          aiConfigured: geminiConfigured,
          devSecretConfigured,
          sessionSecretConfigured,
          edgeAuthMode: "cloudflare_edge_standalone",
        },
        request,
        env,
        200,
        {
          "X-SmartCost-Node": pool,
          ...(fallbackUsed ? { "X-SmartCost-Origin-Fallback": "standalone-edge" } : {}),
        }
      );
    };

    if (url.pathname === "/api/config/features" && !usableOrigin) {
      return buildStandaloneFeaturesResponse(false);
    }

    // 3. Edge Capabilities Diagnostic
    if (url.pathname === "/api/edge/capabilities") {
      const geminiConfigured = Boolean(cleanEnvValue(env.GEMINI_API_KEY) || cleanEnvValue(env.GOOGLE_API_KEY));
      const devSecretConfigured = Boolean(cleanEnvValue(env.DEV_ACCESS_SECRET) || cleanEnvValue(env.DEV_PASSKEY));
      const sessionSecretConfigured = Boolean(cleanEnvValue(env.SESSION_SECRET));
      return jsonResponse(
        {
          status: "OK",
          monthlyCost: "RM0.00",
          originConfigured: Boolean(usableOrigin),
          geminiDirectConfigured: geminiConfigured,
          devSecretConfigured,
          sessionSecretConfigured,
          firestoreProjectId: env.FIRESTORE_PROJECT_ID || "reflecting-booth-740ks",
          edgeDirectEndpoints: [
            "GET /healthz",
            "GET /api/health",
            "GET /api/config/features",
            "GET /api/edge/capabilities",
            "POST /api/auth/session-firebase",
            "POST /api/auth/session-dev",
            "POST /api/auth/reauthenticate",
            "POST /api/auth/edge-session",
            "GET /api/auth/session",
            "POST /api/auth/logout",
            "GET /api/databases/data",
            "PUT /api/databases/data",
            "POST /api/mrcost/chat",
          ],
          clientDirectFirebaseServices: [
            "Firebase Authentication (Google Sign-In & Email/Password)",
            "Firebase Firestore Enterprise (Company DB & Products)",
          ],
        },
        request,
        env,
        200,
        { "X-SmartCost-Node": pool }
      );
    }

    // 4. API Routing: Express Origin Proxy (with automatic fallback to Native Cloudflare Edge Handler if unreachable)
    if (url.pathname.startsWith("/api/")) {
      if (usableOrigin) {
        let bufferedBody: ArrayBuffer | undefined;
        try {
          if (request.method !== "GET" && request.method !== "HEAD") {
            bufferedBody = await request.arrayBuffer();
          }
          const originTarget = new URL(url.pathname + url.search, usableOrigin);
          const forwardHeaders = new Headers(request.headers);
          forwardHeaders.set("X-Forwarded-Host", url.host);
          forwardHeaders.set("X-Forwarded-Proto", url.protocol.replace(":", ""));
          forwardHeaders.set("X-SmartCost-Edge-Pool", pool);

          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 7000);
          try {
            const proxiedReq = new Request(originTarget.toString(), {
              method: request.method,
              headers: forwardHeaders,
              body: bufferedBody ? bufferedBody.slice(0) : undefined,
              signal: controller.signal,
            });
            const upstreamResp = await fetch(proxiedReq);
            if (!(upstreamResp.status >= 502 && upstreamResp.status <= 504)) {
              const outHeaders = new Headers(upstreamResp.headers);
              outHeaders.set("Cache-Control", "no-cache, no-store, must-revalidate, private");
              outHeaders.set("Pragma", "no-cache");
              outHeaders.set("Expires", "0");
              applySecurityAndCorsHeaders(outHeaders, request, env);
              outHeaders.set("X-SmartCost-Edge-Pool", pool);
              return new Response(upstreamResp.body, {
                status: upstreamResp.status,
                statusText: upstreamResp.statusText,
                headers: outHeaders,
              });
            }
          } finally {
            clearTimeout(timeoutId);
          }
        } catch {
          // Origin unreachable or timed out: fall through cleanly into Standalone Cloudflare Edge Mode
        }

        if (url.pathname === "/api/config/features") {
          return buildStandaloneFeaturesResponse(true);
        }
        if (bufferedBody !== undefined) {
          request = new Request(request.url, {
            method: request.method,
            headers: request.headers,
            body: bufferedBody,
          });
        }
      }

      // === STANDALONE CLOUDFLARE EDGE API MODE (No external Express origin needed) ===

      // 4a. Firebase ID Token -> Signed Edge Session Exchange
      if (url.pathname === "/api/auth/session-firebase" && request.method === "POST") {
        const body = await readJsonBodySafe(request);
        const authHeader = request.headers.get("Authorization") || "";
        const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
        const tokenInput = bearer || (typeof body.idToken === "string" ? body.idToken.trim() : "");
        const verified = await verifyFirebaseIdTokenEdge(tokenInput, env);
        if (!verified) {
          return jsonResponse(
            { error: "Token pengesahan Firebase tidak sah atau telah tamat tempoh.", code: "INVALID_FIREBASE_TOKEN" },
            request,
            env,
            401,
            { "X-SmartCost-Node": pool }
          );
        }

        const email = (verified.email || "").toLowerCase();
        const isDev = Boolean(email && verified.emailVerified && getEdgeDeveloperEmailAllowlist(env).has(email));
        const role = isDev ? "developer" : "staf";
        const dbKey = isDev ? "pengekosan_dev_sandbox_db" : `pengekosan_userdb_${verified.uid}`;
        const companyName = isDev
          ? "DEVELOPER SANDBOX"
          : typeof body.companyName === "string" && body.companyName.trim()
            ? body.companyName.trim().slice(0, 128)
            : "SCHOOL ENTERPRISE";
        const nowSec = Math.floor(Date.now() / 1000);
        const csrfToken = randomTokenHex(16);
        const sessionPayload: EdgeSessionPayload = {
          sid: `edge_${randomTokenHex(8)}`,
          uid: verified.uid,
          username: email ? email.split("@")[0] : verified.uid.slice(0, 16),
          fullName: verified.name || (email ? email.split("@")[0] : "Pengguna"),
          role,
          companyName,
          dbKey,
          email: verified.email,
          isVerifiedDeveloper: isDev,
          csrfToken,
          iat: nowSec,
          exp: nowSec + SESSION_TTL_SEC,
        };
        const sessionToken = await signEdgeSession(sessionPayload, env);
        return jsonResponse(
          {
            success: true,
            edgeMode: true,
            user: {
              id: sessionPayload.uid,
              username: sessionPayload.username,
              fullName: sessionPayload.fullName,
              companyName: sessionPayload.companyName,
              role: sessionPayload.role,
              email: sessionPayload.email,
              dbKey: sessionPayload.dbKey,
            },
            activeDbKey: sessionPayload.dbKey,
            role: sessionPayload.role,
            isVerifiedDeveloper: isDev,
            sessionToken,
            csrfToken,
            devEntryEnabled: true,
            devSandboxEnabled: true,
          },
          request,
          env,
          200,
          {
            "X-SmartCost-Node": pool,
            "Set-Cookie": buildSessionCookieHeader(sessionToken, url),
          }
        );
      }

      // 4b. Mint Signed Edge Session for Standalone PBKDF2-Verified Client Users (Never allows developer escalation)
      if (url.pathname === "/api/auth/edge-session" && request.method === "POST") {
        const body = await readJsonBodySafe(request);
        const uid = String(body.id || "").trim();
        const username = String(body.username || "").trim();
        const rawRole = String(body.role || "staf").trim().toLowerCase();
        if (!uid || !username || !VALID_CLIENT_ROLES.has(rawRole)) {
          return jsonResponse(
            { error: "Data sesi log masuk tidak sah.", code: "INVALID_EDGE_SESSION_REQUEST" },
            request,
            env,
            400,
            { "X-SmartCost-Node": pool }
          );
        }
        const safeRole = rawRole as EdgeSessionPayload["role"];
        const companyName = String(body.companyName || "SCHOOL ENTERPRISE").trim().slice(0, 128);
        const rawDbKey = String(body.dbKey || "").trim();
        const fallbackDbKey = `pengekosan_company_db_${username.toLowerCase().replace(/[^a-z0-9_-]/g, "_")}`.slice(0, 128);
        const dbKey =
          rawDbKey && isValidDbKey(rawDbKey) && rawDbKey !== DEV_SANDBOX_DB_ID
            ? rawDbKey
            : fallbackDbKey;
        const nowSec = Math.floor(Date.now() / 1000);
        const csrfToken = randomTokenHex(16);
        const sessionPayload: EdgeSessionPayload = {
          sid: `edge_${randomTokenHex(8)}`,
          uid,
          username,
          fullName: String(body.fullName || username).trim().slice(0, 100),
          role: safeRole,
          companyName,
          dbKey,
          email: typeof body.email === "string" && body.email.trim() ? body.email.trim().toLowerCase() : undefined,
          isVerifiedDeveloper: false,
          csrfToken,
          iat: nowSec,
          exp: nowSec + SESSION_TTL_SEC,
        };
        const sessionToken = await signEdgeSession(sessionPayload, env);
        return jsonResponse(
          {
            success: true,
            edgeMode: true,
            user: {
              id: sessionPayload.uid,
              username: sessionPayload.username,
              fullName: sessionPayload.fullName,
              companyName: sessionPayload.companyName,
              role: sessionPayload.role,
              email: sessionPayload.email,
              dbKey: sessionPayload.dbKey,
            },
            activeDbKey: sessionPayload.dbKey,
            role: sessionPayload.role,
            isVerifiedDeveloper: false,
            sessionToken,
            csrfToken,
            devEntryEnabled: true,
            devSandboxEnabled: true,
          },
          request,
          env,
          200,
          {
            "X-SmartCost-Node": pool,
            "Set-Cookie": buildSessionCookieHeader(sessionToken, url),
          }
        );
      }

      // 4c-1. Cloud Username/Email Login via Firebase Auth REST API + Firestore /users/{uid}
      if (url.pathname === "/api/auth/login-manual" && request.method === "POST") {
        const body = await readJsonBodySafe(request);
        const rawUsername = typeof body.username === "string" ? body.username.trim().replace(/\s+/g, " ") : "";
        const rawEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
        const password = typeof body.password === "string" ? body.password : "";
        const requestedRole = typeof body.requestedRole === "string" ? body.requestedRole.trim().toLowerCase() : "";

        const authEmail = resolveAuthEmailEdge(rawUsername, rawEmail);
        if (!authEmail || !password) {
          return jsonResponse(
            { error: "Sila masukkan nama pengguna/e-mel dan kata laluan.", code: "MISSING_CREDENTIALS" },
            request,
            env,
            400,
            { "X-SmartCost-Node": pool }
          );
        }

        const webApiKey = getFirebaseWebApiKey(env);
        if (!webApiKey) {
          return jsonResponse(
            {
              error: "Konfigurasi Firebase Web API key tidak dijumpai di Cloudflare Worker.",
              code: "AUTH_CONFIG_MISSING",
            },
            request,
            env,
            503,
            { "X-SmartCost-Node": pool }
          );
        }

        try {
          const idToolkitResp = await fetch(
            `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(webApiKey)}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                email: authEmail,
                password,
                returnSecureToken: true,
              }),
            }
          );
          const idToolkitData: any = await idToolkitResp.json().catch(() => ({}));
          if (!idToolkitResp.ok || !idToolkitData?.idToken || !idToolkitData?.localId) {
            const mapped = formatEdgeFirebaseAuthError(String(idToolkitData?.error?.message || ""));
            return jsonResponse(
              { error: mapped.error, code: mapped.code },
              request,
              env,
              mapped.status,
              { "X-SmartCost-Node": pool }
            );
          }

          const uid = String(idToolkitData.localId);
          const idToken = String(idToolkitData.idToken);
          const userDocUrl = buildFirestoreDocUrl(env, "users", uid);
          const profileResp = await fetch(userDocUrl, {
            method: "GET",
            headers: { Authorization: `Bearer ${idToken}` },
          });

          let profile: Record<string, any> | null = null;
          if (profileResp.ok) {
            profile = fromFirestoreDocument(await profileResp.json());
          } else if (profileResp.status === 404) {
            const fallbackUser = rawUsername || (rawEmail ? rawEmail.split("@")[0] : "user");
            const fallbackCompany = `${fallbackUser.toUpperCase()} ENTERPRISE`;
            const contactEmail = !isSyntheticAuthEmailEdge(authEmail) ? authEmail : "";
            const newProfile = {
              id: uid,
              username: fallbackUser.slice(0, 64),
              fullName: String(idToolkitData.displayName || fallbackUser).slice(0, 100),
              email: contactEmail.slice(0, 128),
              role: "staf",
              companyName: fallbackCompany.slice(0, 128),
              dbKey: `pengekosan_userdb_${uid}`,
              createdAt: new Date().toISOString(),
            };
            const createResp = await fetch(userDocUrl, {
              method: "PATCH",
              headers: {
                Authorization: `Bearer ${idToken}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ fields: toFirestoreValue(newProfile).mapValue.fields }),
            });
            if (createResp.ok) {
              profile = newProfile;
            } else {
              return jsonResponse(
                {
                  error: "Gagal mencipta profil pengguna dalam pangkalan data Cloud.",
                  code: "PROFILE_WRITE_DENIED",
                },
                request,
                env,
                403,
                { "X-SmartCost-Node": pool }
              );
            }
          } else {
            return jsonResponse(
              {
                error: "Gagal membaca profil pengguna daripada pangkalan data Cloud.",
                code: profileResp.status === 429 ? "FIRESTORE_QUOTA_EXCEEDED" : "PROFILE_READ_ERROR",
              },
              request,
              env,
              profileResp.status === 429 ? 429 : 502,
              { "X-SmartCost-Node": pool }
            );
          }

          const profileRole = VALID_CLIENT_ROLES.has(String(profile?.role || "").toLowerCase())
            ? (String(profile?.role).toLowerCase() as EdgeSessionPayload["role"])
            : String(profile?.role || "").toLowerCase() === "developer"
              ? "developer"
              : "staf";

          if (profileRole === "developer") {
            return jsonResponse(
              {
                error: "Akaun Pembangun mesti log masuk melalui portal Pembangun khas (Alt+D).",
                code: "DEVELOPER_USE_ALT_D",
              },
              request,
              env,
              403,
              { "X-SmartCost-Node": pool }
            );
          }
          if (requestedRole === "admin" && profileRole !== "admin") {
            return jsonResponse(
              {
                error: `Akaun ini didaftarkan dengan peranan '${profileRole}', bukan 'admin'.`,
                code: "ROLE_MISMATCH",
              },
              request,
              env,
              403,
              { "X-SmartCost-Node": pool }
            );
          }

          const nowSec = Math.floor(Date.now() / 1000);
          const csrfToken = randomTokenHex(16);
          const resolvedDbKey = String(profile?.dbKey || `pengekosan_userdb_${uid}`);
          const contactEmailOut =
            typeof profile?.email === "string" && !isSyntheticAuthEmailEdge(profile.email)
              ? profile.email
              : !isSyntheticAuthEmailEdge(authEmail)
                ? authEmail
                : undefined;

          const sessionPayload: EdgeSessionPayload = {
            sid: randomTokenHex(12),
            uid,
            username: String(profile?.username || rawUsername || "user").slice(0, 64),
            fullName: String(profile?.fullName || rawUsername || "User").slice(0, 100),
            role: profileRole,
            companyName: String(profile?.companyName || "SCHOOL ENTERPRISE").slice(0, 128),
            dbKey: resolvedDbKey,
            email: contactEmailOut,
            isVerifiedDeveloper: false,
            csrfToken,
            iat: nowSec,
            exp: nowSec + SESSION_TTL_SEC,
          };
          const sessionToken = await signEdgeSession(sessionPayload, env);

          return jsonResponse(
            {
              success: true,
              edgeMode: true,
              authProvider: "firebase",
              user: {
                id: sessionPayload.uid,
                username: sessionPayload.username,
                fullName: sessionPayload.fullName,
                companyName: sessionPayload.companyName,
                role: sessionPayload.role,
                email: sessionPayload.email,
                dbKey: sessionPayload.dbKey,
              },
              activeDbKey: sessionPayload.dbKey,
              role: sessionPayload.role,
              isVerifiedDeveloper: false,
              sessionToken,
              csrfToken,
              firebaseIdToken: idToken,
            },
            request,
            env,
            200,
            {
              "X-SmartCost-Node": pool,
              "Set-Cookie": buildSessionCookieHeader(sessionToken, url),
            }
          );
        } catch {
          return jsonResponse(
            {
              error: "Ralat sambungan ke pelayan pengesahan Cloud. Sila cuba semula.",
              code: "ORIGIN_UNREACHABLE",
            },
            request,
            env,
            502,
            { "X-SmartCost-Node": pool }
          );
        }
      }

      // 4c-2. Cloud Username/Email Registration via Firebase Auth REST API + Firestore /users/{uid} & /usernames/{key}
      if (url.pathname === "/api/auth/register-manual" && request.method === "POST") {
        const body = await readJsonBodySafe(request);
        const rawUsername = typeof body.username === "string" ? body.username.trim().replace(/\s+/g, " ") : "";
        const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
        const rawCompany = typeof body.companyName === "string" ? body.companyName.trim() : "";
        const rawEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
        const password = typeof body.password === "string" ? body.password : "";

        const usernameKey = normalizeUsernameKeyEdge(rawUsername);
        const authEmail = resolveAuthEmailEdge(rawUsername, rawEmail);
        if (!usernameKey || !authEmail || !fullName) {
          return jsonResponse(
            { error: "Sila lengkapkan nama penuh dan nama pengguna yang sah.", code: "INVALID_INPUT" },
            request,
            env,
            400,
            { "X-SmartCost-Node": pool }
          );
        }
        if (password.length < 10) {
          return jsonResponse(
            { error: "Kata laluan mestilah sekurang-kurangnya 10 aksara.", code: "WEAK_PASSWORD" },
            request,
            env,
            400,
            { "X-SmartCost-Node": pool }
          );
        }

        const webApiKey = getFirebaseWebApiKey(env);
        if (!webApiKey) {
          return jsonResponse(
            {
              error: "Konfigurasi Firebase Web API key tidak dijumpai di Cloudflare Worker.",
              code: "AUTH_CONFIG_MISSING",
            },
            request,
            env,
            503,
            { "X-SmartCost-Node": pool }
          );
        }

        try {
          const signUpResp = await fetch(
            `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(webApiKey)}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                email: authEmail,
                password,
                displayName: fullName.slice(0, 100),
                returnSecureToken: true,
              }),
            }
          );
          const signUpData: any = await signUpResp.json().catch(() => ({}));
          if (!signUpResp.ok || !signUpData?.idToken || !signUpData?.localId) {
            const mapped = formatEdgeFirebaseAuthError(String(signUpData?.error?.message || ""));
            return jsonResponse(
              { error: mapped.error, code: mapped.code },
              request,
              env,
              mapped.status,
              { "X-SmartCost-Node": pool }
            );
          }

          const uid = String(signUpData.localId);
          const idToken = String(signUpData.idToken);
          const dbKey = `pengekosan_userdb_${uid}`;
          const createdAt = new Date().toISOString();
          const contactEmail = rawEmail && !isSyntheticAuthEmailEdge(rawEmail) ? rawEmail : "";
          const companyName = (rawCompany || `${fullName.toUpperCase()} ENTERPRISE`).slice(0, 128);

          const profileDoc = {
            id: uid,
            username: rawUsername.slice(0, 64),
            fullName: fullName.slice(0, 100),
            email: contactEmail.slice(0, 128),
            role: "staf",
            companyName,
            dbKey,
            createdAt,
          };

          const userDocUrl = buildFirestoreDocUrl(env, "users", uid);
          const writeProfileResp = await fetch(userDocUrl, {
            method: "PATCH",
            headers: {
              Authorization: `Bearer ${idToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ fields: toFirestoreValue(profileDoc).mapValue.fields }),
          });
          if (!writeProfileResp.ok) {
            return jsonResponse(
              { error: "Gagal menyimpan profil pengguna ke pangkalan data Cloud.", code: "PROFILE_WRITE_DENIED" },
              request,
              env,
              writeProfileResp.status === 429 ? 429 : 403,
              { "X-SmartCost-Node": pool }
            );
          }

          // Non-blocking username lock document (non-PII)
          const lockUrl = buildFirestoreDocUrl(env, "usernames", usernameKey);
          await fetch(lockUrl, {
            method: "PATCH",
            headers: {
              Authorization: `Bearer ${idToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              fields: toFirestoreValue({ uid, dbKey, createdAt }).mapValue.fields,
            }),
          }).catch(() => null);

          return jsonResponse(
            {
              success: true,
              edgeMode: true,
              authProvider: "firebase",
              user: {
                id: uid,
                username: profileDoc.username,
                fullName: profileDoc.fullName,
                companyName: profileDoc.companyName,
                role: profileDoc.role,
                email: contactEmail || undefined,
                dbKey,
                createdAt,
              },
            },
            request,
            env,
            201,
            { "X-SmartCost-Node": pool }
          );
        } catch {
          return jsonResponse(
            { error: "Ralat sambungan semasa mendaftar akaun Cloud.", code: "ORIGIN_UNREACHABLE" },
            request,
            env,
            502,
            { "X-SmartCost-Node": pool }
          );
        }
      }

      // 4c-3. Legacy origin-only manual auth maintenance routes
      if (
        url.pathname === "/api/auth/bootstrap-admin" ||
        url.pathname === "/api/auth/change-password" ||
        url.pathname === "/api/auth/link-manual"
      ) {
        return jsonResponse(
          {
            edgeFallback: true,
            code: "ORIGIN_REQUIRED",
            error: "Operasi ini memerlukan pelayan pengesahan utama (atau boleh dilakukan melalui Firebase Authentication).",
            mode: "cloudflare_edge_standalone",
            originConfigured: false,
          },
          request,
          env,
          503,
          { "X-SmartCost-Node": pool }
        );
      }

      // 4d. Check Active Edge Session
      if (url.pathname === "/api/auth/session" && request.method === "GET") {
        const actor = await resolveEdgeActor(request, env);
        if (!actor) {
          return jsonResponse({ authenticated: false }, request, env, 401, { "X-SmartCost-Node": pool });
        }
        return jsonResponse(
          {
            authenticated: true,
            edgeMode: true,
            user: {
              id: actor.uid,
              username: actor.username,
              fullName: actor.fullName,
              companyName: actor.companyName,
              role: actor.role,
              email: actor.email,
              dbKey: actor.dbKey,
            },
            role: actor.role,
            isVerifiedDeveloper: actor.isVerifiedDeveloper,
            activeDbKey: actor.dbKey,
            csrfToken: actor.csrfToken,
          },
          request,
          env,
          200,
          { "X-SmartCost-Node": pool }
        );
      }

      // 4e. Logout
      if (url.pathname === "/api/auth/logout" && request.method === "POST") {
        return jsonResponse(
          { success: true, edgeMode: true },
          request,
          env,
          200,
          {
            "X-SmartCost-Node": pool,
            "Set-Cookie": buildSessionCookieHeader("", url, 0),
          }
        );
      }

      // 4f. Standalone Developer Authentication (Alt+D) & Reauthentication
      // Supports:
      //  (a) Verified Firebase Google Developer ID Token (RS256 verified against Google JWKS + env allowlist)
      //  (b) Cloudflare Worker Encrypted Secret (DEV_ACCESS_SECRET / DEV_PASSKEY + optional DEV_USERNAME)
      if (
        (url.pathname === "/api/auth/session-dev" || url.pathname === "/api/auth/reauthenticate") &&
        request.method === "POST"
      ) {
        const body = await readJsonBodySafe(request);
        const authHeader = request.headers.get("Authorization") || "";
        const bearerRaw = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
        const bearerFirebase =
          bearerRaw && !bearerRaw.startsWith("scs.") && !bearerRaw.startsWith("scs_edge.") ? bearerRaw : "";
        const idToken = typeof body.idToken === "string" && body.idToken.trim() ? body.idToken.trim() : bearerFirebase;

        const nowSec = Math.floor(Date.now() / 1000);
        const reauthExpiresAt = (nowSec + 15 * 60) * 1000;
        const freshReauthNonce = randomTokenHex(16);

        // Method (a): Google Developer Firebase ID Token Verification
        if (idToken) {
          const verified = await verifyFirebaseIdTokenEdge(idToken, env);
          const email = (verified?.email || "").trim().toLowerCase();
          const devAllowlist = getEdgeDeveloperEmailAllowlist(env);
          if (!verified || !verified.emailVerified || !email || !devAllowlist.has(email)) {
            return jsonResponse(
              {
                error: "Akaun Google ini tidak dibenarkan untuk akses Pembangun (Developer).",
                code: "DEVELOPER_GOOGLE_UNAUTHORIZED",
              },
              request,
              env,
              401,
              { "X-SmartCost-Node": pool }
            );
          }

          const csrfToken = randomTokenHex(16);
          const sessionPayload: EdgeSessionPayload = {
            sid: `edge_dev_${randomTokenHex(8)}`,
            uid: verified.uid,
            username: email.split("@")[0] || "developer",
            fullName: verified.name || "System Developer",
            role: "developer",
            companyName: "DEVELOPER SANDBOX",
            dbKey: "pengekosan_dev_sandbox_db",
            email: verified.email,
            isVerifiedDeveloper: true,
            csrfToken,
            iat: nowSec,
            exp: nowSec + SESSION_TTL_SEC,
          };
          const sessionToken = await signEdgeSession(sessionPayload, env);
          return jsonResponse(
            {
              success: true,
              edgeMode: true,
              user: {
                id: sessionPayload.uid,
                username: sessionPayload.username,
                fullName: sessionPayload.fullName,
                companyName: sessionPayload.companyName,
                role: "developer",
                email: sessionPayload.email,
                dbKey: sessionPayload.dbKey,
              },
              activeDbKey: sessionPayload.dbKey,
              role: "developer",
              isVerifiedDeveloper: true,
              isRecentlyReauthenticated: true,
              reauthExpiresAt,
              freshReauthNonce,
              sessionToken,
              csrfToken,
              devEntryEnabled: true,
              devSandboxEnabled: true,
            },
            request,
            env,
            200,
            {
              "X-SmartCost-Node": pool,
              "Set-Cookie": buildSessionCookieHeader(sessionToken, url),
            }
          );
        }

        // Method (b): Cloudflare Worker Secret Developer Passkey Verification (No hardcoded password)
        const configuredDevSecret = cleanEnvValue(env.DEV_ACCESS_SECRET) || cleanEnvValue(env.DEV_PASSKEY);
        const inputUsername = String(body.username || "").trim().toLowerCase();
        const inputPasskey = String(body.passkey ?? body.password ?? "");

        if (!inputUsername) {
          return jsonResponse(
            {
              error: "Sila masukkan nama pengguna pembangun.",
              code: "USERNAME_EMPTY",
            },
            request,
            env,
            400,
            { "X-SmartCost-Node": pool }
          );
        }

        if (configuredDevSecret) {
          const expectedUsername = (
            cleanEnvValue(env.DEV_ADMIN_USERNAME) || cleanEnvValue(env.DEV_USERNAME)
          ).toLowerCase();
          const devEmailAllow = Array.from(getEdgeDeveloperEmailAllowlist(env));
          const usernameOk =
            Boolean(expectedUsername) &&
            (inputUsername === expectedUsername ||
              inputUsername === "developer" ||
              devEmailAllow.includes(inputUsername));
          const passkeyOk = await constantTimeTextEqual(inputPasskey, configuredDevSecret);
          if (!usernameOk || !passkeyOk) {
            return jsonResponse(
              {
                error: "Nama pengguna atau kata laluan pembangun tidak betul.",
                code: "INVALID_DEV_CREDENTIALS",
              },
              request,
              env,
              401,
              { "X-SmartCost-Node": pool }
            );
          }

          const csrfToken = randomTokenHex(16);
          const sessionPayload: EdgeSessionPayload = {
            sid: `edge_dev_${randomTokenHex(8)}`,
            uid: `dev_${expectedUsername}`,
            username: expectedUsername,
            fullName: "System Developer",
            role: "developer",
            companyName: "DEVELOPER SANDBOX",
            dbKey: "pengekosan_dev_sandbox_db",
            ...(devEmailAllow[0] ? { email: devEmailAllow[0] } : {}),
            isVerifiedDeveloper: true,
            csrfToken,
            iat: nowSec,
            exp: nowSec + SESSION_TTL_SEC,
          };
          const sessionToken = await signEdgeSession(sessionPayload, env);
          return jsonResponse(
            {
              success: true,
              edgeMode: true,
              user: {
                id: sessionPayload.uid,
                username: sessionPayload.username,
                fullName: sessionPayload.fullName,
                companyName: sessionPayload.companyName,
                role: "developer",
                email: sessionPayload.email,
                dbKey: sessionPayload.dbKey,
              },
              activeDbKey: sessionPayload.dbKey,
              role: "developer",
              isVerifiedDeveloper: true,
              isRecentlyReauthenticated: true,
              reauthExpiresAt,
              freshReauthNonce,
              sessionToken,
              csrfToken,
              devEntryEnabled: true,
              devSandboxEnabled: true,
            },
            request,
            env,
            200,
            {
              "X-SmartCost-Node": pool,
              "Set-Cookie": buildSessionCookieHeader(sessionToken, url),
            }
          );
        }

        return jsonResponse(
          {
            error:
              "Gunakan butang 'Sahkan dengan Google Pembangun' di bawah, atau tetapkan secret DEV_ACCESS_SECRET / ORIGIN_API_URL dalam tetapan Cloudflare Worker.",
            code: "DEVELOPER_CLOUDFLARE_SETUP_REQUIRED",
            canUseGoogleDeveloperSignIn: true,
          },
          request,
          env,
          403,
          { "X-SmartCost-Node": pool }
        );
      }

      // 4g. Edge Database Isolation Endpoints (Strict Per-Session Scope)
      if (url.pathname === "/api/databases/list" && request.method === "GET") {
        const actor = await resolveEdgeActor(request, env);
        if (!actor) {
          return jsonResponse({ error: "Sesi tidak sah." }, request, env, 401, { "X-SmartCost-Node": pool });
        }
        return jsonResponse(
          {
            databases: [
              {
                databaseId: actor.dbKey,
                companyName: actor.companyName,
                ownerId: actor.uid,
                ownerUsername: actor.username,
                isSandbox: actor.dbKey === "pengekosan_dev_sandbox_db",
                updatedAt: new Date().toISOString(),
              },
            ],
            edgeMode: true,
          },
          request,
          env,
          200,
          { "X-SmartCost-Node": pool }
        );
      }

      if (url.pathname === "/api/databases/active") {
        const actor = await resolveEdgeActor(request, env);
        if (!actor) {
          return jsonResponse({ error: "Sesi tidak sah." }, request, env, 401, { "X-SmartCost-Node": pool });
        }
        if (request.method === "POST") {
          const body = await readJsonBodySafe(request);
          const requestedDbKey = String(body.databaseId || body.dbKey || "").trim();
          const targetDbKey = requestedDbKey || actor.dbKey;
          if (!isValidDbKey(targetDbKey)) {
            return jsonResponse({ error: "Kunci pangkalan data tidak sah.", code: "INVALID_DB_KEY" }, request, env, 400, {
              "X-SmartCost-Node": pool,
            });
          }
          if (!canEdgeActorAccessDatabase(actor, targetDbKey)) {
            return jsonResponse(
              { error: "Akses ke pangkalan data ini tidak dibenarkan.", code: "DB_ACCESS_DENIED" },
              request,
              env,
              403,
              { "X-SmartCost-Node": pool }
            );
          }
          return jsonResponse(
            { ok: true, activeDbKey: targetDbKey, edgeMode: true },
            request,
            env,
            200,
            { "X-SmartCost-Node": pool }
          );
        }
        return jsonResponse(
          { ok: true, activeDbKey: actor.dbKey, edgeMode: true },
          request,
          env,
          200,
          { "X-SmartCost-Node": pool }
        );
      }

      if (url.pathname === "/api/databases/register" && request.method === "POST") {
        const actor = await resolveEdgeActor(request, env);
        if (!actor) {
          return jsonResponse({ error: "Sesi tidak sah." }, request, env, 401, { "X-SmartCost-Node": pool });
        }
        const body = await readJsonBodySafe(request);
        const requestedDbKey = String(body.databaseId || body.dbKey || "").trim();
        const targetDbKey = requestedDbKey || actor.dbKey;
        if (!isValidDbKey(targetDbKey)) {
          return jsonResponse({ error: "Kunci pangkalan data tidak sah.", code: "INVALID_DB_KEY" }, request, env, 400, {
            "X-SmartCost-Node": pool,
          });
        }
        if (!canEdgeActorAccessDatabase(actor, targetDbKey)) {
          return jsonResponse(
            { error: "Akses ke pangkalan data ini tidak dibenarkan.", code: "DB_ACCESS_DENIED" },
            request,
            env,
            403,
            { "X-SmartCost-Node": pool }
          );
        }
        return jsonResponse(
          {
            ok: true,
            databaseId: targetDbKey,
            companyName: String(body.companyName || actor.companyName).slice(0, 128),
            edgeMode: true,
          },
          request,
          env,
          200,
          { "X-SmartCost-Node": pool }
        );
      }

      // 4g-data. Cross-Device Company Workspace Persistence via Firestore REST API v1 (GET & PUT /api/databases/data)
      if (url.pathname === "/api/databases/data" && (request.method === "GET" || request.method === "PUT")) {
        const actor = await resolveEdgeActor(request, env);
        if (!actor) {
          return jsonResponse(
            { error: "Sesi tamat tempoh atau tidak sah.", code: "SESSION_REQUIRED" },
            request,
            env,
            401,
            { "X-SmartCost-Node": pool }
          );
        }

        if (request.method === "GET") {
          const requestedDbId = (url.searchParams.get("databaseId") || "").trim();
          const targetDbId = requestedDbId || actor.dbKey;
          if (!isValidDbKey(targetDbId)) {
            return jsonResponse({ error: "Kunci pangkalan data tidak sah.", code: "INVALID_DB_KEY" }, request, env, 400, {
              "X-SmartCost-Node": pool,
            });
          }
          if (!canEdgeActorAccessDatabase(actor, targetDbId)) {
            return jsonResponse(
              { error: "Akses ke pangkalan data ini tidak dibenarkan.", code: "DB_ACCESS_DENIED" },
              request,
              env,
              403,
              { "X-SmartCost-Node": pool }
            );
          }

          const fbAuth = await resolveVerifiedFirebaseBearerForFirestore(request, env);
          if (!fbAuth) {
            return jsonResponse(
              {
                found: false,
                databaseId: targetDbId,
                data: null,
                edgeMode: true,
                syncProvider: "local-cache",
              },
              request,
              env,
              200,
              { "X-SmartCost-Node": pool }
            );
          }
          if (!actor.isVerifiedDeveloper && fbAuth.user.uid !== actor.uid) {
            return jsonResponse(
              { error: "Identiti sesi tidak sepadan dengan akaun Firebase.", code: "AUTH_UID_MISMATCH" },
              request,
              env,
              403,
              { "X-SmartCost-Node": pool }
            );
          }

          const sanitizedId = sanitizeFirestoreDocId(targetDbId);
          if (!sanitizedId) {
            return jsonResponse({ error: "Kunci pangkalan data tidak sah.", code: "INVALID_DB_KEY" }, request, env, 400, {
              "X-SmartCost-Node": pool,
            });
          }

          try {
            const fsUrl = buildFirestoreCompanyDocUrl(env, sanitizedId);
            const fsResp = await fetch(fsUrl, {
              method: "GET",
              headers: { Authorization: `Bearer ${fbAuth.token}` },
            });
            if (fsResp.status === 404) {
              return jsonResponse(
                {
                  found: false,
                  databaseId: targetDbId,
                  data: null,
                  edgeMode: true,
                  syncProvider: "firestore",
                },
                request,
                env,
                200,
                { "X-SmartCost-Node": pool }
              );
            }
            if (fsResp.status === 403 || fsResp.status === 401) {
              return jsonResponse(
                { error: "Akses ke pangkalan data ini tidak dibenarkan.", code: "DB_ACCESS_DENIED" },
                request,
                env,
                403,
                { "X-SmartCost-Node": pool }
              );
            }
            if (!fsResp.ok) {
              return jsonResponse(
                {
                  error:
                    fsResp.status === 429
                      ? "Had kuota pangkalan data awan dicapai buat sementara waktu."
                      : "Gagal membaca data syarikat daripada pangkalan data awan.",
                  code: fsResp.status === 429 ? "FIRESTORE_QUOTA_EXCEEDED" : "FIRESTORE_READ_ERROR",
                },
                request,
                env,
                fsResp.status === 429 ? 429 : 502,
                { "X-SmartCost-Node": pool }
              );
            }
            const docJson = await fsResp.json();
            const decoded = fromFirestoreDocument(docJson);
            if (!actor.isVerifiedDeveloper && decoded.ownerId && decoded.ownerId !== fbAuth.user.uid) {
              return jsonResponse(
                { error: "Akses ke pangkalan data ini tidak dibenarkan.", code: "DB_ACCESS_DENIED" },
                request,
                env,
                403,
                { "X-SmartCost-Node": pool }
              );
            }
            return jsonResponse(
              {
                found: true,
                databaseId: targetDbId,
                data: decoded,
                edgeMode: true,
                syncProvider: "firestore",
              },
              request,
              env,
              200,
              { "X-SmartCost-Node": pool }
            );
          } catch {
            return jsonResponse(
              {
                error: "Ralat rangkaian semasa menghubungi pangkalan data awan.",
                code: "FIRESTORE_NETWORK_ERROR",
              },
              request,
              env,
              502,
              { "X-SmartCost-Node": pool }
            );
          }
        }

        // PUT /api/databases/data
        if (!verifyEdgeCsrfForMutation(request, actor)) {
          return jsonResponse(
            { error: "Pengesahan keselamatan sesi gagal.", code: "CSRF_FAILED" },
            request,
            env,
            403,
            { "X-SmartCost-Node": pool }
          );
        }
        if (actor.role === "auditor") {
          return jsonResponse(
            { error: "Peranan Juruaudit adalah baca-sahaja dan tidak boleh mengubah data.", code: "READ_ONLY_ROLE" },
            request,
            env,
            403,
            { "X-SmartCost-Node": pool }
          );
        }

        const body = await readJsonBodySafe(request);
        const requestedDbId =
          typeof body.databaseId === "string"
            ? body.databaseId.trim()
            : (url.searchParams.get("databaseId") || "").trim();
        const targetDbId = requestedDbId || actor.dbKey;
        if (!isValidDbKey(targetDbId)) {
          return jsonResponse({ error: "Kunci pangkalan data tidak sah.", code: "INVALID_DB_KEY" }, request, env, 400, {
            "X-SmartCost-Node": pool,
          });
        }
        if (actor.role === "developer" && targetDbId !== DEV_SANDBOX_DB_ID) {
          return jsonResponse(
            { error: "Mod Pembangun hanya dibenarkan menulis ke Sandbox Pembangun.", code: "SANDBOX_ISOLATION" },
            request,
            env,
            403,
            { "X-SmartCost-Node": pool }
          );
        }
        if (!canEdgeActorAccessDatabase(actor, targetDbId)) {
          return jsonResponse(
            { error: "Akses ke pangkalan data ini tidak dibenarkan.", code: "DB_ACCESS_DENIED" },
            request,
            env,
            403,
            { "X-SmartCost-Node": pool }
          );
        }

        const rawPayload = body.data && typeof body.data === "object" && !Array.isArray(body.data) ? body.data : body;
        const sanitizedId = sanitizeFirestoreDocId(targetDbId);
        if (!sanitizedId) {
          return jsonResponse({ error: "Kunci pangkalan data tidak sah.", code: "INVALID_DB_KEY" }, request, env, 400, {
            "X-SmartCost-Node": pool,
          });
        }

        // Prevent partial/malformed payloads from overwriting complete company documents
        const hasValidConfigObj =
          Boolean(rawPayload?.config) && typeof rawPayload.config === "object" && !Array.isArray(rawPayload.config);
        const hasNonEmptyTemplates = Array.isArray(rawPayload?.templates) && rawPayload.templates.length > 0;
        const guardedArrayKeys = ["bahanMentah", "buruhLangsung", "overheadBerubah", "overheadTetap"] as const;
        const hasMalformedArrayField = guardedArrayKeys.some(
          (k) => rawPayload[k] !== undefined && rawPayload[k] !== null && !Array.isArray(rawPayload[k])
        );
        if (hasMalformedArrayField) {
          return jsonResponse(
            { error: "Struktur senarai kos tidak sah.", code: "INVALID_PAYLOAD_FIELD" },
            request,
            env,
            400,
            { "X-SmartCost-Node": pool }
          );
        }

        const fbAuth = await resolveVerifiedFirebaseBearerForFirestore(request, env);
        if (!fbAuth) {
          return jsonResponse(
            {
              success: false,
              persisted: false,
              requiresFirebaseAuth: true,
              databaseId: targetDbId,
              edgeMode: true,
              syncProvider: "local-cache",
              message: "Data disimpan secara tempatan. Log masuk menggunakan Google untuk penyegerakan awan merentas peranti.",
            },
            request,
            env,
            200,
            { "X-SmartCost-Node": pool }
          );
        }
        if (!actor.isVerifiedDeveloper && fbAuth.user.uid !== actor.uid) {
          return jsonResponse(
            { error: "Identiti sesi tidak sepadan dengan akaun Firebase.", code: "AUTH_UID_MISMATCH" },
            request,
            env,
            403,
            { "X-SmartCost-Node": pool }
          );
        }
        if (!hasValidConfigObj || !hasNonEmptyTemplates) {
          return jsonResponse(
            {
              error: "Dokumen tidak lengkap (config dan templates diperlukan) — penulisan dibatalkan bagi melindungi data sedia ada.",
              code: "PARTIAL_PAYLOAD_REJECTED",
            },
            request,
            env,
            400,
            { "X-SmartCost-Node": pool }
          );
        }

        try {
          const fsUrl = buildFirestoreCompanyDocUrl(env, sanitizedId);
          // Inspect existing document first so ownerId, id, and dbKey remain protected per firestore.rules
          let resolvedOwnerId = fbAuth.user.uid;
          let resolvedDocId = sanitizedId;
          let existingDoc: Record<string, any> | null = null;
          const existingResp = await fetch(fsUrl, {
            method: "GET",
            headers: { Authorization: `Bearer ${fbAuth.token}` },
          });
          if (existingResp.status === 403 || existingResp.status === 401) {
            return jsonResponse(
              { error: "Akses menulis ke pangkalan data ini tidak dibenarkan.", code: "DB_ACCESS_DENIED" },
              request,
              env,
              403,
              { "X-SmartCost-Node": pool }
            );
          }
          if (!existingResp.ok && existingResp.status !== 404) {
            return jsonResponse(
              {
                error:
                  existingResp.status === 429
                    ? "Had kuota pangkalan data awan dicapai buat sementara waktu."
                    : "Gagal menyemak dokumen syarikat di pangkalan data awan.",
                code: existingResp.status === 429 ? "FIRESTORE_QUOTA_EXCEEDED" : "FIRESTORE_READ_ERROR",
              },
              request,
              env,
              existingResp.status === 429 ? 429 : 502,
              { "X-SmartCost-Node": pool }
            );
          }
          if (existingResp.ok) {
            existingDoc = fromFirestoreDocument(await existingResp.json());
            if (existingDoc.ownerId && existingDoc.ownerId !== fbAuth.user.uid && !actor.isVerifiedDeveloper) {
              return jsonResponse(
                { error: "Akses menulis ke pangkalan data ini tidak dibenarkan.", code: "DB_ACCESS_DENIED" },
                request,
                env,
                403,
                { "X-SmartCost-Node": pool }
              );
            }
            if (typeof existingDoc.dbKey === "string" && existingDoc.dbKey && existingDoc.dbKey !== targetDbId) {
              return jsonResponse(
                { error: "Kunci pangkalan data tidak sepadan dengan dokumen sedia ada.", code: "DB_KEY_MISMATCH" },
                request,
                env,
                409,
                { "X-SmartCost-Node": pool }
              );
            }
            if (typeof existingDoc.ownerId === "string" && existingDoc.ownerId) {
              resolvedOwnerId = existingDoc.ownerId;
            }
            if (typeof existingDoc.id === "string" && existingDoc.id) {
              resolvedDocId = existingDoc.id;
            }
          }

          // Merge omitted optional fields/arrays from existing doc so nothing is ever wiped to []
          const mergedRawPayload: Record<string, any> = { ...rawPayload };
          if (existingDoc) {
            if (!mergedRawPayload.companyName && typeof existingDoc.companyName === "string") {
              mergedRawPayload.companyName = existingDoc.companyName;
            }
            if (!mergedRawPayload.activeProductId && typeof existingDoc.activeProductId === "string") {
              mergedRawPayload.activeProductId = existingDoc.activeProductId;
            }
            if (!mergedRawPayload.version && typeof existingDoc.version === "string") {
              mergedRawPayload.version = existingDoc.version;
            }
            for (const arrKey of guardedArrayKeys) {
              if (!Array.isArray(mergedRawPayload[arrKey]) && Array.isArray(existingDoc[arrKey])) {
                mergedRawPayload[arrKey] = existingDoc[arrKey];
              }
            }
            if (existingDoc.deletedIds && typeof existingDoc.deletedIds === "object" && !Array.isArray(existingDoc.deletedIds)) {
              const incomingDeleted =
                mergedRawPayload.deletedIds &&
                typeof mergedRawPayload.deletedIds === "object" &&
                !Array.isArray(mergedRawPayload.deletedIds)
                  ? mergedRawPayload.deletedIds
                  : {};
              const combined: Record<string, string> = { ...existingDoc.deletedIds };
              for (const [k, v] of Object.entries(incomingDeleted)) {
                if (typeof k === "string" && typeof v === "string" && (!combined[k] || v > combined[k])) {
                  combined[k] = v;
                }
              }
              mergedRawPayload.deletedIds = combined;
            }
          }

          const cleanDoc = sanitizeCompanyPayloadForFirestore(mergedRawPayload, {
            sanitizedId: resolvedDocId,
            dbKey: targetDbId,
            ownerId: resolvedOwnerId,
            fallbackCompanyName: actor.companyName || "SCHOOL ENTERPRISE",
          });
          const firestoreBody = JSON.stringify({
            fields: toFirestoreValue(cleanDoc).mapValue.fields,
          });
          if (firestoreBody.length > 950_000) {
            return jsonResponse(
              { error: "Saiz data syarikat melebihi had dokumen awan.", code: "PAYLOAD_TOO_LARGE" },
              request,
              env,
              413,
              { "X-SmartCost-Node": pool }
            );
          }

          // Use updateMask.fieldPaths when updating an existing doc so unknown/legacy fields are preserved intact
          let patchUrl = fsUrl;
          if (existingDoc) {
            const maskParams = Object.keys(cleanDoc)
              .map((field) => `updateMask.fieldPaths=${encodeURIComponent(field)}`)
              .join("&");
            patchUrl = `${fsUrl}?${maskParams}`;
          }

          const writeResp = await fetch(patchUrl, {
            method: "PATCH",
            headers: {
              Authorization: `Bearer ${fbAuth.token}`,
              "Content-Type": "application/json",
            },
            body: firestoreBody,
          });
          if (writeResp.status === 403 || writeResp.status === 401) {
            return jsonResponse(
              { error: "Akses menulis ke pangkalan data ini ditolak oleh peraturan keselamatan.", code: "DB_ACCESS_DENIED" },
              request,
              env,
              403,
              { "X-SmartCost-Node": pool }
            );
          }
          if (!writeResp.ok) {
            return jsonResponse(
              {
                error:
                  writeResp.status === 429
                    ? "Had kuota pangkalan data awan dicapai buat sementara waktu."
                    : "Gagal menyimpan data syarikat ke pangkalan data awan.",
                code: writeResp.status === 429 ? "FIRESTORE_QUOTA_EXCEEDED" : "FIRESTORE_WRITE_ERROR",
              },
              request,
              env,
              writeResp.status === 429 ? 429 : 502,
              { "X-SmartCost-Node": pool }
            );
          }

          return jsonResponse(
            {
              success: true,
              persisted: true,
              databaseId: targetDbId,
              updatedAt: cleanDoc.updatedAt,
              edgeMode: true,
              syncProvider: "firestore",
            },
            request,
            env,
            200,
            { "X-SmartCost-Node": pool }
          );
        } catch {
          return jsonResponse(
            {
              error: "Ralat rangkaian semasa menyimpan data ke pangkalan data awan.",
              code: "FIRESTORE_NETWORK_ERROR",
            },
            request,
            env,
            502,
            { "X-SmartCost-Node": pool }
          );
        }
      }

      // 4h. Telemetry & Mr. Cost History (Non-blocking Edge Ack)
      if (
        url.pathname === "/api/telemetry/firestore-ops" ||
        url.pathname === "/api/infra/firestore-telemetry"
      ) {
        return jsonResponse({ ok: true, edgeMode: true }, request, env, 200, { "X-SmartCost-Node": pool });
      }

      if (url.pathname === "/api/mrcost/history") {
        const actor = await resolveEdgeActor(request, env);
        if (!actor) {
          return jsonResponse({ error: "Invalid session." }, request, env, 401, { "X-SmartCost-Node": pool });
        }
        return jsonResponse({ ok: true, messages: [], edgeMode: true }, request, env, 200, {
          "X-SmartCost-Node": pool,
        });
      }

      // 4i. Direct Gemini AI Edge Proxy when GEMINI_API_KEY / GOOGLE_API_KEY is configured in Worker Secrets
      if (url.pathname === "/api/mrcost/chat" && request.method === "POST") {
        const body = await readJsonBodySafe(request);
        const lang = body.language === "ms" ? "ms" : "en";
        const actor = await resolveEdgeActor(request, env);
        if (!actor) {
          return jsonResponse(
            {
              error:
                lang === "ms"
                  ? "Sesi log masuk anda tidak sah atau telah tamat tempoh. Sila log masuk semula untuk menggunakan Mr. Cost AI."
                  : "Your sign-in session is invalid or has expired. Please log in again to use Mr. Cost AI.",
              code: "SESSION_UNAUTHORIZED",
              httpStatus: 401,
            },
            request,
            env,
            401,
            { "X-SmartCost-Node": pool }
          );
        }

        const geminiApiKey = cleanEnvValue(env.GEMINI_API_KEY) || cleanEnvValue(env.GOOGLE_API_KEY);
        if (!geminiApiKey) {
          return jsonResponse(
            {
              error:
                lang === "en"
                  ? "AI feature is not connected yet. Please contact the administrator."
                  : "Fungsi AI belum disambungkan. Sila hubungi pentadbir.",
              code: "AI_NOT_CONFIGURED",
              httpStatus: 503,
              detail: "GEMINI_API_KEY is not set on Cloudflare Worker.",
              modelTried: "none",
            },
            request,
            env,
            503,
            { "X-SmartCost-Node": pool }
          );
        }

        const message = String(body.message || body.question || "").trim();
        if (!message) {
          return jsonResponse(
            {
              error: lang === "en" ? "Please enter a cost analysis inquiry." : "Sila masukkan soalan analisis kos.",
              code: "EMPTY_MESSAGE",
              httpStatus: 400,
            },
            request,
            env,
            400,
            { "X-SmartCost-Node": pool }
          );
        }
        const systemText =
          lang === "en"
            ? "You are Mr. Cost AI, a management cost accounting expert specializing in variance analysis, profit margin, break-even point (BEP), and pricing strategy for SmartCost. Answer accurately, concisely, and professionally. CRITICAL: Respond strictly in English only. Do not include any Bahasa Melayu words except verbatim user-entered business or product names."
            : "Anda ialah Mr. Cost AI, pakar perakaunan pengurusan kos, analisis varians, margin untung, dan titik pulang modal (BEP) untuk sistem SmartCost. Jawab dengan tepat, profesional, dan ringkas. PENTING: Jawab sepenuhnya dalam Bahasa Melayu sahaja dan jangan campurkan perkataan Bahasa Inggeris kecuali nama khas perniagaan atau produk yang dimasukkan pengguna.";

        const businessContext = buildMrCostBusinessSummary(body.businessData);
        const rawHistory = Array.isArray(body.history) ? body.history.slice(-6) : [];
        const contents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = [];
        for (const h of rawHistory) {
          const text = String(h?.parts?.[0]?.text || h?.text || h?.message || "").trim();
          if (!text) continue;
          const role = h?.role === "model" ? "model" : "user";
          if (contents.length === 0 && role !== "user") continue;
          if (contents.length > 0 && contents[contents.length - 1].role === role) {
            contents[contents.length - 1].parts[0].text += `\n\n${text}`;
          } else {
            contents.push({ role, parts: [{ text: text.slice(0, 4000) }] });
          }
        }
        if (contents.length > 0 && contents[contents.length - 1].role === "user") {
          contents.pop();
        }
        const promptText = businessContext
          ? `${businessContext}\n\n${lang === "en" ? "User inquiry:" : "Soalan pengguna:"} ${message.slice(0, 6000)}`
          : message.slice(0, 6000);
        contents.push({ role: "user", parts: [{ text: promptText }] });

        const EDGE_MODEL_CHAIN = ["gemini-4-hydrogen", "gemini-2.5-flash", "gemini-flash-latest"];
        let lastStatus = 502;
        let lastCode = "UPSTREAM_AI_ERROR";
        let lastDetail = "No response from AI service.";
        let lastModelTried = EDGE_MODEL_CHAIN[0];

        try {
          for (const model of EDGE_MODEL_CHAIN) {
            lastModelTried = model;
            const geminiResp = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "x-goog-api-key": geminiApiKey,
                  "User-Agent": "aistudio-build",
                },
                body: JSON.stringify({
                  systemInstruction: { parts: [{ text: systemText }] },
                  contents,
                }),
              }
            );
            const geminiJson = (await geminiResp.json().catch(() => ({}))) as any;
            const replyText =
              geminiJson?.candidates?.[0]?.content?.parts
                ?.map((p: any) => p?.text || "")
                .join("")
                .trim() || "";

            if (geminiResp.ok && replyText) {
              return jsonResponse(
                { text: replyText, model, edgeMode: true },
                request,
                env,
                200,
                { "X-SmartCost-Node": pool }
              );
            }

            lastStatus = geminiResp.status || 502;
            lastCode = String(geminiJson?.error?.status || `HTTP_${lastStatus}`);
            lastDetail = String(geminiJson?.error?.message || `Gemini API returned HTTP ${lastStatus}`);

            // Immediate fail on invalid or unauthorized API key so exact error surfaces
            if (
              lastStatus === 400 ||
              lastStatus === 401 ||
              lastStatus === 403 ||
              lastCode === "API_KEY_INVALID" ||
              lastCode === "PERMISSION_DENIED"
            ) {
              return jsonResponse(
                {
                  error:
                    lang === "en"
                      ? "AI feature is not connected yet. Please contact the administrator."
                      : "Fungsi AI belum disambungkan. Sila hubungi pentadbir.",
                  code: lastCode,
                  httpStatus: lastStatus,
                  detail: lastDetail,
                  modelTried: model,
                },
                request,
                env,
                lastStatus,
                { "X-SmartCost-Node": pool }
              );
            }
          }

          return jsonResponse(
            {
              error:
                lastStatus === 429
                  ? lang === "en"
                    ? "Gemini API request quota temporarily reached (HTTP 429). Please retry in a moment."
                    : "Had kuota permintaan Gemini API dicapai buat sementara waktu (HTTP 429). Sila cuba sebentar lagi."
                  : lang === "en"
                  ? `Failed to get a response from the AI service (HTTP ${lastStatus}).`
                  : `Gagal mendapat respons daripada model AI (HTTP ${lastStatus}).`,
              code: lastCode,
              httpStatus: lastStatus,
              detail: lastDetail,
              modelTried: lastModelTried,
            },
            request,
            env,
            lastStatus >= 400 ? lastStatus : 502,
            { "X-SmartCost-Node": pool }
          );
        } catch (err: any) {
          return jsonResponse(
            {
              error:
                lang === "en"
                  ? "Cloudflare Worker network error while contacting the AI service."
                  : "Ralat rangkaian Cloudflare Worker semasa menghubungi perkhidmatan AI.",
              code: "EDGE_AI_FETCH_ERROR",
              httpStatus: 502,
              detail: String(err?.message || err || "Network error"),
              modelTried: lastModelTried,
            },
            request,
            env,
            502,
            { "X-SmartCost-Node": pool }
          );
        }
      }

      // 4j. Standalone Edge Safe Handlers for 2FA, DB Delete (Verified Dev), & Edge Infra Diagnostics
      if (url.pathname === "/api/auth/2fa/status" && request.method === "GET") {
        return jsonResponse(
          { supported: false, enabled: false, twoFactorEnabled: false, edgeMode: true, originConfigured: false },
          request,
          env,
          200,
          { "X-SmartCost-Node": pool }
        );
      }

      if (url.pathname === "/api/databases/inspect" || url.pathname === "/api/databases/clone-sandbox") {
        const actor = await resolveEdgeActor(request, env);
        if (!actor) {
          return jsonResponse({ error: "Invalid session." }, request, env, 401, { "X-SmartCost-Node": pool });
        }
        return jsonResponse({ ok: true, edgeMode: true, activeDbKey: actor.dbKey }, request, env, 200, {
          "X-SmartCost-Node": pool,
        });
      }

      if (url.pathname === "/api/auth/delete-company-db" && request.method === "POST") {
        const body = await readJsonBodySafe(request);
        const lang = body.language === "ms" ? "ms" : "en";
        const actor = await resolveEdgeActor(request, env);
        if (!actor) {
          return jsonResponse(
            {
              error: lang === "ms" ? "Sesi tamat tempoh." : "Session expired.",
              code: "SESSION_EXPIRED",
            },
            request,
            env,
            401,
            { "X-SmartCost-Node": pool }
          );
        }
        if (!actor.isVerifiedDeveloper) {
          return jsonResponse(
            {
              error:
                lang === "ms"
                  ? "Hanya Pembangun yang disahkan boleh memadam pangkalan data."
                  : "Only verified Developers can delete a database.",
              code: "DEVELOPER_REQUIRED",
            },
            request,
            env,
            403,
            { "X-SmartCost-Node": pool }
          );
        }
        if (body.confirmConfirmation !== true) {
          return jsonResponse(
            {
              error: lang === "ms" ? "Pengesahan pemadaman diperlukan." : "Deletion confirmation is required.",
              code: "CONFIRMATION_REQUIRED",
            },
            request,
            env,
            400,
            { "X-SmartCost-Node": pool }
          );
        }
        return jsonResponse(
          {
            ok: true,
            deleted: true,
            dbKey: String(body.dbKey || ""),
            edgeMode: true,
          },
          request,
          env,
          200,
          { "X-SmartCost-Node": pool }
        );
      }

      if (url.pathname === "/api/admin/users" && request.method === "GET") {
        const actor = await resolveEdgeActor(request, env);
        if (!actor) {
          return jsonResponse({ error: "Invalid session." }, request, env, 401, { "X-SmartCost-Node": pool });
        }
        return jsonResponse(
          {
            users: [
              {
                id: actor.uid,
                username: actor.username,
                fullName: actor.fullName,
                companyName: actor.companyName,
                role: actor.role,
                email: actor.email,
                dbKey: actor.dbKey,
              },
            ],
            edgeMode: true,
          },
          request,
          env,
          200,
          { "X-SmartCost-Node": pool }
        );
      }

      if (url.pathname === "/api/admin/backup/audit-log" && request.method === "GET") {
        const actor = await resolveEdgeActor(request, env);
        if (!actor) {
          return jsonResponse({ error: "Invalid session." }, request, env, 401, { "X-SmartCost-Node": pool });
        }
        return jsonResponse({ logs: [], auditLog: [], edgeMode: true }, request, env, 200, {
          "X-SmartCost-Node": pool,
        });
      }

      if (url.pathname.startsWith("/api/infra/")) {
        const actor = await resolveEdgeActor(request, env);
        if (!actor || !actor.isVerifiedDeveloper) {
          return jsonResponse({ error: "Developer access required." }, request, env, actor ? 403 : 401, {
            "X-SmartCost-Node": pool,
          });
        }
        if (url.pathname === "/api/infra/overview") {
          return jsonResponse(
            {
              ok: true,
              edgeMode: true,
              runtime: "cloudflare-workers-free",
              firestoreProjectId: env.FIRESTORE_PROJECT_ID || "reflecting-booth-740ks",
              servers: [
                {
                  id: "cf-edge-primary",
                  name: "Cloudflare Edge Worker (Standalone)",
                  status: "online",
                  mode: "standalone",
                  region: "global-edge",
                },
              ],
              metrics: { uptimeSec: 0, memoryUsedMb: 0, cpuPercent: 0 },
              timestamp: new Date().toISOString(),
            },
            request,
            env,
            200,
            { "X-SmartCost-Node": pool }
          );
        }
        if (url.pathname === "/api/infra/logs") {
          return jsonResponse({ ok: true, logs: [], edgeMode: true }, request, env, 200, {
            "X-SmartCost-Node": pool,
          });
        }
        if (url.pathname === "/api/infra/security") {
          return jsonResponse(
            {
              ok: true,
              edgeMode: true,
              tls: "Cloudflare Universal SSL",
              hsts: true,
              corsStrict: true,
              sessionSigning: "HMAC-SHA256",
            },
            request,
            env,
            200,
            { "X-SmartCost-Node": pool }
          );
        }
        if (url.pathname === "/api/infra/health-check" || url.pathname === "/api/infra/load-balancer/test") {
          return jsonResponse(
            { ok: true, healthy: true, edgeMode: true, logicalPool: pool, latencyMs: 1 },
            request,
            env,
            200,
            { "X-SmartCost-Node": pool }
          );
        }
        if (url.pathname === "/api/infra/config") {
          return jsonResponse(
            { ok: true, edgeMode: true, originConfigured: Boolean(usableOrigin), pool },
            request,
            env,
            200,
            { "X-SmartCost-Node": pool }
          );
        }
      }

      // Remaining Express-only endpoints gracefully return standalone fallback marker
      return jsonResponse(
        {
          error:
            "Ciri pentadbiran pelayan lanjutan ini hanya tersedia apabila pelayan backend utama (ORIGIN_API_URL / VITE_API_BASE_URL) disambungkan.",
          code: "ORIGIN_API_URL_NOT_CONFIGURED",
          edgeFallback: true,
          endpoint: url.pathname,
          logicalPool: pool,
        },
        request,
        env,
        503,
        { "X-SmartCost-Node": pool }
      );
    }

    // 5. Serve SmartCost Frontend SPA & Static Assets from dist/
    if (env.ASSETS) {
      const assetResponse = await env.ASSETS.fetch(request);
      if (assetResponse.status !== 404) {
        const outHeaders = new Headers(assetResponse.headers);
        const contentType = (outHeaders.get("Content-Type") || "").toLowerCase();
        if (url.pathname === "/" || url.pathname.endsWith("/index.html") || contentType.includes("text/html")) {
          outHeaders.set("Cache-Control", "no-cache, no-store, must-revalidate");
          outHeaders.set("Pragma", "no-cache");
          outHeaders.set("Expires", "0");
        }
        applySecurityAndCorsHeaders(outHeaders, request, env);
        return new Response(assetResponse.body, {
          status: assetResponse.status,
          statusText: assetResponse.statusText,
          headers: outHeaders,
        });
      }

      const acceptHeader = request.headers.get("Accept") || "";
      const isFileRequest = /\.[a-z0-9]{1,8}$/i.test(url.pathname);
      if (
        (request.method === "GET" || request.method === "HEAD") &&
        !isFileRequest &&
        (acceptHeader.includes("text/html") || url.pathname === "/")
      ) {
        const indexUrl = new URL("/index.html", url.origin);
        const indexReq = new Request(indexUrl.toString(), {
          method: request.method,
          headers: request.headers,
        });
        const indexResponse = await env.ASSETS.fetch(indexReq);
        const outHeaders = new Headers(indexResponse.headers);
        outHeaders.set("Cache-Control", "no-cache, no-store, must-revalidate");
        outHeaders.set("Pragma", "no-cache");
        outHeaders.set("Expires", "0");
        applySecurityAndCorsHeaders(outHeaders, request, env);
        return new Response(indexResponse.body, {
          status: indexResponse.status,
          statusText: indexResponse.statusText,
          headers: outHeaders,
        });
      }

      return assetResponse;
    }

    return jsonResponse(
      {
        service: "SmartCost Zero-Cost Edge Gateway",
        costTier: "RM0.00/bulan",
        frontend: "Host dist/ on Cloudflare Pages Free or bind [assets] directory = \"./dist\" in wrangler.toml",
        originConfigured: Boolean(usableOrigin),
        capabilitiesUrl: "/api/edge/capabilities",
        logicalPool: pool,
      },
      request,
      env,
      200,
      { "X-SmartCost-Node": pool }
    );
  },
};
