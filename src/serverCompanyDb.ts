/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Server-Side Isolated Company Database Storage
 * - Persists full company costing workspaces (templates, products, materials, overheads, store comparisons)
 *   on the server filesystem so logins from any device/browser load identical authoritative data.
 * - Enforces strict path traversal confinement, prototype pollution rejection, and credential stripping.
 */

import fs from "fs";
import path from "path";
import { COMPANY_DB_DIR } from "./serverPaths.ts";
import { createSabaideeMeeCelupDatabase, SABAIDEE_SEED_USER } from "./data/sabaideeSeed.ts";
import { createEmptyBusinessDatabase } from "./data/defaultTemplates.ts";
import { hasPrototypePollutionKey, sanitizeBackupContentPayload, sanitizePlainText } from "./serverValidation.ts";

const VALID_DB_ID_REGEX = /^[a-zA-Z0-9_\-:.]{1,128}$/;

function ensureCompanyDbDir(): void {
  if (!fs.existsSync(COMPANY_DB_DIR)) {
    fs.mkdirSync(COMPANY_DB_DIR, { recursive: true });
  }
}

export function resolveCompanyDbFilePath(databaseId: string): string | null {
  const clean = typeof databaseId === "string" ? databaseId.trim() : "";
  if (!clean || !VALID_DB_ID_REGEX.test(clean)) return null;
  const safeFileName = `${clean.replace(/[^a-zA-Z0-9_\-]/g, "_")}.json`;
  const baseDir = path.resolve(COMPANY_DB_DIR);
  const resolved = path.resolve(baseDir, safeFileName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

export function stripCredentialsFromCompanyDbPayload<T extends Record<string, any>>(payload: T): T {
  const clone = { ...payload } as Record<string, any>;
  if (clone.config && typeof clone.config === "object") {
    clone.config = { ...clone.config, kataLaluanLogMasuk: "" };
  }
  if (Array.isArray(clone.templates)) {
    clone.templates = clone.templates.map((tpl: any) => {
      if (!tpl || typeof tpl !== "object") return tpl;
      return {
        ...tpl,
        ...(tpl.konfigurasi && typeof tpl.konfigurasi === "object"
          ? { konfigurasi: { ...tpl.konfigurasi, kataLaluanLogMasuk: "" } }
          : {}),
      };
    });
  }
  return clone as T;
}

export function readServerCompanyDatabase(
  databaseId: string,
  options?: { isDeletedTombstone?: boolean; ownerUsername?: string; companyName?: string }
): Record<string, any> | null {
  const filePath = resolveCompanyDbFilePath(databaseId);
  if (!filePath) return null;

  ensureCompanyDbDir();

  if (fs.existsSync(filePath)) {
    try {
      const raw = fs.readFileSync(filePath, "utf-8");
      if (raw.trim().length > 0) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && Array.isArray(parsed.templates)) {
          // Ensure legacy Popia or unedited Dec 8 seed is upgraded cleanly for Sabaidee Siah
          const isSabaideeDb = databaseId.trim() === SABAIDEE_SEED_USER.dbKey;
          const isLegacyInSabaidee =
            isSabaideeDb &&
            (parsed.activeProductId === "popia-cabonara" ||
              parsed.activeProductId === "school-enterprise-primary-product" ||
              (parsed.seedTag === "sabaidee_mee_celup_v2" &&
                parsed.updatedAt === "2026-12-08T19:20:00.000Z"));
          if (isLegacyInSabaidee && !options?.isDeletedTombstone) {
            const seeded = createSabaideeMeeCelupDatabase(
              options?.ownerUsername || SABAIDEE_SEED_USER.username
            );
            writeServerCompanyDatabase(databaseId, seeded);
            return seeded;
          }
          return stripCredentialsFromCompanyDbPayload(parsed);
        }
      } else {
        console.warn("[ServerCompanyDb] Empty database file detected, falling back safely:", filePath);
      }
    } catch (err) {
      console.error("[ServerCompanyDb] Failed to read company database file:", err);
      throw new Error("DATABASE_READ_FAILED");
    }
  }

  if (options?.isDeletedTombstone) {
    return null;
  }

  if (databaseId.trim() === SABAIDEE_SEED_USER.dbKey) {
    const seeded = createSabaideeMeeCelupDatabase(
      options?.ownerUsername || SABAIDEE_SEED_USER.username
    );
    writeServerCompanyDatabase(databaseId, seeded);
    return seeded;
  }

  return null;
}

export function initializeServerCompanyDatabaseIfMissing(params: {
  databaseId: string;
  companyName: string;
  ownerUsername: string;
}): void {
  const filePath = resolveCompanyDbFilePath(params.databaseId);
  if (!filePath) return;
  ensureCompanyDbDir();
  if (fs.existsSync(filePath)) return;

  const dbPayload =
    params.databaseId.trim() === SABAIDEE_SEED_USER.dbKey
      ? createSabaideeMeeCelupDatabase(params.ownerUsername || SABAIDEE_SEED_USER.username)
      : createEmptyBusinessDatabase(params.companyName || "MY ENTERPRISE", params.ownerUsername);
  try {
    writeServerCompanyDatabase(params.databaseId, dbPayload);
  } catch (err) {
    console.warn("[ServerCompanyDb] Initial DB creation warning:", err);
  }
}

export function writeServerCompanyDatabase(
  databaseId: string,
  rawPayload: unknown
): { ok: boolean; error?: string; data?: Record<string, any> } {
  const filePath = resolveCompanyDbFilePath(databaseId);
  if (!filePath) {
    return { ok: false, error: "Kunci pangkalan data tidak sah." };
  }
  if (!rawPayload || typeof rawPayload !== "object" || hasPrototypePollutionKey(rawPayload)) {
    return { ok: false, error: "Format data pangkalan data tidak sah." };
  }

  const sanitized = sanitizeBackupContentPayload(rawPayload as Record<string, any>);
  if (!sanitized.valid || !sanitized.cleaned) {
    return { ok: false, error: sanitized.error || "Kandungan pangkalan data tidak sah." };
  }

  const cleanObj = stripCredentialsFromCompanyDbPayload(sanitized.cleaned);
  if (!Array.isArray(cleanObj.templates) || cleanObj.templates.length === 0) {
    return { ok: false, error: "Senarai produk (templates) mesti mengandungi sekurang-kurangnya satu produk." };
  }

  const nowIso = new Date().toISOString();
  const normalizedPayload: Record<string, any> = {
    version: typeof cleanObj.version === "string" ? cleanObj.version : "2.0",
    ...(typeof cleanObj.seedTag === "string" ? { seedTag: cleanObj.seedTag } : {}),
    companyId: databaseId.trim(),
    companyName:
      sanitizePlainText(cleanObj.companyName || cleanObj.config?.namaSyarikat || "SMARTCOST", 128) ||
      "SMARTCOST",
    createdAt: typeof cleanObj.createdAt === "string" ? cleanObj.createdAt : nowIso,
    updatedAt: typeof cleanObj.updatedAt === "string" ? cleanObj.updatedAt : nowIso,
    templates: cleanObj.templates,
    activeProductId:
      typeof cleanObj.activeProductId === "string" && cleanObj.activeProductId.trim()
        ? cleanObj.activeProductId.trim()
        : cleanObj.templates[0]?.id || "product-1",
    config: cleanObj.config && typeof cleanObj.config === "object" ? cleanObj.config : {},
    bahanMentah: Array.isArray(cleanObj.bahanMentah) ? cleanObj.bahanMentah : [],
    buruhLangsung: Array.isArray(cleanObj.buruhLangsung) ? cleanObj.buruhLangsung : [],
    overheadBerubah: Array.isArray(cleanObj.overheadBerubah) ? cleanObj.overheadBerubah : [],
    overheadTetap: Array.isArray(cleanObj.overheadTetap) ? cleanObj.overheadTetap : [],
    ...(cleanObj.isDevSandbox ? { isDevSandbox: true } : {}),
  };

  try {
    ensureCompanyDbDir();
    const tmp = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(normalizedPayload, null, 2), "utf-8");
    fs.renameSync(tmp, filePath);
    return { ok: true, data: normalizedPayload };
  } catch (err) {
    console.error("[ServerCompanyDb] Write error:", err);
    return { ok: false, error: "Gagal menulis data pangkalan data ke pelayan." };
  }
}

export function deleteServerCompanyDatabaseFile(databaseId: string): boolean {
  const filePath = resolveCompanyDbFilePath(databaseId);
  if (!filePath) return false;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    return true;
  } catch (err) {
    console.warn("[ServerCompanyDb] Delete error:", err);
    return false;
  }
}
