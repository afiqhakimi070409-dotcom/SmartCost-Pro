/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
  type Unsubscribe,
} from "firebase/firestore";
import { db, auth } from "../firebase";
import { handleFirestoreError, OperationType } from "./firestoreErrors";
import { getAuthFetchHeaders } from "./authSessionClient";
import { apiUrl, getFetchCredentialsMode } from "./apiBase";

let pendingReads = 0;
let pendingWrites = 0;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

export const OFFLINE_SYNC_QUEUE_KEY = "smartcost_offline_sync_queue_v1";
export const MAX_DELETED_IDS = 500;
export const MAX_TOMBSTONE_AGE_MS = 90 * 24 * 60 * 60 * 1000; // 90 days

export interface CloudSaveResult {
  ok: boolean;
  status: "saved" | "offline_pending" | "error";
  code?: string;
  error?: string;
  savedAt?: string;
  hasPendingWrites?: boolean;
}

export interface CompanySnapshotEvent {
  exists: boolean;
  data: Record<string, any> | null;
  fromCache: boolean;
  hasPendingWrites: boolean;
  updatedAtMs: number;
}

export interface OfflineSyncQueueEntry {
  uid: string;
  companyId: string;
  dbKey: string;
  clientUpdatedAt: string;
  updatedBy: string;
  deletedIds?: Record<string, string>;
  payload: Record<string, any>;
}

export interface LocalCloudComparison {
  localProductCount: number;
  cloudProductCount: number;
  localItemCount: number;
  cloudItemCount: number;
  localUpdatedAt: string | null;
  cloudUpdatedAt: string | null;
  localIsNewer: boolean;
  cloudMissing: boolean;
}

function reportObservedFirestoreOp(reads: number, writes: number): void {
  pendingReads += reads;
  pendingWrites += writes;
  if (typeof window === "undefined") return;
  if (flushTimer) return;
  flushTimer = setTimeout(async () => {
    flushTimer = null;
    const r = pendingReads;
    const w = pendingWrites;
    pendingReads = 0;
    pendingWrites = 0;
    if (r <= 0 && w <= 0) return;
    try {
      const headers = await getAuthFetchHeaders({ "Content-Type": "application/json" });
      await fetch(apiUrl("/api/telemetry/firestore-ops"), {
        method: "POST",
        credentials: getFetchCredentialsMode(),
        headers,
        body: JSON.stringify({ readsDelta: r, writesDelta: w }),
      });
    } catch {
      // Non-blocking telemetry — ignore network errors
    }
  }, 1500);
}

export function isOfflineNetworkError(error: any): boolean {
  const code = String(error?.code || "").toLowerCase();
  const msg = String(error?.message || error || "").toLowerCase();
  return (
    code === "unavailable" ||
    code === "deadline-exceeded" ||
    msg.includes("the client is offline") ||
    msg.includes("offline") ||
    msg.includes("didn't respond") ||
    msg.includes("failed to fetch") ||
    msg.includes("network")
  );
}

export function isBrowserOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

export function sanitizeFirestoreDocId(keyOrName: string): string {
  return (keyOrName || "")
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, "_")
    .slice(0, 128);
}

function stripSecretsFromConfig(rawConfig: any): Record<string, unknown> {
  if (!rawConfig || typeof rawConfig !== "object" || Array.isArray(rawConfig)) return {};
  const {
    kataLaluanLogMasuk: _strippedPw,
    password: _strippedP,
    passwordHash: _strippedPh,
    salt: _strippedSalt,
    ...safeConfig
  } = rawConfig as Record<string, unknown>;
  return { ...safeConfig, kataLaluanLogMasuk: "" };
}

function stripSecretsFromTemplates(rawTemplates: any[]): any[] {
  return rawTemplates.slice(0, 500).map((tpl: any) => {
    if (!tpl || typeof tpl !== "object" || !tpl.konfigurasi || typeof tpl.konfigurasi !== "object") {
      return tpl;
    }
    return {
      ...tpl,
      konfigurasi: stripSecretsFromConfig(tpl.konfigurasi),
    };
  });
}

function parseTimestampMs(raw: any): number {
  if (!raw) return 0;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw?.toMillis === "function") {
    try {
      return raw.toMillis();
    } catch {
      return 0;
    }
  }
  if (typeof raw?.seconds === "number") {
    return raw.seconds * 1000 + Math.floor((raw.nanoseconds || 0) / 1e6);
  }
  if (typeof raw === "string") {
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export function getCompanyRecordUpdatedAtMs(data: any): number {
  if (!data || typeof data !== "object") return 0;
  const serverMs = parseTimestampMs(data.serverUpdatedAt);
  const clientMs = parseTimestampMs(data.clientUpdatedAt);
  const updatedMs = parseTimestampMs(data.updatedAt);
  const savedMs = parseTimestampMs(data.savedAt);
  return Math.max(serverMs, clientMs, updatedMs, savedMs, 0);
}

function pruneTombstones(map: Record<string, string>): Record<string, string> {
  const cutoffMs = Date.now() - MAX_TOMBSTONE_AGE_MS;
  const freshEntries = Object.entries(map).filter(([, ts]) => {
    const parsed = Date.parse(ts);
    return !Number.isFinite(parsed) || parsed >= cutoffMs;
  });
  freshEntries.sort((a, b) => a[1].localeCompare(b[1]));
  const trimmed =
    freshEntries.length > MAX_DELETED_IDS
      ? freshEntries.slice(freshEntries.length - MAX_DELETED_IDS)
      : freshEntries;
  return Object.fromEntries(trimmed);
}

/**
 * Extracts deletion tombstones when items/templates are removed between prevDb and nextDb.
 * Uses stable keys (`tpl:<id>`, `bm:<id>`, `bl:<id>`, `ob:<id>`, `ot:<id>`) mapped to ISO timestamp.
 */
export function collectDeletedIds(
  prevDb: any | null | undefined,
  nextDb: any | null | undefined,
  existingDeletedIds?: Record<string, string> | null
): Record<string, string> {
  const merged: Record<string, string> = {};
  if (existingDeletedIds && typeof existingDeletedIds === "object" && !Array.isArray(existingDeletedIds)) {
    for (const [k, v] of Object.entries(existingDeletedIds)) {
      if (typeof k === "string" && typeof v === "string" && k && v) {
        merged[k] = v;
      }
    }
  }
  if (nextDb?.deletedIds && typeof nextDb.deletedIds === "object" && !Array.isArray(nextDb.deletedIds)) {
    for (const [k, v] of Object.entries(nextDb.deletedIds)) {
      if (typeof k === "string" && typeof v === "string" && k && v) {
        if (!merged[k] || v > merged[k]) merged[k] = v;
      }
    }
  }
  if (!prevDb || !nextDb) return pruneTombstones(merged);

  const nowIso =
    typeof nextDb.clientUpdatedAt === "string" && nextDb.clientUpdatedAt
      ? nextDb.clientUpdatedAt
      : typeof nextDb.updatedAt === "string" && nextDb.updatedAt
        ? nextDb.updatedAt
        : new Date().toISOString();

  const recordDiff = (prefix: string, prevArr: any, nextArr: any) => {
    if (!Array.isArray(prevArr) || !Array.isArray(nextArr)) return;
    const nextIds = new Set<string>();
    for (const item of nextArr) {
      if (item && item.id !== undefined && item.id !== null) {
        nextIds.add(String(item.id));
      }
    }
    for (const item of prevArr) {
      if (item && item.id !== undefined && item.id !== null) {
        const idStr = String(item.id);
        if (!nextIds.has(idStr)) {
          merged[`${prefix}:${idStr}`] = nowIso;
        }
      }
    }
    // If an ID reappears in nextArr, clear its tombstone so restored/re-created items survive
    for (const idStr of nextIds) {
      delete merged[`${prefix}:${idStr}`];
    }
  };

  recordDiff("tpl", prevDb.templates, nextDb.templates);
  recordDiff("bm", prevDb.bahanMentah, nextDb.bahanMentah);
  recordDiff("bl", prevDb.buruhLangsung, nextDb.buruhLangsung);
  recordDiff("ob", prevDb.overheadBerubah, nextDb.overheadBerubah);
  recordDiff("ot", prevDb.overheadTetap, nextDb.overheadTetap);

  return pruneTombstones(merged);
}

/**
 * Removes any templates/cost items flagged in `deletedIds` tombstones so deleted items
 * never resurrect across devices during reconnect or snapshot reconciliation.
 */
export function applyTombstonesToCompanyDb<T extends Record<string, any>>(dbData: T): T {
  const tombstones = dbData?.deletedIds;
  if (!tombstones || typeof tombstones !== "object" || Array.isArray(tombstones)) {
    return dbData;
  }
  const hasAny = Object.keys(tombstones).length > 0;
  if (!hasAny) return dbData;

  const filterList = (prefix: string, arr: any) => {
    if (!Array.isArray(arr)) return arr;
    return arr.filter((item) => {
      if (!item || item.id === undefined || item.id === null) return true;
      return !Object.prototype.hasOwnProperty.call(tombstones, `${prefix}:${String(item.id)}`);
    });
  };

  const nextTemplates = Array.isArray(dbData.templates)
    ? dbData.templates.filter((tpl: any) => {
        if (!tpl || tpl.id === undefined || tpl.id === null) return true;
        return !Object.prototype.hasOwnProperty.call(tombstones, `tpl:${String(tpl.id)}`);
      })
    : dbData.templates;

  return {
    ...dbData,
    // Keep at least 1 template if filtering would erase everything unexpectedly
    templates:
      Array.isArray(nextTemplates) && nextTemplates.length > 0 ? nextTemplates : dbData.templates,
    bahanMentah: filterList("bm", dbData.bahanMentah),
    buruhLangsung: filterList("bl", dbData.buruhLangsung),
    overheadBerubah: filterList("ob", dbData.overheadBerubah),
    overheadTetap: filterList("ot", dbData.overheadTetap),
  };
}

/**
 * Compares local cached business data vs Cloud document for safe one-time user-approved migration.
 */
export function compareLocalAndCloudDb(localDb: any | null, cloudDb: any | null): LocalCloudComparison {
  const countItems = (d: any) => {
    if (!d || typeof d !== "object") return 0;
    return (
      (Array.isArray(d.bahanMentah) ? d.bahanMentah.length : 0) +
      (Array.isArray(d.buruhLangsung) ? d.buruhLangsung.length : 0) +
      (Array.isArray(d.overheadBerubah) ? d.overheadBerubah.length : 0) +
      (Array.isArray(d.overheadTetap) ? d.overheadTetap.length : 0)
    );
  };

  const localMs = getCompanyRecordUpdatedAtMs(localDb);
  const cloudMs = getCompanyRecordUpdatedAtMs(cloudDb);
  const localProductCount = Array.isArray(localDb?.templates) ? localDb.templates.length : 0;
  const cloudProductCount = Array.isArray(cloudDb?.templates) ? cloudDb.templates.length : 0;
  const cloudMissing = !cloudDb || cloudProductCount === 0;

  return {
    localProductCount,
    cloudProductCount,
    localItemCount: countItems(localDb),
    cloudItemCount: countItems(cloudDb),
    localUpdatedAt: typeof localDb?.updatedAt === "string" ? localDb.updatedAt : null,
    cloudUpdatedAt: typeof cloudDb?.updatedAt === "string" ? cloudDb.updatedAt : null,
    localIsNewer: cloudMissing ? localProductCount > 0 : localMs > cloudMs + 1000,
    cloudMissing,
  };
}

// Offline Queue Helpers (localStorage acts strictly as a temporary per-uid + per-company offline queue)
function makeOfflineQueueKey(uid: string, companyId: string): string {
  return `${uid}::${companyId}`;
}

export function readOfflineSyncQueue(): Record<string, OfflineSyncQueueEntry> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(OFFLINE_SYNC_QUEUE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function enqueueOfflineSyncChange(entry: OfflineSyncQueueEntry): void {
  if (typeof window === "undefined" || !entry?.uid || !entry?.dbKey) return;
  const safeCompanyId = sanitizeFirestoreDocId(entry.companyId || entry.dbKey);
  if (!safeCompanyId) return;
  try {
    const queue = readOfflineSyncQueue();
    const scopedKey = makeOfflineQueueKey(entry.uid, safeCompanyId);
    queue[scopedKey] = {
      ...entry,
      companyId: safeCompanyId,
    };
    localStorage.setItem(OFFLINE_SYNC_QUEUE_KEY, JSON.stringify(queue));
  } catch {}
}

/**
 * Returns ONLY queued offline entries whose `uid` AND `companyId`/`dbKey` match the active user session.
 * Prevents Company A's pending offline changes from ever flushing into Company B on a shared device.
 */
export function getFlushableOfflineEntries(activeUid: string, activeDbKey: string): OfflineSyncQueueEntry[] {
  const cleanUid = String(activeUid || "").trim();
  const safeCompanyId = sanitizeFirestoreDocId(activeDbKey);
  if (!cleanUid || !safeCompanyId) return [];
  const queue = readOfflineSyncQueue();
  return Object.values(queue).filter(
    (entry) =>
      Boolean(entry) &&
      entry.uid === cleanUid &&
      (entry.companyId === safeCompanyId || sanitizeFirestoreDocId(entry.dbKey) === safeCompanyId) &&
      Boolean(entry.payload)
  );
}

export function clearOfflineSyncQueueEntry(dbKey: string, uid?: string): void {
  if (typeof window === "undefined" || !dbKey) return;
  const safeCompanyId = sanitizeFirestoreDocId(dbKey);
  const cleanUid = String(uid || "").trim();
  try {
    const queue = readOfflineSyncQueue();
    let changed = false;
    if (cleanUid) {
      const scopedKey = makeOfflineQueueKey(cleanUid, safeCompanyId);
      if (queue[scopedKey]) {
        delete queue[scopedKey];
        changed = true;
      }
      // Also remove legacy unscoped entry ONLY if its uid explicitly matches
      if (queue[dbKey] && queue[dbKey].uid === cleanUid) {
        delete queue[dbKey];
        changed = true;
      }
    } else if (queue[dbKey] && !queue[dbKey].uid) {
      delete queue[dbKey];
      changed = true;
    }
    if (!changed) return;
    if (Object.keys(queue).length === 0) {
      localStorage.removeItem(OFFLINE_SYNC_QUEUE_KEY);
    } else {
      localStorage.setItem(OFFLINE_SYNC_QUEUE_KEY, JSON.stringify(queue));
    }
  } catch {}
}

/**
 * Fetches authoritative user profile from Firestore server first (with cache fallback if offline).
 */
export async function fetchUserProfileFromFirestore(uid: string): Promise<Record<string, any> | null> {
  const cleanUid = String(uid || "").trim();
  if (!cleanUid || !auth.currentUser) return null;
  const docRef = doc(db, "users", cleanUid);
  if (!isBrowserOffline()) {
    try {
      const serverSnap = await getDocFromServer(docRef);
      reportObservedFirestoreOp(1, 0);
      return serverSnap.exists() ? serverSnap.data() : null;
    } catch {
      // Fallback to cache only if server unreachable
    }
  }
  try {
    const snap = await getDoc(docRef);
    reportObservedFirestoreOp(1, 0);
    return snap.exists() ? snap.data() : null;
  } catch {
    return null;
  }
}

/**
 * Real-time Firestore listener (`onSnapshot`) for a single company document.
 * Always receives server updates across all devices immediately.
 */
export function subscribeCompanyFromFirestore(
  companyKeyOrId: string,
  handlers: {
    onData: (event: CompanySnapshotEvent) => void;
    onError?: (error: Error & { code?: string }) => void;
  }
): Unsubscribe | null {
  const sanitizedId = sanitizeFirestoreDocId(companyKeyOrId);
  if (!sanitizedId || !auth.currentUser) {
    return null;
  }

  const docRef = doc(db, "companies", sanitizedId);
  try {
    return onSnapshot(
      docRef,
      { includeMetadataChanges: true },
      (snapshot) => {
        const { fromCache, hasPendingWrites } = snapshot.metadata;
        if (!snapshot.exists()) {
          handlers.onData({
            exists: false,
            data: null,
            fromCache,
            hasPendingWrites,
            updatedAtMs: 0,
          });
          return;
        }
        const data = snapshot.data() as Record<string, any>;
        handlers.onData({
          exists: true,
          data,
          fromCache,
          hasPendingWrites,
          updatedAtMs: getCompanyRecordUpdatedAtMs(data),
        });
      },
      (err) => {
        handlers.onError?.(err as Error & { code?: string });
      }
    );
  } catch (err: any) {
    handlers.onError?.(err as Error & { code?: string });
    return null;
  }
}

/**
 * Saves granular company updates directly to Firestore using `merge: true` + `serverTimestamp()`.
 * Returns honest status (`saved` | `offline_pending` | `error`) and never drops `0`/`false`/`""`.
 */
export async function saveCompanyChangesToFirestore(
  companyKeyOrId: string,
  companyData: Record<string, any>,
  meta?: {
    explicitDbKey?: string;
    updatedBy?: string;
    clientUpdatedAt?: string;
    deletedIds?: Record<string, string>;
    syncRevision?: number;
  }
): Promise<CloudSaveResult> {
  const uniqueKey = (meta?.explicitDbKey || companyData?.dbKey || companyKeyOrId || "").trim();
  const sanitizedId = sanitizeFirestoreDocId(uniqueKey);
  if (!sanitizedId) {
    return { ok: false, status: "error", code: "INVALID_DB_KEY", error: "Kunci pangkalan data tidak sah." };
  }

  const nowIso = meta?.clientUpdatedAt || new Date().toISOString();
  const updatedBy = String(meta?.updatedBy || auth.currentUser?.uid || "user").slice(0, 128);

  if (!auth.currentUser) {
    return {
      ok: false,
      status: "error",
      code: "UNAUTHENTICATED",
      error: "Sesi pengesahan Cloud diperlukan untuk menyimpan data.",
    };
  }

  const ownerId = auth.currentUser.uid;
  if (companyData?.ownerId && typeof companyData.ownerId === "string" && companyData.ownerId !== ownerId) {
    return {
      ok: false,
      status: "error",
      code: "OWNER_MISMATCH",
      error: "Identiti pemilik pangkalan data tidak sepadan.",
    };
  }

  const hasValidConfig =
    Boolean(companyData?.config) && typeof companyData.config === "object" && !Array.isArray(companyData.config);
  const hasNonEmptyTemplates = Array.isArray(companyData?.templates) && companyData.templates.length > 0;
  if (!hasValidConfig || !hasNonEmptyTemplates) {
    return {
      ok: false,
      status: "error",
      code: "INCOMPLETE_PAYLOAD",
      error: "Dokumen tidak lengkap (config dan templates diperlukan).",
    };
  }

  if (isBrowserOffline()) {
    enqueueOfflineSyncChange({
      uid: ownerId,
      companyId: sanitizedId,
      dbKey: uniqueKey,
      clientUpdatedAt: nowIso,
      updatedBy,
      deletedIds: meta?.deletedIds,
      payload: {
        ...companyData,
        dbKey: uniqueKey,
        ownerId,
        updatedAt: nowIso,
        clientUpdatedAt: nowIso,
        updatedBy,
        ...(meta?.deletedIds ? { deletedIds: meta.deletedIds } : {}),
      },
    });
    return {
      ok: false,
      status: "offline_pending",
      code: "OFFLINE",
      error: "Tiada sambungan internet. Perubahan disimpan dalam antrean luar talian.",
      hasPendingWrites: true,
    };
  }

  const path = `companies/${sanitizedId}`;
  try {
    const payload: Record<string, any> = {
      id: sanitizedId,
      ...(uniqueKey ? { dbKey: uniqueKey.slice(0, 128) } : {}),
      companyName: String(companyData.companyName || companyData.config?.namaSyarikat || "SCHOOL ENTERPRISE").slice(0, 128),
      ownerId,
      updatedAt:
        typeof companyData.updatedAt === "string" && companyData.updatedAt
          ? companyData.updatedAt.slice(0, 64)
          : nowIso,
      clientUpdatedAt: nowIso.slice(0, 64),
      serverUpdatedAt: serverTimestamp(),
      updatedBy,
      config: stripSecretsFromConfig(companyData.config),
      templates: stripSecretsFromTemplates(companyData.templates),
      version: String(companyData.version || "2.0").slice(0, 32),
      savedAt: nowIso.slice(0, 64),
      isDevSandbox: Boolean(companyData.isDevSandbox) && uniqueKey === "pengekosan_dev_sandbox_db",
    };
    if (typeof meta?.syncRevision === "number" && Number.isFinite(meta.syncRevision)) {
      payload.syncRevision = meta.syncRevision;
    } else if (typeof companyData.syncRevision === "number" && Number.isFinite(companyData.syncRevision)) {
      payload.syncRevision = companyData.syncRevision;
    }
    if (meta?.deletedIds && typeof meta.deletedIds === "object" && Object.keys(meta.deletedIds).length > 0) {
      payload.deletedIds = meta.deletedIds;
    } else if (
      companyData.deletedIds &&
      typeof companyData.deletedIds === "object" &&
      Object.keys(companyData.deletedIds).length > 0
    ) {
      payload.deletedIds = companyData.deletedIds;
    }
    if (typeof companyData.activeProductId === "string" && companyData.activeProductId.trim()) {
      payload.activeProductId = companyData.activeProductId.trim().slice(0, 128);
    }
    if (Array.isArray(companyData.bahanMentah)) payload.bahanMentah = companyData.bahanMentah.slice(0, 1000);
    if (Array.isArray(companyData.buruhLangsung)) payload.buruhLangsung = companyData.buruhLangsung.slice(0, 500);
    if (Array.isArray(companyData.overheadBerubah)) payload.overheadBerubah = companyData.overheadBerubah.slice(0, 500);
    if (Array.isArray(companyData.overheadTetap)) payload.overheadTetap = companyData.overheadTetap.slice(0, 500);

    await setDoc(doc(db, "companies", sanitizedId), payload, { merge: true });
    clearOfflineSyncQueueEntry(uniqueKey, ownerId);
    reportObservedFirestoreOp(0, 1);
    return {
      ok: true,
      status: "saved",
      savedAt: nowIso,
      hasPendingWrites: false,
    };
  } catch (error: any) {
    if (isOfflineNetworkError(error)) {
      enqueueOfflineSyncChange({
        uid: ownerId,
        companyId: sanitizedId,
        dbKey: uniqueKey,
        clientUpdatedAt: nowIso,
        updatedBy,
        deletedIds: meta?.deletedIds,
        payload: {
          ...companyData,
          dbKey: uniqueKey,
          ownerId,
          updatedAt: nowIso,
          clientUpdatedAt: nowIso,
          updatedBy,
          ...(meta?.deletedIds ? { deletedIds: meta.deletedIds } : {}),
        },
      });
      return {
        ok: false,
        status: "offline_pending",
        code: String(error?.code || "unavailable"),
        error: "Sambungan terputus. Perubahan menunggu penyelarasan semula.",
        hasPendingWrites: true,
      };
    }
    console.warn("[Firestore] Failed to sync company to cloud:", error);
    try {
      handleFirestoreError(error, OperationType.WRITE, path);
    } catch {}
    const code = String(error?.code || "write_error");
    return {
      ok: false,
      status: "error",
      code,
      error: code.includes("permission-denied")
        ? "Ditolak oleh peraturan keselamatan Cloud."
        : "Gagal menyimpan data ke Cloud. Sila cuba semula.",
    };
  }
}

export async function syncCompanyToFirestore(
  companyKeyOrId: string,
  companyData: any,
  explicitDbKey?: string
): Promise<boolean> {
  const result = await saveCompanyChangesToFirestore(companyKeyOrId, companyData, { explicitDbKey });
  return result.ok;
}

export async function fetchCompanyFromFirestore(
  companyKeyOrId: string,
  fallbackCompanyName?: string,
  preferServer = true
): Promise<any | null> {
  const sanitizedId = sanitizeFirestoreDocId(companyKeyOrId);
  if (!sanitizedId || !auth.currentUser) {
    return null;
  }

  const readDoc = async (id: string) => {
    const ref = doc(db, "companies", id);
    if (preferServer && !isBrowserOffline()) {
      try {
        const sSnap = await getDocFromServer(ref);
        reportObservedFirestoreOp(1, 0);
        return sSnap;
      } catch {
        // Fallback to cached getDoc if server temporarily unreachable
      }
    }
    const snap = await getDoc(ref);
    reportObservedFirestoreOp(1, 0);
    return snap;
  };

  const path = `companies/${sanitizedId}`;
  try {
    const snap = await readDoc(sanitizedId);
    if (snap.exists()) {
      return snap.data();
    }
    if (fallbackCompanyName && fallbackCompanyName !== companyKeyOrId) {
      const legacyId = sanitizeFirestoreDocId(fallbackCompanyName.toLowerCase());
      if (legacyId && legacyId !== sanitizedId) {
        const legacySnap = await readDoc(legacyId);
        if (legacySnap.exists()) {
          const data = legacySnap.data();
          if (!data?.dbKey || data.dbKey === companyKeyOrId) {
            return data;
          }
        }
      }
    }
    return null;
  } catch (error) {
    console.warn("[Firestore] Failed to fetch company from cloud:", error);
    if (!isOfflineNetworkError(error)) {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch {}
    }
    return null;
  }
}

/**
 * Syncs user profile to Firestore WITHOUT overwriting an existing Cloud `dbKey` or `role`.
 */
export async function syncUserProfileToFirestore(userProfile: any): Promise<boolean> {
  const userId = userProfile.id || auth.currentUser?.uid;
  if (!userId || !auth.currentUser || isBrowserOffline()) return false;
  // Owner-only write protection against mismatched client ID
  if (userId !== auth.currentUser.uid) return false;
  const path = `users/${userId}`;

  try {
    const existingProfile = await fetchUserProfileFromFirestore(userId);
    if (existingProfile) {
      // Only update safe display fields; never clobber an existing Cloud dbKey or role!
      const updatePayload: Record<string, any> = {
        id: existingProfile.id || userId,
        username: userProfile.username || existingProfile.username || "user",
        fullName: userProfile.fullName || existingProfile.fullName || "User",
        email: existingProfile.email || userProfile.email || auth.currentUser?.email || "",
        role: existingProfile.role || "staf",
        companyName: userProfile.companyName || existingProfile.companyName || "SCHOOL ENTERPRISE",
        dbKey: existingProfile.dbKey || userProfile.dbKey || `pengekosan_userdb_${userId}`,
        createdAt: existingProfile.createdAt || userProfile.createdAt || new Date().toISOString(),
      };
      await setDoc(doc(db, "users", userId), updatePayload, { merge: true });
      reportObservedFirestoreOp(0, 1);
      return true;
    }

    const payload = {
      id: userId,
      username: String(userProfile.username || "user").slice(0, 64),
      fullName: String(userProfile.fullName || "User").slice(0, 100),
      email: String(userProfile.email || auth.currentUser?.email || "").slice(0, 128),
      role: userProfile.role || "staf",
      companyName: String(userProfile.companyName || "SCHOOL ENTERPRISE").slice(0, 128),
      dbKey: String(userProfile.dbKey || `pengekosan_userdb_${userId}`).slice(0, 128),
      createdAt: userProfile.createdAt || new Date().toISOString(),
    };

    await setDoc(doc(db, "users", userId), payload, { merge: true });
    reportObservedFirestoreOp(0, 1);
    return true;
  } catch (error) {
    console.warn("[Firestore] Failed to sync user profile:", error);
    if (!isOfflineNetworkError(error)) {
      try {
        handleFirestoreError(error, OperationType.WRITE, path);
      } catch {}
    }
    return false;
  }
}

export interface FirestoreDeleteResult {
  ok: boolean;
  skipped?: boolean;
  reasonCode?: "RULES_DENIED" | "ID_MISMATCH" | "SERVER_ERROR";
  errorStep?: string;
}

export interface FirestoreDeleteOptions {
  isServerVerifiedDev?: boolean;
  devEmail?: string;
}

export async function deleteCompanyFromFirestore(
  dbKey: string,
  options?: FirestoreDeleteOptions
): Promise<FirestoreDeleteResult> {
  const cleanDbKey = (dbKey || "").trim();
  const sanitizedId = sanitizeFirestoreDocId(cleanDbKey);
  if (!sanitizedId) {
    return { ok: false, reasonCode: "ID_MISMATCH", errorStep: "Pengecam database tidak sepadan." };
  }

  if (!auth.currentUser || isBrowserOffline()) {
    return { ok: true, skipped: true };
  }

  const fbEmail = (auth.currentUser.email || "").trim().toLowerCase();
  const devEmail = (options?.devEmail || "").trim().toLowerCase();
  const isMismatchedPasskeyDev = Boolean(options?.isServerVerifiedDev && (!devEmail || fbEmail !== devEmail));

  try {
    const docRef = doc(db, "companies", sanitizedId);
    const snap = await getDoc(docRef);
    reportObservedFirestoreOp(1, 0);
    if (!snap.exists()) {
      return { ok: true, skipped: true };
    }
    await deleteDoc(docRef);
    reportObservedFirestoreOp(0, 1);
    return { ok: true };
  } catch (error: any) {
    if (isOfflineNetworkError(error)) {
      return { ok: false, reasonCode: "SERVER_ERROR", errorStep: "Ralat pelayan. Cuba lagi." };
    }
    const errCode = String(error?.code || "").toLowerCase();
    const errMsg = String(error?.message || "").toLowerCase();
    if (errCode.includes("permission-denied") || errMsg.includes("missing or insufficient permissions")) {
      if (isMismatchedPasskeyDev) {
        return { ok: true, skipped: true };
      }
      return { ok: false, reasonCode: "RULES_DENIED", errorStep: "Ditolak oleh peraturan pangkalan data." };
    }
    console.warn("[Firestore] Failed to delete company document from cloud:", error);
    return { ok: false, reasonCode: "SERVER_ERROR", errorStep: "Ralat pelayan. Cuba lagi." };
  }
}
