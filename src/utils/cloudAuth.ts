/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Shared Firebase Cloud Authentication helpers for SmartCost.
 * Enables cross-device username-or-email + password sign-in backed solely by
 * Firebase Authentication + Firestore /users/{uid} and /usernames/{usernameKey}
 * so AI Studio, Cloudflare Workers, and Android WebView share ONE identity store.
 */

import { doc, getDoc, getDocFromServer, setDoc } from "firebase/firestore";
import {
  auth,
  db,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  logOut,
} from "../firebase";
import { UserRole } from "../types";
import { Language } from "./i18n";

export const SYNTHETIC_AUTH_EMAIL_DOMAIN = "users.smartcost.app";

export interface CloudAuthUser {
  id: string;
  username: string;
  fullName: string;
  companyName: string;
  role: UserRole;
  email?: string;
  dbKey: string;
  createdAt?: string;
  authProvider: "firebase";
}

export interface CloudAuthResult {
  success: boolean;
  status: number;
  code?: string;
  error?: string;
  user?: CloudAuthUser;
  idToken?: string;
}

/**
 * Normalizes a human username into a deterministic, Firestore-doc-ID-safe
 * and RFC-5321-safe key (max 64 chars, matches ^[a-z0-9_-]+$).
 * Example: "Sabaidee Siah" -> "sabaidee_siah"
 */
export function normalizeUsernameKey(username: string): string {
  const collapsed = String(username || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/\./g, "_")
    .replace(/[^a-z0-9_-]/g, "")
    .replace(/_+/g, "_")
    .replace(/^[_-]+|[_-]+$/g, "");
  return collapsed.slice(0, 64);
}

/**
 * Maps a username deterministically to its internal Firebase Auth synthetic email.
 * Never exposed as a user's real contact email in UI or /users/{uid} docs.
 */
export function usernameToAuthEmail(username: string): string {
  const key = normalizeUsernameKey(username);
  if (!key) return "";
  return `${key}@${SYNTHETIC_AUTH_EMAIL_DOMAIN}`;
}

export function isSyntheticAuthEmail(email?: string | null): boolean {
  if (!email) return false;
  return String(email).trim().toLowerCase().endsWith(`@${SYNTHETIC_AUTH_EMAIL_DOMAIN}`);
}

/**
 * Resolves the Firebase Auth email identifier to try for manual login.
 * Prefers explicit email when provided; otherwise uses deterministic synthetic email from username.
 */
export function resolveFirebaseAuthEmail(params: { username?: string; email?: string }): string {
  const rawEmail = String(params.email || "").trim().toLowerCase();
  if (rawEmail && rawEmail.includes("@") && rawEmail.includes(".")) {
    return rawEmail;
  }
  const rawUser = String(params.username || "").trim();
  if (rawUser && rawUser.includes("@") && rawUser.includes(".")) {
    return rawUser.toLowerCase();
  }
  return usernameToAuthEmail(rawUser);
}

/**
 * Translates Firebase Auth & Firestore error codes into clear Bahasa Melayu / English messages.
 */
export function formatCloudAuthError(
  code: string,
  lang: Language = "ms",
  fallbackMessage?: string
): string {
  const c = String(code || "").toLowerCase();
  const isEn = lang === "en";

  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found")) {
    return isEn
      ? "Invalid username/email or password. Please verify your credentials."
      : "Nama pengguna/e-mel atau kata laluan tidak sah. Sila semak semula kredensial anda.";
  }
  if (c.includes("operation-not-allowed")) {
    return isEn
      ? "Username/password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → Email/Password)."
      : "Log masuk nama pengguna/kata laluan belum diaktifkan dalam Firebase Console (Authentication → Sign-in method → Email/Password).";
  }
  if (c.includes("email-already-in-use") || c.includes("email_exists")) {
    return isEn
      ? "This username or email is already registered in the Cloud database. Please sign in instead."
      : "Nama pengguna atau e-mel ini telah berdaftar dalam pangkalan data Cloud. Sila log masuk.";
  }
  if (c.includes("weak-password")) {
    return isEn
      ? "Password is too weak. Please use at least 10 characters."
      : "Kata laluan terlalu lemah. Sila gunakan sekurang-kurangnya 10 aksara.";
  }
  if (c.includes("invalid-email")) {
    return isEn
      ? "Invalid username or email format."
      : "Format nama pengguna atau e-mel tidak sah.";
  }
  if (c.includes("too-many-requests") || c.includes("too_many_attempts")) {
    return isEn
      ? "Too many attempts. Please wait a moment and try again."
      : "Terlalu banyak percubaan. Sila tunggu sebentar dan cuba lagi.";
  }
  if (c.includes("user-disabled")) {
    return isEn
      ? "This account has been disabled."
      : "Akaun ini telah dinyahaktifkan.";
  }
  if (
    c.includes("network-request-failed") ||
    c.includes("unavailable") ||
    c.includes("deadline-exceeded")
  ) {
    return isEn
      ? "Unable to reach the Cloud authentication server. Please check your internet connection and retry."
      : "Tidak dapat menghubungi pelayan pengesahan Cloud. Sila semak sambungan internet anda dan cuba semula.";
  }
  if (c.includes("permission-denied")) {
    return isEn
      ? "Access denied by Cloud security rules. Please contact the administrator."
      : "Akses ditolak oleh peraturan keselamatan Cloud. Sila hubungi pentadbir.";
  }
  if (fallbackMessage && fallbackMessage.trim()) {
    return fallbackMessage.trim();
  }
  return isEn
    ? "Cloud authentication failed. Please try again."
    : "Pengesahan Cloud gagal. Sila cuba semula.";
}

async function readOwnUserProfileStrict(uid: string): Promise<Record<string, any> | null> {
  const ref = doc(db, "users", uid);
  try {
    const serverSnap = await getDocFromServer(ref);
    if (serverSnap.exists()) return serverSnap.data();
    return null;
  } catch {
    try {
      const snap = await getDoc(ref);
      return snap.exists() ? snap.data() : null;
    } catch {
      return null;
    }
  }
}

/**
 * Signs in using Firebase Auth Email/Password (accepting username OR email) and fetches
 * the authoritative profile from Firestore `/users/{uid}`.
 * NEVER creates a duplicate empty company if a Cloud profile already exists.
 */
export async function signInCloudWithUsernameOrEmail(params: {
  username?: string;
  email?: string;
  password: string;
  requestedRole?: UserRole;
  lang?: Language;
}): Promise<CloudAuthResult> {
  const lang = params.lang || "ms";
  const authEmail = resolveFirebaseAuthEmail({
    username: params.username,
    email: params.email,
  });

  if (!authEmail) {
    return {
      success: false,
      status: 400,
      code: "MISSING_IDENTIFIER",
      error:
        lang === "en"
          ? "Please enter a valid username or email."
          : "Sila masukkan nama pengguna atau e-mel yang sah.",
    };
  }

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return {
      success: false,
      status: 503,
      code: "auth/network-request-failed",
      error: formatCloudAuthError("auth/network-request-failed", lang),
    };
  }

  try {
    const cred = await signInWithEmailAndPassword(auth, authEmail, params.password);
    const fbUser = cred.user;
    const idToken = await fbUser.getIdToken();

    // Always read authoritative Cloud profile from Firestore (prefer server)
    const cloudProfile = await readOwnUserProfileStrict(fbUser.uid);

    if (cloudProfile) {
      const profileRole = (cloudProfile.role || "staf") as UserRole;
      if (profileRole === "developer") {
        await logOut().catch(() => {});
        return {
          success: false,
          status: 403,
          code: "DEVELOPER_USE_ALT_D",
          error:
            lang === "en"
              ? "Developer accounts must sign in using the dedicated Developer portal (Alt+D)."
              : "Akaun Pembangun mesti log masuk melalui portal Pembangun khas (Alt+D).",
        };
      }
      if (
        params.requestedRole &&
        params.requestedRole !== "developer" &&
        profileRole !== params.requestedRole
      ) {
        // Allow admin/staff check cleanly without leaking other accounts
        const isAllowedRoleSwitch =
          (params.requestedRole === "admin" && profileRole === "admin") ||
          params.requestedRole === profileRole;
        if (!isAllowedRoleSwitch) {
          // Only warn strictly if an elevated role (admin) was requested for a non-admin account
          if (params.requestedRole === "admin" && profileRole !== "admin") {
            await logOut().catch(() => {});
            return {
              success: false,
              status: 403,
              code: "ROLE_MISMATCH",
              error:
                lang === "en"
                  ? `This account is registered under role '${profileRole}', not '${params.requestedRole}'.`
                  : `Akaun ini didaftarkan dengan peranan '${profileRole}', bukan '${params.requestedRole}'.`,
            };
          }
        }
      }

      const rawContactEmail =
        typeof cloudProfile.email === "string" && !isSyntheticAuthEmail(cloudProfile.email)
          ? cloudProfile.email
          : !isSyntheticAuthEmail(fbUser.email)
            ? fbUser.email || undefined
            : undefined;

      return {
        success: true,
        status: 200,
        idToken,
        user: {
          id: cloudProfile.id || fbUser.uid,
          username: String(cloudProfile.username || params.username || "user"),
          fullName: String(cloudProfile.fullName || fbUser.displayName || params.username || "User"),
          companyName: String(cloudProfile.companyName || "SCHOOL ENTERPRISE"),
          role: profileRole,
          email: rawContactEmail,
          dbKey: String(cloudProfile.dbKey || `pengekosan_userdb_${fbUser.uid}`),
          createdAt: typeof cloudProfile.createdAt === "string" ? cloudProfile.createdAt : undefined,
          authProvider: "firebase",
        },
      };
    }

    // Authenticated in Firebase Auth but /users/{uid} doc doesn't exist yet -> create lowest-privilege profile
    const fallbackUsername = (
      params.username ||
      (fbUser.email ? fbUser.email.split("@")[0] : "") ||
      "user"
    ).trim();
    const fallbackCompany = `${(fbUser.displayName || fallbackUsername).toUpperCase()} ENTERPRISE`;
    const dbKey = `pengekosan_userdb_${fbUser.uid}`;
    const contactEmail = !isSyntheticAuthEmail(fbUser.email) ? fbUser.email || "" : "";
    const createdAt = new Date().toISOString();

    const newProfilePayload = {
      id: fbUser.uid,
      username: fallbackUsername.slice(0, 64),
      fullName: (fbUser.displayName || fallbackUsername).slice(0, 100),
      email: contactEmail.slice(0, 128),
      role: "staf" as UserRole,
      companyName: fallbackCompany.slice(0, 128),
      dbKey,
      createdAt,
    };

    try {
      await setDoc(doc(db, "users", fbUser.uid), newProfilePayload, { merge: true });
    } catch (writeErr: any) {
      return {
        success: false,
        status: 403,
        code: String(writeErr?.code || "permission-denied"),
        error: formatCloudAuthError(String(writeErr?.code || "permission-denied"), lang),
      };
    }

    return {
      success: true,
      status: 200,
      idToken,
      user: {
        id: fbUser.uid,
        username: newProfilePayload.username,
        fullName: newProfilePayload.fullName,
        companyName: newProfilePayload.companyName,
        role: "staf",
        email: contactEmail || undefined,
        dbKey,
        createdAt,
        authProvider: "firebase",
      },
    };
  } catch (err: any) {
    const code = String(err?.code || err?.message || "auth/unknown");
    const status = code.includes("operation-not-allowed")
      ? 503
      : code.includes("too-many-requests")
        ? 429
        : code.includes("network-request-failed")
          ? 503
          : 401;
    return {
      success: false,
      status,
      code,
      error: formatCloudAuthError(code, lang),
    };
  }
}

/**
 * Registers a brand-new Cloud account via Firebase Auth Email/Password, then atomically
 * stores `/users/{uid}` (role 'staf' per firestore.rules) and `/usernames/{usernameKey}` lock doc.
 */
export async function registerCloudWithUsernameOrEmail(params: {
  username: string;
  fullName: string;
  companyName: string;
  email?: string;
  password: string;
  lang?: Language;
}): Promise<CloudAuthResult> {
  const lang = params.lang || "ms";
  const cleanUsername = String(params.username || "").trim().replace(/\s+/g, " ");
  const usernameKey = normalizeUsernameKey(cleanUsername);
  const authEmail = resolveFirebaseAuthEmail({
    username: cleanUsername,
    email: params.email,
  });
  const realEmail =
    params.email && params.email.includes("@") && !isSyntheticAuthEmail(params.email)
      ? params.email.trim().toLowerCase()
      : "";

  if (!usernameKey || !authEmail) {
    return {
      success: false,
      status: 400,
      code: "INVALID_USERNAME",
      error:
        lang === "en"
          ? "Username must contain letters or numbers."
          : "Nama pengguna mesti mengandungi huruf atau nombor.",
    };
  }

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return {
      success: false,
      status: 503,
      code: "auth/network-request-failed",
      error: formatCloudAuthError("auth/network-request-failed", lang),
    };
  }

  try {
    const cred = await createUserWithEmailAndPassword(auth, authEmail, params.password);
    const fbUser = cred.user;
    const idToken = await fbUser.getIdToken();
    const dbKey = `pengekosan_userdb_${fbUser.uid}`;
    const createdAt = new Date().toISOString();
    const cleanCompany = (params.companyName || `${params.fullName.toUpperCase()} ENTERPRISE`).trim().slice(0, 128);
    const cleanFullName = (params.fullName || cleanUsername).trim().slice(0, 100);

    const profileDoc = {
      id: fbUser.uid,
      username: cleanUsername.slice(0, 64),
      fullName: cleanFullName,
      email: realEmail.slice(0, 128),
      role: "staf" as UserRole,
      companyName: cleanCompany,
      dbKey,
      createdAt,
    };

    // Write /users/{uid} with one idempotent retry so transient network blips don't leave an orphan auth account
    let profileWritten = false;
    let lastProfileErr: any = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await setDoc(doc(db, "users", fbUser.uid), profileDoc, { merge: true });
        profileWritten = true;
        break;
      } catch (profileErr: any) {
        lastProfileErr = profileErr;
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 400));
        }
      }
    }
    if (!profileWritten) {
      const errCode = String(lastProfileErr?.code || "permission-denied");
      return {
        success: false,
        status: errCode.includes("permission-denied") ? 403 : 503,
        code: errCode,
        error:
          lang === "en"
            ? "Your login credentials were created, but saving your profile failed temporarily. Please sign in once with the same username & password to auto-complete your profile."
            : "Kredensial log masuk anda telah dicipta, tetapi simpanan profil gagal buat sementara waktu. Sila log masuk sekali dengan nama pengguna & kata laluan yang sama untuk melengkapkan profil secara automatik.",
      };
    }

    // Write username uniqueness lock document safely (rules allow get when resource == null)
    try {
      const lockRef = doc(db, "usernames", usernameKey);
      const lockSnap = await getDoc(lockRef).catch(() => null);
      if (!lockSnap || !lockSnap.exists()) {
        await setDoc(lockRef, {
          uid: fbUser.uid,
          dbKey,
          createdAt,
        });
      }
    } catch {
      // Non-blocking: Firebase Auth synthetic email already enforces atomic uniqueness
    }

    return {
      success: true,
      status: 201,
      idToken,
      user: {
        id: fbUser.uid,
        username: profileDoc.username,
        fullName: profileDoc.fullName,
        companyName: profileDoc.companyName,
        role: "staf",
        email: realEmail || undefined,
        dbKey,
        createdAt,
        authProvider: "firebase",
      },
    };
  } catch (err: any) {
    const code = String(err?.code || err?.message || "auth/unknown");
    const status = code.includes("email-already-in-use")
      ? 409
      : code.includes("operation-not-allowed")
        ? 503
        : code.includes("too-many-requests")
          ? 429
          : code.includes("network-request-failed")
            ? 503
            : 400;
    return {
      success: false,
      status,
      code,
      error: formatCloudAuthError(code, lang),
    };
  }
}
