/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { type User as FirebaseUser } from "firebase/auth";
import { RegisteredUser, UserRole } from "../types";
import { fetchUserProfileFromFirestore, syncUserProfileToFirestore } from "./firestoreSync";
import { Language } from "./i18n";
import { LoginUserPayload } from "../components/LoginScreen";

export interface GoogleAuthProcessingResult {
  status: "success" | "multiple_accounts";
  payload?: LoginUserPayload;
  accounts?: RegisteredUser[];
  updatedUsers: RegisteredUser[];
  isNewUser: boolean;
}

/**
 * Maps an authenticated Google Firebase User to their SINGLE authoritative Cloud profile.
 * ALWAYS checks Firestore `/users/{uid}` FIRST so signing in on a new device, Incognito window,
 * Cloudflare Worker, or Android APK reuses the exact same `dbKey` and company data instead of
 * creating a second empty company database.
 */
export async function processGoogleUserAuth(
  gUser: FirebaseUser,
  currentRegisteredUsers: RegisteredUser[],
  _lang: Language = "en"
): Promise<GoogleAuthProcessingResult> {
  const email = (gUser.email || "").trim().toLowerCase();
  const fullName = gUser.displayName?.trim() || email.split("@")[0] || "User";
  const uid = gUser.uid;

  // 1. Authoritative Cloud Profile Lookup (Single Source of Truth across all devices)
  const cloudProfile = await fetchUserProfileFromFirestore(uid);
  if (cloudProfile && (cloudProfile.dbKey || cloudProfile.companyName)) {
    const role: UserRole = (cloudProfile.role || "staf") as UserRole;
    const resolvedDbKey = String(cloudProfile.dbKey || `pengekosan_userdb_${uid}`);
    const resolvedUsername = String(
      cloudProfile.username || (email.split("@")[0] || "user").toLowerCase().replace(/[^a-z0-9_]/g, "")
    );
    const resolvedCompany = String(cloudProfile.companyName || `${fullName.toUpperCase()} ENTERPRISE`);
    const resolvedFullName = String(cloudProfile.fullName || fullName);
    const resolvedEmail = String(cloudProfile.email || email).trim().toLowerCase();

    const cloudUserEntry: RegisteredUser = {
      id: cloudProfile.id || uid,
      username: resolvedUsername,
      fullName: resolvedFullName,
      companyName: resolvedCompany,
      role,
      email: resolvedEmail,
      password: "[PROTECTED_BY_GOOGLE_AUTH]",
      registeredAt: cloudProfile.createdAt || new Date().toISOString(),
      dbKey: resolvedDbKey,
    };

    const updatedUsers = [
      ...currentRegisteredUsers.filter((u) => u.id !== cloudUserEntry.id && u.email?.toLowerCase() !== resolvedEmail),
      cloudUserEntry,
    ];
    try {
      localStorage.setItem("pengekosan_registered_users", JSON.stringify(updatedUsers));
    } catch {}

    return {
      status: "success",
      payload: {
        id: cloudUserEntry.id,
        username: cloudUserEntry.username,
        fullName: cloudUserEntry.fullName,
        companyName: cloudUserEntry.companyName,
        role: cloudUserEntry.role,
        email: cloudUserEntry.email,
        dbKey: cloudUserEntry.dbKey,
      },
      updatedUsers,
      isNewUser: false,
    };
  }

  // 2. Fallback check in localStorage ONLY when Cloud profile doc doesn't exist yet
  const existing = currentRegisteredUsers.filter(
    (u) => u.email && u.email.trim().toLowerCase() === email
  );

  if (existing.length === 1) {
    const acc = existing[0];
    const role: UserRole = acc.role || "staf";
    const resolvedDbKey = acc.dbKey || `pengekosan_userdb_${acc.id || uid}`;

    const payload: LoginUserPayload = {
      id: acc.id || uid,
      username: acc.username,
      fullName: acc.fullName,
      companyName: acc.companyName,
      role,
      email: acc.email,
      dbKey: resolvedDbKey,
    };

    // Persist existing local identity to Cloud without overwriting Cloud role/dbKey
    syncUserProfileToFirestore({ ...acc, id: uid, role, dbKey: resolvedDbKey }).catch(console.warn);

    return {
      status: "success",
      payload,
      updatedUsers: currentRegisteredUsers,
      isNewUser: false,
    };
  }

  if (existing.length > 1) {
    return {
      status: "multiple_accounts",
      accounts: existing,
      updatedUsers: currentRegisteredUsers,
      isNewUser: false,
    };
  }

  // 3. Truly first-time Google Sign-In: deterministic dbKey bound to UID so all devices agree
  const role: UserRole = "staf";
  const defaultCompanyName = `${fullName.toUpperCase()} ENTERPRISE`;
  const dbKey = `pengekosan_userdb_${uid}`;

  const baseUsername = (email.split("@")[0] || "user").toLowerCase().replace(/[^a-z0-9_]/g, "");
  let chosenUsername = baseUsername || "user";
  let counter = 1;
  while (currentRegisteredUsers.some((u) => u.username.toLowerCase() === chosenUsername)) {
    chosenUsername = `${baseUsername}${counter}`;
    counter++;
  }

  const newUser: RegisteredUser = {
    id: uid,
    username: chosenUsername,
    fullName,
    companyName: defaultCompanyName,
    role,
    email,
    password: "[PROTECTED_BY_GOOGLE_AUTH]",
    registeredAt: new Date().toISOString(),
    dbKey,
  };

  const updatedUsers = [...currentRegisteredUsers, newUser];
  try {
    localStorage.setItem("pengekosan_registered_users", JSON.stringify(updatedUsers));
  } catch (storageErr) {
    console.warn("[SmartCost Storage] Warning caching Google user profile:", storageErr);
  }

  // Wait for Cloud profile creation so immediate cross-device logins see the exact same dbKey
  await syncUserProfileToFirestore(newUser).catch(console.warn);

  return {
    status: "success",
    payload: {
      id: uid,
      username: newUser.username,
      fullName: newUser.fullName,
      companyName: defaultCompanyName,
      role,
      email,
      dbKey,
    },
    updatedUsers,
    isNewUser: true,
  };
}
