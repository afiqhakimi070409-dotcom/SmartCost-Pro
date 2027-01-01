/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { defaultTemplates, createEmptyBusinessDatabase, TemplatPerniagaan } from "./data/defaultTemplates";
import { createSabaideeMeeCelupDatabase, SABAIDEE_SEED_USER } from "./data/sabaideeSeed";
import { KonfigurasiSistem, BahanMentah, BuruhLangsung, OverheadBerubah, OverheadTetap, StoreComparisonConfig } from "./types";
import { kiraRingkasanKosStandard, kiraRingkasanKosSebenar } from "./utils/costCalculations";

import LoginScreen from "./components/LoginScreen";
import DashboardOverview from "./components/DashboardOverview";
import StandardSheet from "./components/StandardSheet";
import ActualSheet from "./components/ActualSheet";
import VarianceSheet from "./components/VarianceSheet";
import BepSheet from "./components/BepSheet";
import BepChart from "./components/BepChart";
import StatementSheet from "./components/StatementSheet";
import SettingsSheet, { SettingsSubpage } from "./components/SettingsSheet";
import MrCostSheet from "./components/MrCostSheet";
import ProcurementSheet from "./components/ProcurementSheet";
import DeveloperAuthModal from "./components/DeveloperAuthModal";
import { isDeveloperShortcutEvent } from "./utils/devShortcut";
import { validateAndReadJsonFile } from "./utils/fileUploadSecurity";
import CompanyDatabaseModal, { getCompanyDbKey } from "./components/CompanyDatabaseModal";
import {
  syncCompanyToFirestore,
  fetchCompanyFromFirestore,
  saveCompanyChangesToFirestore,
  subscribeCompanyFromFirestore,
  collectDeletedIds,
  applyTombstonesToCompanyDb,
  compareLocalAndCloudDb,
  getFlushableOfflineEntries,
  clearOfflineSyncQueueEntry,
  getCompanyRecordUpdatedAtMs,
  type LocalCloudComparison,
  type CloudSaveResult,
} from "./utils/firestoreSync";
import { testFirestoreConnection, auth, onAuthStateChanged, logOut } from "./firebase";
import { apiUrl, getFetchCredentialsMode } from "./utils/apiBase";

import { 
  LayoutDashboard, 
  Coins, 
  TrendingUp, 
  Flame, 
  Scale, 
  LineChart, 
  FileText, 
  Settings, 
  LogOut, 
  Menu, 
  X, 
  Soup, 
  Layers, 
  Plus, 
  Bot, 
  Database, 
  Download, 
  Upload, 
  ArrowRightLeft, 
  ShieldCheck,
  Terminal,
  Cpu,
  Sparkles,
  RotateCcw,
  AlertCircle,
  Sun,
  Moon,
  ChevronDown,
  Store,
  CheckCircle2,
  Loader2,
  Cloud,
  CloudOff,
  RefreshCw
} from "lucide-react";
import { 
  CompanyDatabaseFile, 
  UserRole, 
  ROLE_DEFINITIONS, 
  RoleDefinition, 
  getActiveRoleDefinitions,
  ThemeMode
} from "./types";
import AccessMatrixModal from "./components/AccessMatrixModal";
import { DEV_SANDBOX_DB_KEY } from "./components/CompanyDatabaseModal";
import {
  Language,
  getTranslation,
  getStoredLanguage,
  setStoredLanguage,
  applyLanguageToDOM,
  getLocalizedRoleDef,
  formatUnitLabel,
} from "./utils/i18n";
import { getStoredTheme, setStoredTheme, applyThemeToDOM } from "./utils/theme";
import {
  SkeletonLoader,
  ErrorStateCard,
  NoInternetBanner,
  SlowNetworkNotice,
  NoSearchResults,
  PermissionDenied,
  SessionExpiredModal,
  FormFieldValidation,
  SuccessBanner
} from "./components/UIStates";
import { useNetworkAndSession } from "./utils/useNetworkAndSession";
import {
  getAuthFetchHeaders,
  getSyncAuthFetchHeaders,
  saveServerSessionToken,
  clearServerSessionToken,
  getServerSessionToken,
} from "./utils/authSessionClient";

function toTitleCase(str: string): string {
  if (!str) return "";
  return str
    .toLowerCase()
    .split(" ")
    .map((word) => (word ? word.charAt(0).toUpperCase() + word.slice(1) : ""))
    .join(" ");
}

export default function App() {
  // Session persistence across page refreshes
  const [currentUser, setCurrentUser] = useState<{
    id?: string;
    username: string;
    fullName: string;
    companyName?: string;
    role?: UserRole;
    email?: string;
    dbKey?: string;
  } | null>(() => {
    try {
      const sess = localStorage.getItem("pengekosan_current_session");
      if (sess) {
        const parsed = JSON.parse(sess);
        return parsed.user || null;
      }
    } catch {}
    return null;
  });

  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => {
    try {
      const sess = localStorage.getItem("pengekosan_current_session");
      if (sess) {
        const parsed = JSON.parse(sess);
        return Boolean(parsed.user);
      }
    } catch {}
    return false;
  });

  const [userRole, setUserRole] = useState<UserRole>(() => {
    try {
      const sess = localStorage.getItem("pengekosan_current_session");
      if (sess) {
        const parsed = JSON.parse(sess);
        // Never trust client-stored "developer" role prior to server session verification
        if (parsed.role && parsed.role !== "developer") {
          return parsed.role;
        }
        return "staf";
      }
    } catch {}
    return "admin";
  });

  // Never trust localStorage for Developer privilege; must be verified by server /api/auth/session
  const [isDevSuperuser, setIsDevSuperuser] = useState<boolean>(false);
  const [devAuthModalOpen, setDevAuthModalOpen] = useState<boolean>(false);

  const [roleDefs, setRoleDefs] = useState<Record<UserRole, RoleDefinition>>(getActiveRoleDefinitions());
  const [accessMatrixModalOpen, setAccessMatrixModalOpen] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<string>("dashboard");
  const [settingsInitialSubpage, setSettingsInitialSubpage] = useState<SettingsSubpage | null>(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<{ message: string; type: "info" | "warning" | "error" | "success" } | null>(null);

  const [devEntryEnabled, setDevEntryEnabled] = useState<boolean>(true);
  const [sessionCheckDone, setSessionCheckDone] = useState<boolean>(false);
  const restrictedDbUrlAttemptRef = useRef<boolean>(false);
  const quickJsonImportInputRef = useRef<HTMLInputElement>(null);

  // Strip/ignore any direct URL or hash tampering attempting to force developer tab or database directory
  useEffect(() => {
    const inspectRestrictedUrl = () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const tabParam = (params.get("tab") || "").toLowerCase();
        const roleParam = (params.get("role") || "").toLowerCase();
        const modalParam = (params.get("modal") || params.get("view") || params.get("section") || params.get("open") || "").toLowerCase();
        const hashVal = (window.location.hash || "").toLowerCase();
        const dbDirectoryPattern = /(database|pangkalan[-_]?data|company[-_]?db|db[-_]?(list|dir|directory|modal)|senarai)/i;

        const targetsDbDir =
          dbDirectoryPattern.test(tabParam) ||
          dbDirectoryPattern.test(modalParam) ||
          dbDirectoryPattern.test(hashVal);
        const targetsDev =
          tabParam.includes("dev") ||
          roleParam.includes("dev") ||
          modalParam.includes("dev") ||
          hashVal.includes("dev");

        if (targetsDbDir || targetsDev) {
          if (targetsDbDir) {
            restrictedDbUrlAttemptRef.current = true;
            if (isLoggedIn && !isDevSuperuser) {
              setCompanyDbModalOpen(true);
            }
          }
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      } catch {}
    };

    inspectRestrictedUrl();
    window.addEventListener("hashchange", inspectRestrictedUrl);
    return () => window.removeEventListener("hashchange", inspectRestrictedUrl);
  }, [isLoggedIn, isDevSuperuser]);

  useEffect(() => {
    if (sessionCheckDone && isLoggedIn && !isDevSuperuser && restrictedDbUrlAttemptRef.current) {
      restrictedDbUrlAttemptRef.current = false;
      setCompanyDbModalOpen(true);
    }
  }, [sessionCheckDone, isLoggedIn, isDevSuperuser]);

  useEffect(() => {
    fetch(apiUrl("/api/config/features"), { credentials: getFetchCredentialsMode() })
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (cfg) {
          const enabled = typeof cfg.devEntryEnabled === "boolean"
            ? cfg.devEntryEnabled
            : (typeof cfg.devSandboxEnabled === "boolean" ? cfg.devSandboxEnabled : true);
          setDevEntryEnabled(enabled);
          if (!enabled) setDevAuthModalOpen(false);
        }
      })
      .catch(() => {});
  }, []);

  // Global Secret Developer Hotkey (ALT+D or configurable alternative)
  useEffect(() => {
    if (!devEntryEnabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isDeveloperShortcutEvent(e)) {
        e.preventDefault();
        e.stopPropagation();
        if (isDevSuperuser) {
          setUserRole("developer");
          setActiveTab("developer");
          setSettingsInitialSubpage("developer-console");
        } else {
          setDevAuthModalOpen(true);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isDevSuperuser, devEntryEnabled]);

  // Mobile Sidebar lifecycle: lock background scroll, handle Escape key, and auto-close on desktop resize
  useEffect(() => {
    if (!mobileSidebarOpen) return;

    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileSidebarOpen(false);
      }
    };

    const handleResize = () => {
      if (window.innerWidth >= 1024) {
        setMobileSidebarOpen(false);
      }
    };

    window.addEventListener("keydown", handleEscape);
    window.addEventListener("resize", handleResize);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.overscrollBehavior = prevOverscroll;
      window.removeEventListener("keydown", handleEscape);
      window.removeEventListener("resize", handleResize);
    };
  }, [mobileSidebarOpen]);

  const showToast = (message: string, type: "info" | "warning" | "error" | "success" = "warning") => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  // System language state (default: English, can switch to Bahasa Melayu)
  const [systemLang, setSystemLang] = useState<Language>(() => {
    return getStoredLanguage();
  });
  const t = getTranslation(systemLang);

  // Visual theme state: "light" (Bright Mode) or "dark" (Dark Mode)
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());

  useEffect(() => {
    applyThemeToDOM(theme);
  }, [theme]);

  useEffect(() => {
    applyLanguageToDOM(systemLang);
  }, [systemLang]);

  const handleToggleTheme = (newTheme?: ThemeMode) => {
    const nextTheme: ThemeMode = newTheme || (theme === "light" ? "dark" : "light");
    setTheme(nextTheme);
    setStoredTheme(nextTheme);
    const snap = latestStateRef.current;
    const updatedConfig = { ...snap.config, theme: nextTheme };
    setConfig(updatedConfig);
    syncActiveStateToTemplates(
      updatedConfig,
      snap.bahanMentah,
      snap.buruhLangsung,
      snap.overheadBerubah,
      snap.overheadTetap,
      snap.templates,
      snap.activeProductId
    );
  };

  const handleSetLanguage = (lang: Language) => {
    setSystemLang(lang);
    setStoredLanguage(lang);
    const snap = latestStateRef.current;
    const updatedConfig = { ...snap.config, language: lang };
    setConfig(updatedConfig);
    syncActiveStateToTemplates(
      updatedConfig,
      snap.bahanMentah,
      snap.buruhLangsung,
      snap.overheadBerubah,
      snap.overheadTetap,
      snap.templates,
      snap.activeProductId
    );
  };

  // Core App states
  const [config, setConfig] = useState<KonfigurasiSistem>(() => {
    const lang = getStoredLanguage();
    return {
      namaSyarikat: "SCHOOL ENTERPRISE",
      namaProduk: lang === "en" ? "Crispy Carbonara Rolls" : "Popia Cabonara Crispy",
      unitProduk: lang === "en" ? "rolls" : "batang",
      hargaJualanStandard: 4.00,
      hargaJualanSebenar: 4.00,
      sasaranKuantitiStandard: 1000,
      kuantitiSebenarDijual: 950,
      currency: "RM",
      usernameLogMasuk: "admin",
      kataLaluanLogMasuk: "",
      language: lang,
    };
  });
  const [brandLogoFailed, setBrandLogoFailed] = useState<boolean>(false);
  const brandLogoUrl = (config.generalSetup?.logoUrl || "").trim();
  const hasValidBrandLogo = Boolean(brandLogoUrl && !brandLogoFailed);

  useEffect(() => {
    setBrandLogoFailed(false);
  }, [brandLogoUrl]);

  const [bahanMentah, setBahanMentah] = useState<BahanMentah[]>([]);
  const [buruhLangsung, setBuruhLangsung] = useState<BuruhLangsung[]>([]);
  const [overheadBerubah, setOverheadBerubah] = useState<OverheadBerubah[]>([]);
  const [overheadTetap, setOverheadTetap] = useState<OverheadTetap[]>([]);

  // Products and Templates states
  const [activeProductId, setActiveProductId] = useState<string>("popia-cabonara");
  const [templates, setTemplates] = useState<TemplatPerniagaan[]>([]);

  // Synchronous mutable ref holding the latest committed workspace state to prevent stale-closure overwrites
  const latestStateRef = useRef<{
    config: KonfigurasiSistem;
    bahanMentah: BahanMentah[];
    buruhLangsung: BuruhLangsung[];
    overheadBerubah: OverheadBerubah[];
    overheadTetap: OverheadTetap[];
    templates: TemplatPerniagaan[];
    activeProductId: string;
  }>({
    config,
    bahanMentah,
    buruhLangsung,
    overheadBerubah,
    overheadTetap,
    templates,
    activeProductId,
  });
  latestStateRef.current = {
    config,
    bahanMentah,
    buruhLangsung,
    overheadBerubah,
    overheadTetap,
    templates,
    activeProductId,
  };

  const [autoSaveStatus, setAutoSaveStatus] = useState<
    "idle" | "loading_cloud" | "saving" | "saved" | "offline_pending" | "error"
  >("idle");
  const [cloudSyncError, setCloudSyncError] = useState<string>("");
  const [lastCloudSavedAt, setLastCloudSavedAt] = useState<string | null>(null);
  const [isInitialCloudLoading, setIsInitialCloudLoading] = useState<boolean>(false);
  const [migrationCandidate, setMigrationCandidate] = useState<{
    dbKey: string;
    localDb: Record<string, any>;
    comparison: LocalCloudComparison;
  } | null>(null);
  const [isMigratingToCloud, setIsMigratingToCloud] = useState<boolean>(false);
  const autoSaveSeqRef = useRef<number>(0);
  const autoSaveBadgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firestoreSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingFirestoreSyncRef = useRef<{ dbKey: string; payload: Record<string, any> } | null>(null);
  const lastFailedSaveRef = useRef<{ dbKey: string; payload: Record<string, any> } | null>(null);
  const companyUnsubRef = useRef<(() => void) | null>(null);
  const deletedIdsRef = useRef<Record<string, string>>({});
  const lastCommittedUpdatedMsRef = useRef<number>(0);
  const lastLocalEditMsRef = useRef<number>(0);
  const syncRevisionRef = useRef<number>(0);
  const lastCommittedDbRef = useRef<Record<string, any> | null>(null);
  const serverSnapshotConfirmedSeqRef = useRef<number>(0);
  const activeUidRef = useRef<string>("");
  activeUidRef.current = auth.currentUser?.uid || currentUser?.id || "";

  // Hook for Network Status (State 04: No internet, State 05: Slow network) and Session Inactivity Draft-Saving (State 08)
  const getCurrentSnapshot = () => ({
    config,
    bahanMentah,
    buruhLangsung,
    overheadBerubah,
    overheadTetap,
    activeProductId,
    currentUser,
    timestamp: new Date().toISOString()
  });

  const {
    isOffline,
    isSlowNetwork,
    networkProgress,
    slowOperationLabel,
    isSessionExpired,
    checkConnection,
    dismissSlowNetwork,
    handleRestoreSession
  } = useNetworkAndSession(isLoggedIn, getCurrentSnapshot);

  const [isProductSwitching, setIsProductSwitching] = useState<boolean>(false);
  const [successBanner, setSuccessBanner] = useState<{ title: string; message: string; nextActionLabel?: string; onNextAction?: () => void } | null>(null);

  // Sync to localStorage or load from it if exists to support persistency
  useEffect(() => {
    testFirestoreConnection().catch(console.error);
    const unsubscribeAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        let skipFirebaseOverride = Boolean(getServerSessionToken());
        if (!skipFirebaseOverride) {
          try {
            const rawSess = localStorage.getItem("pengekosan_current_session");
            if (rawSess) {
              const parsedSess = JSON.parse(rawSess);
              if (
                parsedSess?.isDev ||
                parsedSess?.role === "developer" ||
                parsedSess?.user?.authProvider === "manual"
              ) {
                skipFirebaseOverride = true;
              }
            }
          } catch {}
        }
        if (skipFirebaseOverride) return;

        try {
          const idToken = await fbUser.getIdToken();
          const currentDb = localStorage.getItem("pengekosan_active_db_key") || activeLoadedDbKey;
          const fbResp = await fetch(apiUrl("/api/auth/session-firebase"), {
            method: "POST",
            credentials: getFetchCredentialsMode(),
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              dbKey: currentDb,
              companyName: config.namaSyarikat,
            }),
          });
          if (fbResp.ok) {
            const fbData = await fbResp.json().catch(() => ({}));
            saveServerSessionToken(fbData.sessionToken, fbData.csrfToken);
          }
        } catch {}
      }
    });

    // Verify restored session & authoritative server role (enforces 30-min idle timeout & restores Alt+D/manual cookie sessions)
    (async () => {
      try {
        if (typeof auth.authStateReady === "function") {
          await auth.authStateReady();
        }
        const headers = await getAuthFetchHeaders();
        const probe = await fetch(apiUrl("/api/auth/session"), {
          credentials: getFetchCredentialsMode(),
          headers,
          cache: "no-store",
        });
        if (probe.status === 401 || probe.status === 403) {
          try {
            localStorage.removeItem("pengekosan_current_session");
          } catch {}
          clearServerSessionToken();
          setIsLoggedIn(false);
          setCurrentUser(null);
          setIsDevSuperuser(false);
          return;
        }
        if (probe.ok) {
          const sessData = await probe.json().catch(() => null);
          if (sessData?.authenticated && sessData?.user && sessData?.role) {
            const serverIsDev = sessData.role === "developer" && Boolean(sessData.isVerifiedDeveloper);
            const verifiedRole: UserRole = serverIsDev
              ? "developer"
              : (sessData.role === "developer" ? "staf" : sessData.role);
            saveServerSessionToken(sessData.sessionToken, sessData.csrfToken);
            setCurrentUser(sessData.user);
            setIsLoggedIn(true);
            setIsDevSuperuser(serverIsDev);
            setUserRole(verifiedRole);
            try {
              localStorage.setItem(
                "pengekosan_current_session",
                JSON.stringify({
                  user: sessData.user,
                  role: verifiedRole,
                  isDev: serverIsDev,
                })
              );
            } catch {}
            if (!serverIsDev && activeTab === "developer") {
              setActiveTab("dashboard");
            }
            const targetKey = sessData.activeDbKey || sessData.user.dbKey;
            if (sessData.user.username) {
              setConfig((prev) => ({
                ...prev,
                usernameLogMasuk: sessData.user.username,
              }));
            }
            if (targetKey) {
              const targetComp =
                targetKey === DEV_SANDBOX_DB_KEY
                  ? "KOTAK PASIR PEMBANGUN"
                  : (sessData.user.companyName || config.namaSyarikat);
              loadCompanyDatabase(
                targetComp,
                sessData.user.username,
                sessData.user.id,
                targetKey,
                serverIsDev
              );
            }
          }
        }
      } catch {} finally {
        setSessionCheckDone(true);
      }
    })();

    return () => {
      unsubscribeAuth();
    };
  }, []);

  useEffect(() => {
    // If an active authenticated session exists, restore their isolated company database directly without overwriting flat cache with defaultTemplates
    if (currentUser) {
      loadCompanyDatabase(
        currentUser.companyName || config.namaSyarikat,
        currentUser.username,
        currentUser.id,
        currentUser.dbKey,
        Boolean(isDevSuperuser || userRole === "developer")
      );
      return;
    }

    const savedTemplates = localStorage.getItem("pengekosan_templates");
    let loadedTemplates = defaultTemplates;
    if (savedTemplates) {
      try {
        const parsed = JSON.parse(savedTemplates);
        if (Array.isArray(parsed) && parsed.length > 0) {
          loadedTemplates = parsed;
        }
      } catch (e) {
        loadedTemplates = defaultTemplates;
      }
    }

    const currentLang = getStoredLanguage();
    // Preserve saved company name and localize defaults safely
    const migratedTemplates = loadedTemplates.map(tpl => {
      const isPopia = tpl.id === "popia-cabonara" || (tpl.namaProduk || "").toLowerCase().includes("popia") || (tpl.namaProduk || "").toLowerCase().includes("rolls");
      const companyName = tpl.namaSyarikat || tpl.namaPerniagaan || "SCHOOL ENTERPRISE";
      const unit = isPopia
        ? (currentLang === "en" ? "rolls" : "batang")
        : formatUnitLabel(tpl.konfigurasi?.unitProduk, currentLang);
      const prodName = currentLang === "en" && (tpl.namaProduk === "Popia Cabonara Crispy" || tpl.namaProduk === "Popia Carbonara Crispy")
        ? "Crispy Carbonara Rolls"
        : tpl.namaProduk;
      const currency = (!tpl.konfigurasi?.currency || tpl.konfigurasi.currency === "$") ? "RM" : tpl.konfigurasi.currency;

      return {
        ...tpl,
        namaProduk: prodName,
        namaSyarikat: companyName,
        namaPerniagaan: companyName,
        konfigurasi: {
          ...tpl.konfigurasi,
          namaProduk: prodName,
          namaSyarikat: companyName,
          unitProduk: unit,
          currency: currency
        }
      };
    });

    setTemplates(migratedTemplates);
    try {
      localStorage.setItem("pengekosan_templates", JSON.stringify(migratedTemplates));
    } catch {}

    const savedActiveId = localStorage.getItem("pengekosan_active_product_id") || "popia-cabonara";
    setActiveProductId(savedActiveId);

    {
      const activeTpl = migratedTemplates.find(t => t.id === savedActiveId) || migratedTemplates[0];
      if (activeTpl) {
        const savedConfig = localStorage.getItem("pengekosan_config");
        const savedBahan = localStorage.getItem("pengekosan_bahan");
        const savedBuruh = localStorage.getItem("pengekosan_buruh");
        const savedOHB = localStorage.getItem("pengekosan_ohb");
        const savedOHT = localStorage.getItem("pengekosan_oht");

        let finalConfig: KonfigurasiSistem = activeTpl.konfigurasi;
        if (savedConfig) {
          try {
            finalConfig = JSON.parse(savedConfig);
          } catch {}
        }

        const initialLang = finalConfig.language || getStoredLanguage();
        const isPopiaActive = activeTpl.id === "popia-cabonara" || (activeTpl.namaProduk || "").toLowerCase().includes("popia") || (activeTpl.namaProduk || "").toLowerCase().includes("rolls");
        finalConfig = {
          ...finalConfig,
          namaSyarikat: finalConfig.namaSyarikat || "SCHOOL ENTERPRISE",
          namaProduk: initialLang === "en" && isPopiaActive ? "Crispy Carbonara Rolls" : (finalConfig.namaProduk || activeTpl.namaProduk),
          unitProduk: isPopiaActive
            ? (initialLang === "en" ? "rolls" : "batang")
            : formatUnitLabel(finalConfig.unitProduk, initialLang),
          language: initialLang,
          currency: (!finalConfig.currency || finalConfig.currency === "$") ? "RM" : finalConfig.currency,
        };

        if (isPopiaActive && (finalConfig.hargaJualanStandard < 2.64 || finalConfig.hargaJualanStandard === 2.50 || finalConfig.hargaJualanStandard === 4.00)) {
          finalConfig.hargaJualanStandard = 4.49;
          finalConfig.hargaJualanSebenar = 4.49;
        }

        setConfig(finalConfig);
        setSystemLang(initialLang);

        let loadedBahan = activeTpl.bahanMentah;
        let loadedBuruh = activeTpl.buruhLangsung;
        let loadedOHB = activeTpl.overheadBerubah;
        let loadedOHT = activeTpl.overheadTetap;

        if (savedBahan) {
          try { loadedBahan = JSON.parse(savedBahan); } catch {}
        }
        if (savedBuruh) {
          try { loadedBuruh = JSON.parse(savedBuruh); } catch {}
        }
        if (savedOHB) {
          try { loadedOHB = JSON.parse(savedOHB); } catch {}
        }
        if (savedOHT) {
          try { loadedOHT = JSON.parse(savedOHT); } catch {}
        }

        if (initialLang === "en" && isPopiaActive) {
          const hasMalayBahan = loadedBahan.some((b: any) => b.nama && (b.nama.includes("Kulit") || b.nama.includes("Sos Carbonara") || b.nama.includes("Daging")));
          setBahanMentah(hasMalayBahan ? activeTpl.bahanMentah : loadedBahan);
          const hasMalayBuruh = loadedBuruh.some((b: any) => b.nama && (b.nama.includes("Pembuat") || b.nama.includes("Penggoreng")));
          setBuruhLangsung(hasMalayBuruh ? activeTpl.buruhLangsung : loadedBuruh);
          const hasMalayOHB = loadedOHB.some((b: any) => b.nama && (b.nama.includes("Gas Memasak") || b.nama.includes("Kotak Pembungkusan")));
          setOverheadBerubah(hasMalayOHB ? activeTpl.overheadBerubah : loadedOHB);
          const hasMalayOHT = loadedOHT.some((b: any) => b.nama && (b.nama.includes("Sewa Tapak") || b.nama.includes("Bil Elektrik")));
          setOverheadTetap(hasMalayOHT ? activeTpl.overheadTetap : loadedOHT);
        } else {
          setBahanMentah(loadedBahan);
          setBuruhLangsung(loadedBuruh);
          setOverheadBerubah(loadedOHB);
          setOverheadTetap(loadedOHT);
        }
      }
    }
  }, []);

  const [companyDbModalOpen, setCompanyDbModalOpen] = useState<boolean>(false);
  const [activeLoadedDbKey, setActiveLoadedDbKey] = useState<string>(() => {
    return localStorage.getItem("pengekosan_active_db_key") || getCompanyDbKey("SCHOOL ENTERPRISE");
  });
  const activeDbKeyRef = useRef<string>(activeLoadedDbKey);
  const dbSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingServerSyncRef = useRef<{ dbKey: string; payload: Record<string, any> } | null>(null);
  const dbLoadSeqRef = useRef<number>(0);
  const [isDevInspectingOtherDb, setIsDevInspectingOtherDb] = useState<boolean>(false);
  const [inspectedDbName, setInspectedDbName] = useState<string>("");

  // Helper to discover all registered or local company/user databases (Strictly Developer only)
  const getAllStoredDatabases = () => {
    if (!isDevSuperuser && userRole !== "developer") return [];
    const list: { name: string; key: string }[] = [];
    const seen = new Set<string>();

    // Developer Sandbox is always available at top
    list.push({
      name: systemLang === "en" ? "DEVELOPER SANDBOX (Independent & Isolated)" : "KOTAK PASIR PEMBANGUN (Bebas & Terasing)",
      key: DEV_SANDBOX_DB_KEY,
    });
    seen.add(DEV_SANDBOX_DB_KEY);

    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (
          key &&
          !key.endsWith("_templates") &&
          (key.startsWith("pengekosan_company_db_") || key.startsWith("pengekosan_userdb_"))
        ) {
          if (seen.has(key)) continue;
          seen.add(key);
          const raw = localStorage.getItem(key);
          if (raw) {
            try {
              const parsed = JSON.parse(raw);
              const isUserDb = key.startsWith("pengekosan_userdb_");
              const fallbackName = isUserDb 
                ? (systemLang === "en" ? `User (${key.replace("pengekosan_userdb_", "")})` : `Pengguna (${key.replace("pengekosan_userdb_", "")})`) 
                : key.replace("pengekosan_company_db_", "").toUpperCase();
              list.push({
                name: parsed.config?.namaSyarikat || parsed.companyName || fallbackName,
                key,
              });
            } catch {
              list.push({ name: key, key });
            }
          }
        }
      }
    } catch {}

    return list;
  };

  const pushCompanyDbToServer = async (dbKey: string, compDbPayload: Record<string, any>, keepalive = false): Promise<boolean> => {
    if (!dbKey || dbKey === DEV_SANDBOX_DB_KEY) return true;
    pendingServerSyncRef.current = null;
    try {
      const syncHeaders = getSyncAuthFetchHeaders({ "Content-Type": "application/json" });
      const headers =
        keepalive && (syncHeaders["Authorization"] || syncHeaders["X-SmartCost-Session"])
          ? syncHeaders
          : await getAuthFetchHeaders({ "Content-Type": "application/json" });
      if (!headers["Authorization"] && !headers["X-SmartCost-Session"]) return false;
      if (!keepalive && auth.currentUser) {
        try {
          const fbIdToken = await auth.currentUser.getIdToken();
          if (fbIdToken) {
            headers["X-Firebase-Id-Token"] = fbIdToken;
          }
        } catch {}
      }
      const safePayload: Record<string, any> = {
        ...compDbPayload,
        config: {
          ...(compDbPayload.config || {}),
          kataLaluanLogMasuk: "",
        },
        templates: Array.isArray(compDbPayload.templates)
          ? compDbPayload.templates.map((tpl: any) => ({
              ...tpl,
              konfigurasi: tpl?.konfigurasi
                ? { ...tpl.konfigurasi, kataLaluanLogMasuk: "" }
                : tpl?.konfigurasi,
            }))
          : [],
      };
      delete safePayload.isFallbackSeed;
      const res = await fetch(apiUrl("/api/databases/data"), {
        method: "PUT",
        credentials: getFetchCredentialsMode(),
        headers,
        body: JSON.stringify({ databaseId: dbKey, data: safePayload }),
        keepalive,
      });
      if (!res.ok) return false;
      const resJson = await res.json().catch(() => null);
      if (resJson && resJson.persisted === false) return false;
      return true;
    } catch (err) {
      console.warn("[SmartCost DB] Server sync warning:", err);
      return false;
    }
  };

  const saveCompanyPayloadWithFallback = async (
    dbKey: string,
    payload: Record<string, any>,
    options?: { keepalive?: boolean; updatedBy?: string }
  ): Promise<CloudSaveResult> => {
    if (!dbKey || dbKey === DEV_SANDBOX_DB_KEY) {
      return { ok: true, status: "saved", savedAt: new Date().toISOString() };
    }
    const clientUpdatedAt =
      typeof payload.clientUpdatedAt === "string" && payload.clientUpdatedAt
        ? payload.clientUpdatedAt
        : new Date().toISOString();
    const updatedBy = options?.updatedBy || currentUser?.username || auth.currentUser?.uid || "user";
    const mergedPayload = {
      ...payload,
      dbKey,
      clientUpdatedAt,
      updatedBy,
      syncRevision: syncRevisionRef.current,
      ...(Object.keys(deletedIdsRef.current).length > 0 ? { deletedIds: deletedIdsRef.current } : {}),
    };

    // Single primary write path:
    // - If authenticated in Firebase JS SDK, write directly to Firestore (serverTimestamp + real-time propagation)
    // - Fall back to Worker/Express PUT only when no Firebase JS SDK user or non-offline error
    if (auth.currentUser && !options?.keepalive) {
      const fsRes = await saveCompanyChangesToFirestore(dbKey, mergedPayload, {
        explicitDbKey: dbKey,
        updatedBy,
        clientUpdatedAt,
        deletedIds: deletedIdsRef.current,
        syncRevision: syncRevisionRef.current,
      });
      if (fsRes.ok || fsRes.status === "offline_pending") {
        if (fsRes.ok) {
          lastCommittedUpdatedMsRef.current = Math.max(
            lastCommittedUpdatedMsRef.current,
            Date.parse(clientUpdatedAt) || Date.now()
          );
          lastFailedSaveRef.current = null;
        }
        return fsRes;
      }
      // Safe fallback to Express/Worker PUT only if Firestore SDK failed unexpectedly
      const serverOk = await pushCompanyDbToServer(dbKey, mergedPayload, false).catch(() => false);
      if (serverOk) {
        clearOfflineSyncQueueEntry(dbKey, auth.currentUser?.uid || currentUser?.id);
        lastFailedSaveRef.current = null;
        return { ok: true, status: "saved", savedAt: clientUpdatedAt };
      }
      lastFailedSaveRef.current = { dbKey, payload: mergedPayload };
      return fsRes;
    }

    const serverOk = await pushCompanyDbToServer(dbKey, mergedPayload, Boolean(options?.keepalive)).catch(
      () => false
    );
    if (serverOk) {
      clearOfflineSyncQueueEntry(dbKey, auth.currentUser?.uid || currentUser?.id);
      lastFailedSaveRef.current = null;
      return { ok: true, status: "saved", savedAt: clientUpdatedAt };
    }
    if (auth.currentUser) {
      const fsRes = await saveCompanyChangesToFirestore(dbKey, mergedPayload, {
        explicitDbKey: dbKey,
        updatedBy,
        clientUpdatedAt,
        deletedIds: deletedIdsRef.current,
        syncRevision: syncRevisionRef.current,
      });
      if (!fsRes.ok && fsRes.status === "error") {
        lastFailedSaveRef.current = { dbKey, payload: mergedPayload };
      } else if (fsRes.ok) {
        lastFailedSaveRef.current = null;
      }
      return fsRes;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return {
        ok: false,
        status: "offline_pending",
        code: "OFFLINE",
        error: "Tiada sambungan internet. Perubahan disimpan sementara.",
        hasPendingWrites: true,
      };
    }
    lastFailedSaveRef.current = { dbKey, payload: mergedPayload };
    return {
      ok: false,
      status: "error",
      code: "SAVE_FAILED",
      error: "Gagal menyimpan data ke Cloud. Sila cuba semula.",
    };
  };

  const applyCloudSaveOutcome = (saveSeq: number, result: CloudSaveResult) => {
    if (autoSaveSeqRef.current !== saveSeq) return;
    if (autoSaveBadgeTimerRef.current) {
      clearTimeout(autoSaveBadgeTimerRef.current);
      autoSaveBadgeTimerRef.current = null;
    }
    if (result.ok) {
      setCloudSyncError("");
      setLastCloudSavedAt(result.savedAt || new Date().toISOString());
      setAutoSaveStatus("saved");
      autoSaveBadgeTimerRef.current = setTimeout(() => {
        if (autoSaveSeqRef.current === saveSeq) {
          setAutoSaveStatus("idle");
        }
      }, 4000);
    } else if (result.status === "offline_pending") {
      setCloudSyncError(result.error || "");
      setAutoSaveStatus("offline_pending");
    } else {
      setCloudSyncError(result.error || "Gagal menyimpan ke Cloud.");
      setAutoSaveStatus("error");
    }
  };

  const handleRetryCloudSave = async () => {
    const failed = lastFailedSaveRef.current || pendingServerSyncRef.current || pendingFirestoreSyncRef.current;
    if (!failed) return;
    const saveSeq = ++autoSaveSeqRef.current;
    setAutoSaveStatus("saving");
    setCloudSyncError("");
    const res = await saveCompanyPayloadWithFallback(failed.dbKey, failed.payload);
    applyCloudSaveOutcome(saveSeq, res);
  };

  const flushPendingSyncNow = (keepalive = false) => {
    if (pendingServerSyncRef.current) {
      const { dbKey, payload } = pendingServerSyncRef.current;
      pendingServerSyncRef.current = null;
      if (dbSyncTimerRef.current) {
        clearTimeout(dbSyncTimerRef.current);
        dbSyncTimerRef.current = null;
      }
      const seq = autoSaveSeqRef.current;
      saveCompanyPayloadWithFallback(dbKey, payload, { keepalive })
        .then((res) => applyCloudSaveOutcome(seq, res))
        .catch(() => {});
    } else if (pendingFirestoreSyncRef.current) {
      const { dbKey, payload } = pendingFirestoreSyncRef.current;
      pendingFirestoreSyncRef.current = null;
      if (firestoreSyncTimerRef.current) {
        clearTimeout(firestoreSyncTimerRef.current);
        firestoreSyncTimerRef.current = null;
      }
      const seq = autoSaveSeqRef.current;
      saveCompanyPayloadWithFallback(dbKey, payload, { keepalive })
        .then((res) => applyCloudSaveOutcome(seq, res))
        .catch(() => {});
    }
  };

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushPendingSyncNow(true);
      }
    };
    const handlePageHide = () => flushPendingSyncNow(true);
    const handleInputBlur = (ev: FocusEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      const tag = target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        if (pendingServerSyncRef.current || pendingFirestoreSyncRef.current) {
          flushPendingSyncNow(false);
        }
      }
    };
    const handleOnlineFlush = async () => {
      // Strictly replay ONLY offline-queued entries matching BOTH active uid AND active company/dbKey
      const activeUid = auth.currentUser?.uid || activeUidRef.current;
      const activeDbKey = activeDbKeyRef.current;
      if (!activeUid || !activeDbKey || activeDbKey === DEV_SANDBOX_DB_KEY) return;
      const entries = getFlushableOfflineEntries(activeUid, activeDbKey);
      for (const entry of entries) {
        const seq = ++autoSaveSeqRef.current;
        setAutoSaveStatus("saving");
        const res = await saveCompanyPayloadWithFallback(entry.dbKey, entry.payload, {
          updatedBy: entry.updatedBy,
        });
        applyCloudSaveOutcome(seq, res);
      }
    };
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("beforeunload", handlePageHide);
    window.addEventListener("online", handleOnlineFlush);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    document.addEventListener("blur", handleInputBlur, true);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handlePageHide);
      window.removeEventListener("online", handleOnlineFlush);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      document.removeEventListener("blur", handleInputBlur, true);
      if (companyUnsubRef.current) {
        companyUnsubRef.current();
        companyUnsubRef.current = null;
      }
      if (autoSaveBadgeTimerRef.current) clearTimeout(autoSaveBadgeTimerRef.current);
      if (dbSyncTimerRef.current) clearTimeout(dbSyncTimerRef.current);
      if (firestoreSyncTimerRef.current) clearTimeout(firestoreSyncTimerRef.current);
    };
  }, []);

  const normalizeAndApplyCompanyDb = (
    rawDb: {
      version?: string;
      companyName?: string;
      updatedAt?: string;
      templates: TemplatPerniagaan[];
      activeProductId: string;
      config: KonfigurasiSistem;
      bahanMentah: BahanMentah[];
      buruhLangsung: BuruhLangsung[];
      overheadBerubah: OverheadBerubah[];
      overheadTetap: OverheadTetap[];
      isDevSandbox?: boolean;
      isFallbackSeed?: boolean;
    },
    targetDbKey: string,
    resolvedAuthUsername: string,
    persistLocalCache: boolean
  ) => {
    const compDb = { ...rawDb };
    if (persistLocalCache) {
      delete compDb.isFallbackSeed;
    }

    const templateList = Array.isArray(compDb.templates) ? compDb.templates : [];
    const activeTplId =
      compDb.activeProductId && templateList.some((tpl) => tpl.id === compDb.activeProductId)
        ? compDb.activeProductId
        : templateList[0]?.id || compDb.activeProductId || "product-1";
    const matchedActiveTpl = templateList.find((tpl) => tpl.id === activeTplId) || templateList[0];

    const resolvedConfigBase: KonfigurasiSistem = {
      ...(matchedActiveTpl?.konfigurasi || config),
      ...(compDb.config || {}),
    };
    if (!resolvedConfigBase.currency || resolvedConfigBase.currency === "$") {
      resolvedConfigBase.currency = "RM";
    }
    compDb.config = {
      ...resolvedConfigBase,
      ...(resolvedAuthUsername ? { usernameLogMasuk: resolvedAuthUsername } : {}),
      kataLaluanLogMasuk: "",
    };

    const resolvedBahan = Array.isArray(compDb.bahanMentah)
      ? compDb.bahanMentah
      : Array.isArray(matchedActiveTpl?.bahanMentah)
        ? matchedActiveTpl.bahanMentah
        : [];
    const resolvedBuruh = Array.isArray(compDb.buruhLangsung)
      ? compDb.buruhLangsung
      : Array.isArray(matchedActiveTpl?.buruhLangsung)
        ? matchedActiveTpl.buruhLangsung
        : [];
    const resolvedOHB = Array.isArray(compDb.overheadBerubah)
      ? compDb.overheadBerubah
      : Array.isArray(matchedActiveTpl?.overheadBerubah)
        ? matchedActiveTpl.overheadBerubah
        : [];
    const resolvedOHT = Array.isArray(compDb.overheadTetap)
      ? compDb.overheadTetap
      : Array.isArray(matchedActiveTpl?.overheadTetap)
        ? matchedActiveTpl.overheadTetap
        : [];

    compDb.activeProductId = activeTplId;
    compDb.bahanMentah = resolvedBahan;
    compDb.buruhLangsung = resolvedBuruh;
    compDb.overheadBerubah = resolvedOHB;
    compDb.overheadTetap = resolvedOHT;

    compDb.templates = templateList.map((tpl) => {
      const baseKonfig = {
        ...tpl.konfigurasi,
        currency: !tpl.konfigurasi?.currency || tpl.konfigurasi.currency === "$" ? "RM" : tpl.konfigurasi.currency,
        ...(resolvedAuthUsername ? { usernameLogMasuk: resolvedAuthUsername } : {}),
        kataLaluanLogMasuk: "",
      };
      if (tpl.id === activeTplId) {
        return {
          ...tpl,
          konfigurasi: {
            ...baseKonfig,
            ...compDb.config,
          },
          bahanMentah: resolvedBahan,
          buruhLangsung: resolvedBuruh,
          overheadBerubah: resolvedOHB,
          overheadTetap: resolvedOHT,
        };
      }
      return {
        ...tpl,
        konfigurasi: baseKonfig,
      };
    });

    latestStateRef.current = {
      config: compDb.config,
      bahanMentah: resolvedBahan,
      buruhLangsung: resolvedBuruh,
      overheadBerubah: resolvedOHB,
      overheadTetap: resolvedOHT,
      templates: compDb.templates,
      activeProductId: compDb.activeProductId,
    };

    setTemplates(compDb.templates);
    setActiveProductId(compDb.activeProductId);
    setConfig(compDb.config);
    setBahanMentah(resolvedBahan);
    setBuruhLangsung(resolvedBuruh);
    setOverheadBerubah(resolvedOHB);
    setOverheadTetap(resolvedOHT);

    const rawTombstoned = applyTombstonesToCompanyDb(compDb as any);
    if (rawTombstoned.deletedIds && typeof rawTombstoned.deletedIds === "object") {
      deletedIdsRef.current = { ...deletedIdsRef.current, ...rawTombstoned.deletedIds };
    }
    const incomingUpdatedMs = getCompanyRecordUpdatedAtMs(rawTombstoned);
    if (incomingUpdatedMs > lastCommittedUpdatedMsRef.current) {
      lastCommittedUpdatedMsRef.current = incomingUpdatedMs;
    }
    if (typeof rawTombstoned.syncRevision === "number" && rawTombstoned.syncRevision > syncRevisionRef.current) {
      syncRevisionRef.current = rawTombstoned.syncRevision;
    }

    lastCommittedDbRef.current = {
      ...compDb,
      activeProductId: compDb.activeProductId,
      config: compDb.config,
      templates: compDb.templates,
      bahanMentah: resolvedBahan,
      buruhLangsung: resolvedBuruh,
      overheadBerubah: resolvedOHB,
      overheadTetap: resolvedOHT,
      deletedIds: deletedIdsRef.current,
    };

    try {
      if (persistLocalCache) {
        localStorage.setItem(targetDbKey, JSON.stringify(lastCommittedDbRef.current));
      }
      localStorage.setItem("pengekosan_templates", JSON.stringify(compDb.templates));
      localStorage.setItem("pengekosan_active_product_id", compDb.activeProductId);
      localStorage.setItem("pengekosan_config", JSON.stringify(compDb.config));
      localStorage.setItem("pengekosan_bahan", JSON.stringify(resolvedBahan));
      localStorage.setItem("pengekosan_buruh", JSON.stringify(resolvedBuruh));
      localStorage.setItem("pengekosan_ohb", JSON.stringify(resolvedOHB));
      localStorage.setItem("pengekosan_oht", JSON.stringify(resolvedOHT));
    } catch (e) {
      console.warn("[SmartCost DB] Storage write warning:", e);
    }
    return lastCommittedDbRef.current;
  };

  // Load specific company database (fully isolated per user/account, synced with server across devices)
  const loadCompanyDatabase = (
    companyNameInput: string,
    usernameInput?: string,
    userIdInput?: string,
    userDbKeyInput?: string,
    forceIsDev?: boolean
  ) => {
    const loadSeq = ++dbLoadSeqRef.current;
    const isDev = Boolean(forceIsDev) || userRole === "developer" || isDevSuperuser;
    const companyName = companyNameInput || config.namaSyarikat || "SCHOOL ENTERPRISE";
    const userKey = usernameInput || currentUser?.username || "admin";
    const userId = userIdInput || currentUser?.id;
    const isDefaultAdminDemo =
      !isDev &&
      userKey === "admin" &&
      (companyName === "SCHOOL ENTERPRISE" || !companyName) &&
      (!userId || userId === "admin-default");
    const isSabaideeSeedUser =
      !isDev &&
      (userId === SABAIDEE_SEED_USER.id ||
        userKey.trim().replace(/\s+/g, " ").toLowerCase() === "sabaidee siah");

    // Determine the isolated database key
    let targetDbKey: string;
    if (isDev) {
      if (userDbKeyInput && userDbKeyInput !== DEV_SANDBOX_DB_KEY) {
        targetDbKey = userDbKeyInput;
        setIsDevInspectingOtherDb(true);
        setInspectedDbName(companyName);
      } else if (companyNameInput && companyNameInput !== "KOTAK PASIR PEMBANGUN" && companyNameInput !== "SANDBOX PEMBANGUN" && companyNameInput !== "DEVELOPER SANDBOX" && !userDbKeyInput) {
        targetDbKey = getCompanyDbKey(companyNameInput);
        setIsDevInspectingOtherDb(true);
        setInspectedDbName(companyNameInput);
      } else {
        targetDbKey = DEV_SANDBOX_DB_KEY;
        setIsDevInspectingOtherDb(false);
        setInspectedDbName("");
      }
    } else {
      setIsDevInspectingOtherDb(false);
      setInspectedDbName("");
      const ownAuthorizedKey =
        userDbKeyInput ||
        currentUser?.dbKey ||
        (userId && userId !== "admin-default" && userId !== "dev-master"
          ? `pengekosan_userdb_${userId}`
          : getCompanyDbKey(currentUser?.companyName || companyName));
      const isSchoolDefaultAlias =
        userId === "admin-default" &&
        (userDbKeyInput === "pengekosan_company_db_school_enterprise" ||
          userDbKeyInput === "pengekosan_company_db_school_enterprise_admin_default");
      if (
        isSabaideeSeedUser &&
        (!userDbKeyInput || userDbKeyInput === "pengekosan_company_db_school_enterprise")
      ) {
        targetDbKey = SABAIDEE_SEED_USER.dbKey;
      } else if (userDbKeyInput && currentUser?.dbKey && userDbKeyInput !== currentUser.dbKey && !isSchoolDefaultAlias && !userIdInput) {
        targetDbKey = ownAuthorizedKey;
      } else {
        targetDbKey = userDbKeyInput || ownAuthorizedKey;
      }
    }

    activeDbKeyRef.current = targetDbKey;
    setActiveLoadedDbKey(targetDbKey);
    try {
      localStorage.setItem("pengekosan_active_db_key", targetDbKey);
    } catch {}

    // Try finding cached data locally first (only authoritative on this device if already present)
    let savedDbStr = localStorage.getItem(targetDbKey);
    if (!savedDbStr && userId && !isDev) {
      savedDbStr = localStorage.getItem(`pengekosan_userdb_${userId}`);
    }
    if (!savedDbStr && !isDev) {
      savedDbStr = localStorage.getItem(getCompanyDbKey(companyName));
    }

    let compDb: {
      version?: string;
      companyName?: string;
      updatedAt?: string;
      templates: TemplatPerniagaan[];
      activeProductId: string;
      config: KonfigurasiSistem;
      bahanMentah: BahanMentah[];
      buruhLangsung: BuruhLangsung[];
      overheadBerubah: OverheadBerubah[];
      overheadTetap: OverheadTetap[];
      isDevSandbox?: boolean;
    } | null = null;

    if (savedDbStr) {
      try {
        compDb = JSON.parse(savedDbStr);
      } catch (e) {
        console.error("Error parsing company database:", e);
      }
    }

    const isRecreatedEmptyDefault = targetDbKey.toLowerCase().startsWith("pengekosan_company_db_school_enterprise_default");
    const isSeedOnlyLocal = Boolean((compDb as any)?.isFallbackSeed);
    const isLegacyPopiaInSabaideeDb =
      isSabaideeSeedUser &&
      !isRecreatedEmptyDefault &&
      compDb &&
      (compDb.activeProductId === "popia-cabonara" ||
        compDb.activeProductId === "school-enterprise-primary-product");
    const isStaleDec8SabaideeSeed =
      isSabaideeSeedUser &&
      !isRecreatedEmptyDefault &&
      compDb &&
      (compDb as any).seedTag === "sabaidee_mee_celup_v2" &&
      compDb.updatedAt === "2026-12-08T19:20:00.000Z";

    const hadValidLocalDb = Boolean(
      compDb &&
      !isSeedOnlyLocal &&
      Array.isArray(compDb.templates) &&
      compDb.templates.length > 0 &&
      !isLegacyPopiaInSabaideeDb &&
      !isStaleDec8SabaideeSeed
    );

    if (!hadValidLocalDb) {
      if (isDev && targetDbKey === DEV_SANDBOX_DB_KEY) {
        const sandboxName = systemLang === "en" ? "DEVELOPER SANDBOX" : "KOTAK PASIR PEMBANGUN";
        const initialDevTemplates = defaultTemplates.map((tpl) => ({
          ...tpl,
          namaPerniagaan: sandboxName,
          namaSyarikat: sandboxName,
          konfigurasi: {
            ...tpl.konfigurasi,
            namaSyarikat: sandboxName,
            usernameLogMasuk: userKey || currentUser?.username || "",
          },
        }));

        const activeTpl = initialDevTemplates[0];
        compDb = {
          version: "2.0",
          companyName: sandboxName,
          templates: initialDevTemplates,
          activeProductId: activeTpl.id,
          config: activeTpl.konfigurasi,
          bahanMentah: activeTpl.bahanMentah,
          buruhLangsung: activeTpl.buruhLangsung,
          overheadBerubah: activeTpl.overheadBerubah,
          overheadTetap: activeTpl.overheadTetap,
          isDevSandbox: true,
        };
        try {
          localStorage.setItem(DEV_SANDBOX_DB_KEY, JSON.stringify(compDb));
        } catch {}
      } else if (isSabaideeSeedUser && !isRecreatedEmptyDefault) {
        // In-memory baseline only while authoritative server DB loads
        compDb = createSabaideeMeeCelupDatabase(userKey);
      } else if (isDefaultAdminDemo && !isRecreatedEmptyDefault) {
        const initialCompanyTemplates = defaultTemplates.map((tpl) => ({
          ...tpl,
          namaPerniagaan: companyName || "SCHOOL ENTERPRISE",
          namaSyarikat: companyName || "SCHOOL ENTERPRISE",
          konfigurasi: {
            ...tpl.konfigurasi,
            namaSyarikat: companyName || "SCHOOL ENTERPRISE",
            usernameLogMasuk: userKey,
          },
        }));

        const activeTpl = initialCompanyTemplates[0];
        compDb = {
          version: "2.0",
          companyName: companyName || "SCHOOL ENTERPRISE",
          templates: initialCompanyTemplates,
          activeProductId: activeTpl.id,
          config: activeTpl.konfigurasi,
          bahanMentah: activeTpl.bahanMentah,
          buruhLangsung: activeTpl.buruhLangsung,
          overheadBerubah: activeTpl.overheadBerubah,
          overheadTetap: activeTpl.overheadTetap,
        };
      } else {
        // Temporary empty workspace while server data loads on a new device
        compDb = createEmptyBusinessDatabase(companyName, userKey);
      }
    }

    // Clean up any previous real-time listener before switching companies/accounts
    if (companyUnsubRef.current) {
      companyUnsubRef.current();
      companyUnsubRef.current = null;
    }
    setMigrationCandidate(null);
    deletedIdsRef.current = {};
    lastCommittedUpdatedMsRef.current = 0;

    // For non-developer Cloud logins, show explicit Cloud loading state instead of pretending local cache is official
    if (!isDev) {
      setIsInitialCloudLoading(true);
      setAutoSaveStatus("loading_cloud");
      setCloudSyncError("");
    } else {
      setIsInitialCloudLoading(false);
    }

    const resolvedAuthUsername = (userKey || currentUser?.username || compDb?.config?.usernameLogMasuk || "").trim();
    const normalizedInitialDb = normalizeAndApplyCompanyDb(
      compDb!,
      targetDbKey,
      resolvedAuthUsername,
      isDev // Only persist cache immediately for dev sandbox; non-dev waits for Cloud response
    );

    // Attach real-time Firestore listener (`onSnapshot`) for instant cross-device sync
    if (!isDev && auth.currentUser) {
      const unsub = subscribeCompanyFromFirestore(targetDbKey, {
        onData: (event) => {
          if (dbLoadSeqRef.current !== loadSeq) return;
          if (!event.exists || !event.data) {
            if (!event.fromCache) {
              setIsInitialCloudLoading(false);
              setAutoSaveStatus((prev) => (prev === "loading_cloud" ? "idle" : prev));
            }
            return;
          }
          const incoming = applyTombstonesToCompanyDb(event.data);
          if (!Array.isArray(incoming.templates) || incoming.templates.length === 0) {
            setIsInitialCloudLoading(false);
            return;
          }
          // Anti-overwrite guard: ignore stale server snapshots older than an active uncommitted local edit
          const hasPendingLocalEdit = Boolean(pendingServerSyncRef.current || pendingFirestoreSyncRef.current);
          const isNewerThanCommitted =
            !lastCommittedUpdatedMsRef.current || event.updatedAtMs >= lastCommittedUpdatedMsRef.current;

          if (event.fromCache && serverSnapshotConfirmedSeqRef.current !== loadSeq) {
            // Wait for authoritative server snapshot before dropping loading indicator
            return;
          }

          const isServerConfirmed = !event.fromCache && !event.hasPendingWrites;
          if (!hasPendingLocalEdit && (isNewerThanCommitted || event.updatedAtMs > lastLocalEditMsRef.current)) {
            if (isServerConfirmed) {
              serverSnapshotConfirmedSeqRef.current = loadSeq;
            }
            normalizeAndApplyCompanyDb(incoming as any, targetDbKey, resolvedAuthUsername, true);
            if (isServerConfirmed) {
              setIsInitialCloudLoading(false);
              setCloudSyncError("");
              setLastCloudSavedAt(
                typeof incoming.updatedAt === "string" ? incoming.updatedAt : new Date().toISOString()
              );
              setAutoSaveStatus((prev) => (prev === "loading_cloud" || prev === "offline_pending" ? "saved" : prev));
            } else if (event.hasPendingWrites) {
              setAutoSaveStatus((prev) => (prev === "loading_cloud" ? "offline_pending" : prev));
            }
          } else if (isServerConfirmed) {
            serverSnapshotConfirmedSeqRef.current = loadSeq;
            setIsInitialCloudLoading(false);
          }
        },
        onError: (err) => {
          if (dbLoadSeqRef.current !== loadSeq) return;
          setIsInitialCloudLoading(false);
          const code = String(err?.code || "").toLowerCase();
          if (code.includes("permission-denied")) {
            setCloudSyncError(
              systemLang === "en"
                ? "Cloud access denied by security rules."
                : "Akses Cloud ditolak oleh peraturan keselamatan."
            );
            setAutoSaveStatus("error");
          }
        },
      });
      if (unsub) {
        companyUnsubRef.current = unsub;
      }
    }

    // Sync active database & pull authoritative server workspace data across devices
    (async () => {
      try {
        const headers = await getAuthFetchHeaders({ "Content-Type": "application/json" });
        if (headers["Authorization"] || headers["X-SmartCost-Session"]) {
          if (hadValidLocalDb) {
            const regResp = await fetch(apiUrl("/api/databases/register"), {
              method: "POST",
              credentials: getFetchCredentialsMode(),
              headers,
              body: JSON.stringify({ databaseId: targetDbKey, companyName }),
            }).catch(() => null);
            if (dbLoadSeqRef.current !== loadSeq) return;
            if (regResp && regResp.status === 410) {
              try {
                if (localStorage.getItem("pengekosan_active_db_key") === targetDbKey) {
                  localStorage.removeItem("pengekosan_active_db_key");
                }
                localStorage.removeItem(targetDbKey);
              } catch {}
              if (isDev && targetDbKey !== DEV_SANDBOX_DB_KEY) {
                setActiveLoadedDbKey(DEV_SANDBOX_DB_KEY);
                activeDbKeyRef.current = DEV_SANDBOX_DB_KEY;
                setIsDevInspectingOtherDb(false);
                setInspectedDbName("");
                try {
                  localStorage.setItem("pengekosan_active_db_key", DEV_SANDBOX_DB_KEY);
                } catch {}
                loadCompanyDatabase("KOTAK PASIR PEMBANGUN", userKey, userId, DEV_SANDBOX_DB_KEY, true);
              } else if (!isDev) {
                showToast(
                  systemLang === "en"
                    ? "Your business database has been deleted."
                    : "Pangkalan data perniagaan ini telah dipadam.",
                  "warning"
                );
                handleLogout();
              }
              return;
            }
          }

          const activeResp = await fetch(apiUrl("/api/databases/active"), {
            method: "POST",
            credentials: getFetchCredentialsMode(),
            headers,
            body: JSON.stringify({ databaseId: targetDbKey }),
          });
          if (dbLoadSeqRef.current !== loadSeq) return;
          if (activeResp.status === 410) {
            try {
              if (localStorage.getItem("pengekosan_active_db_key") === targetDbKey) {
                localStorage.removeItem("pengekosan_active_db_key");
              }
              localStorage.removeItem(targetDbKey);
            } catch {}
            if (isDev && targetDbKey !== DEV_SANDBOX_DB_KEY) {
              const fallbackTarget = DEV_SANDBOX_DB_KEY;
              const fallbackTitle = "KOTAK PASIR PEMBANGUN";
              setActiveLoadedDbKey(fallbackTarget);
              activeDbKeyRef.current = fallbackTarget;
              setIsDevInspectingOtherDb(false);
              setInspectedDbName("");
              try {
                localStorage.setItem("pengekosan_active_db_key", fallbackTarget);
              } catch {}
              loadCompanyDatabase(fallbackTitle, userKey, userId, fallbackTarget, true);
            } else if (!isDev) {
              showToast(
                systemLang === "en"
                  ? "Your active business database has been deleted."
                  : "Pangkalan data perniagaan aktif telah dipadam.",
                "warning"
              );
              handleLogout();
            }
            return;
          }

          let latestHeaders = headers;
          if (activeResp.ok) {
            const activeData = await activeResp.json().catch(() => ({}));
            saveServerSessionToken(activeData.sessionToken, activeData.csrfToken);
            latestHeaders = await getAuthFetchHeaders({ "Content-Type": "application/json" });
          }

          if (!isDev) {
            const dataHeaders: Record<string, string> = { ...latestHeaders };
            if (auth.currentUser) {
              try {
                const fbIdToken = await auth.currentUser.getIdToken();
                if (fbIdToken) {
                  dataHeaders["X-Firebase-Id-Token"] = fbIdToken;
                }
              } catch {}
            }
            const serverDataResp = await fetch(
              apiUrl(`/api/databases/data?databaseId=${encodeURIComponent(targetDbKey)}`),
              {
                method: "GET",
                credentials: getFetchCredentialsMode(),
                headers: dataHeaders,
                cache: "no-store",
              }
            ).catch(() => null);
            if (dbLoadSeqRef.current !== loadSeq) return;

            if (serverDataResp && serverDataResp.ok) {
              const body = await serverDataResp.json().catch(() => null);
              const serverDb = body?.data;
              if (body?.found && serverDb && Array.isArray(serverDb.templates) && serverDb.templates.length > 0) {
                const cleanServerDb = applyTombstonesToCompanyDb(serverDb);
                const comparison = compareLocalAndCloudDb(
                  hadValidLocalDb && !isSeedOnlyLocal ? normalizedInitialDb : null,
                  cleanServerDb
                );
                normalizeAndApplyCompanyDb(cleanServerDb, targetDbKey, resolvedAuthUsername, true);
                setLastCloudSavedAt(
                  typeof cleanServerDb.updatedAt === "string" ? cleanServerDb.updatedAt : new Date().toISOString()
                );
                setIsInitialCloudLoading(false);
                setAutoSaveStatus("idle");

                // Offer safe one-time manual upload if local device genuinely has newer non-seed data
                if (
                  hadValidLocalDb &&
                  !isSeedOnlyLocal &&
                  !isLegacyPopiaInSabaideeDb &&
                  !isStaleDec8SabaideeSeed &&
                  comparison.localIsNewer
                ) {
                  setMigrationCandidate({
                    dbKey: targetDbKey,
                    localDb: normalizedInitialDb,
                    comparison,
                  });
                }
                return;
              }

              // Primary GET did not find a document under targetDbKey — check Firestore directly before concluding empty
              if (auth.currentUser && !isDev) {
                const directRemote = await fetchCompanyFromFirestore(targetDbKey, companyName, true).catch(() => null);
                if (dbLoadSeqRef.current !== loadSeq) return;
                if (directRemote && Array.isArray(directRemote.templates) && directRemote.templates.length > 0) {
                  const cleanRemote = applyTombstonesToCompanyDb(directRemote);
                  normalizeAndApplyCompanyDb(cleanRemote as any, targetDbKey, resolvedAuthUsername, true);
                  setLastCloudSavedAt(
                    typeof cleanRemote.updatedAt === "string" ? cleanRemote.updatedAt : new Date().toISOString()
                  );
                  setIsInitialCloudLoading(false);
                  setAutoSaveStatus("idle");
                  return;
                }
              }

              setIsInitialCloudLoading(false);
              setAutoSaveStatus("idle");

              // Never auto-upload local data or auto-seed Cloud silently — prompt user for one-time manual migration
              if (!body?.found && hadValidLocalDb && !isSeedOnlyLocal && !isLegacyPopiaInSabaideeDb) {
                const comparison = compareLocalAndCloudDb(normalizedInitialDb, null);
                setMigrationCandidate({
                  dbKey: targetDbKey,
                  localDb: normalizedInitialDb,
                  comparison,
                });
              }
              return;
            }
          }
        }

        // Direct Firestore fallback if no Express/Worker session header exists yet
        if (!isDev && auth.currentUser) {
          const directRemote = await fetchCompanyFromFirestore(targetDbKey, companyName, true).catch(() => null);
          if (dbLoadSeqRef.current !== loadSeq) return;
          if (directRemote && Array.isArray(directRemote.templates) && directRemote.templates.length > 0) {
            const cleanRemote = applyTombstonesToCompanyDb(directRemote);
            normalizeAndApplyCompanyDb(cleanRemote as any, targetDbKey, resolvedAuthUsername, true);
            setLastCloudSavedAt(
              typeof cleanRemote.updatedAt === "string" ? cleanRemote.updatedAt : new Date().toISOString()
            );
          } else if (hadValidLocalDb && !isSeedOnlyLocal && !isLegacyPopiaInSabaideeDb) {
            const comparison = compareLocalAndCloudDb(normalizedInitialDb, null);
            setMigrationCandidate({
              dbKey: targetDbKey,
              localDb: normalizedInitialDb,
              comparison,
            });
          }
        }
        setIsInitialCloudLoading(false);
        setAutoSaveStatus((prev) => (prev === "loading_cloud" ? "idle" : prev));
      } catch (syncErr) {
        console.warn("[SmartCost DB] Cross-device load notice:", syncErr);
        if (dbLoadSeqRef.current === loadSeq) {
          setIsInitialCloudLoading(false);
          setAutoSaveStatus("error");
          setCloudSyncError(
            systemLang === "en"
              ? "Unable to reach Cloud database. Please retry."
              : "Tidak dapat mencapai pangkalan data Cloud. Sila cuba semula."
          );
        }
      }
    })();
  };

  const handleConfirmManualMigration = async () => {
    if (!migrationCandidate) return;
    setIsMigratingToCloud(true);
    const seq = ++autoSaveSeqRef.current;
    setAutoSaveStatus("saving");
    const res = await saveCompanyPayloadWithFallback(migrationCandidate.dbKey, {
      ...migrationCandidate.localDb,
      updatedAt: new Date().toISOString(),
      clientUpdatedAt: new Date().toISOString(),
    });
    setIsMigratingToCloud(false);
    applyCloudSaveOutcome(seq, res);
    if (res.ok) {
      setMigrationCandidate(null);
      showToast(
        systemLang === "en"
          ? "Local data uploaded safely to Cloud!"
          : "Data tempatan berjaya dimuat naik ke Cloud!",
        "success"
      );
    } else {
      showToast(
        res.error || (systemLang === "en" ? "Migration failed." : "Muat naik ke Cloud gagal."),
        "error"
      );
    }
  };

  const markAutoSaved = (saveSeq: number) => {
    applyCloudSaveOutcome(saveSeq, { ok: true, status: "saved", savedAt: new Date().toISOString() });
  };

  const saveStateToLocalStorage = (
    c: KonfigurasiSistem,
    bm: BahanMentah[],
    bl: BuruhLangsung[],
    ob: OverheadBerubah[],
    ot: OverheadTetap[],
    updatedTemplates?: TemplatPerniagaan[],
    actId?: string,
    immediateServerSync = false
  ): Promise<boolean> => {
    const saveSeq = ++autoSaveSeqRef.current;
    if (autoSaveBadgeTimerRef.current) {
      clearTimeout(autoSaveBadgeTimerRef.current);
      autoSaveBadgeTimerRef.current = null;
    }
    setAutoSaveStatus("saving");

    const safeConfigForStorage: KonfigurasiSistem = { ...c, kataLaluanLogMasuk: "" };
    const snap = latestStateRef.current;
    const nextTemplates = updatedTemplates || snap.templates;
    const nextActiveId = actId || snap.activeProductId;
    const nowIso = new Date().toISOString();

    try {
      localStorage.setItem("pengekosan_config", JSON.stringify(safeConfigForStorage));
      localStorage.setItem("pengekosan_bahan", JSON.stringify(bm));
      localStorage.setItem("pengekosan_buruh", JSON.stringify(bl));
      localStorage.setItem("pengekosan_ohb", JSON.stringify(ob));
      localStorage.setItem("pengekosan_oht", JSON.stringify(ot));
      localStorage.setItem("pengekosan_templates", JSON.stringify(nextTemplates));
      if (nextActiveId) {
        localStorage.setItem("pengekosan_active_product_id", nextActiveId);
      }
    } catch (e) {
      console.warn("[SmartCost DB] Storage write warning:", e);
    }

    const isDev = userRole === "developer" || isDevSuperuser;

    if (isDev) {
      const devDb = {
        version: "2.0",
        companyName: isDevInspectingOtherDb ? `KOTAK PASIR PEMBANGUN (Ujian: ${c.namaSyarikat})` : "KOTAK PASIR PEMBANGUN",
        updatedAt: nowIso,
        templates: nextTemplates,
        activeProductId: nextActiveId,
        config: safeConfigForStorage,
        bahanMentah: bm,
        buruhLangsung: bl,
        overheadBerubah: ob,
        overheadTetap: ot,
        isDevSandbox: true,
      };

      try {
        localStorage.setItem(DEV_SANDBOX_DB_KEY, JSON.stringify(devDb));
      } catch (e) {
        console.error("Gagal simpan ke sandbox pembangun:", e);
      }
      markAutoSaved(saveSeq);
      return Promise.resolve(true);
    }

    const compName = c.namaSyarikat || snap.config.namaSyarikat || "SCHOOL ENTERPRISE";
    const dbKey =
      currentUser?.dbKey ||
      (currentUser?.id && currentUser.id !== "admin-default" && currentUser.id !== "dev-master"
        ? `pengekosan_userdb_${currentUser.id}`
        : getCompanyDbKey(compName));

    const prevDb = lastCommittedDbRef.current;
    const compDb: Record<string, any> = {
      version: "2.0",
      companyName: compName,
      updatedAt: nowIso,
      clientUpdatedAt: nowIso,
      updatedBy: currentUser?.username || auth.currentUser?.uid || "user",
      templates: nextTemplates,
      activeProductId: nextActiveId,
      config: safeConfigForStorage,
      bahanMentah: bm,
      buruhLangsung: bl,
      overheadBerubah: ob,
      overheadTetap: ot,
    };

    const nextDeletedIds = collectDeletedIds(prevDb, compDb, deletedIdsRef.current);
    deletedIdsRef.current = nextDeletedIds;
    syncRevisionRef.current += 1;
    lastLocalEditMsRef.current = Date.parse(nowIso) || Date.now();
    if (Object.keys(nextDeletedIds).length > 0) {
      compDb.deletedIds = nextDeletedIds;
    }
    compDb.syncRevision = syncRevisionRef.current;
    lastCommittedDbRef.current = compDb;

    try {
      const canonicalDbKey = activeDbKeyRef.current || activeLoadedDbKey || dbKey;
      localStorage.setItem(canonicalDbKey, JSON.stringify(compDb));
      if (currentUser?.dbKey && currentUser.dbKey !== canonicalDbKey && !activeDbKeyRef.current) {
        localStorage.setItem(currentUser.dbKey, JSON.stringify(compDb));
      }

      // Single primary cloud save path with honest status feedback (never reports saved on failure/offline)
      if (isLoggedIn && userRole !== "auditor") {
        if (firestoreSyncTimerRef.current) {
          clearTimeout(firestoreSyncTimerRef.current);
          firestoreSyncTimerRef.current = null;
        }
        pendingFirestoreSyncRef.current = null;
        if (dbSyncTimerRef.current) {
          clearTimeout(dbSyncTimerRef.current);
          dbSyncTimerRef.current = null;
        }
        if (immediateServerSync) {
          pendingServerSyncRef.current = null;
          return saveCompanyPayloadWithFallback(canonicalDbKey, compDb).then((res) => {
            applyCloudSaveOutcome(saveSeq, res);
            return res.ok;
          });
        }
        pendingServerSyncRef.current = { dbKey: canonicalDbKey, payload: compDb };
        dbSyncTimerRef.current = setTimeout(() => {
          dbSyncTimerRef.current = null;
          pendingServerSyncRef.current = null;
          saveCompanyPayloadWithFallback(canonicalDbKey, compDb)
            .then((res) => applyCloudSaveOutcome(saveSeq, res))
            .catch(() => {
              applyCloudSaveOutcome(saveSeq, {
                ok: false,
                status: "error",
                error: "Gagal menyimpan ke Cloud.",
              });
            });
        }, 400);
        return Promise.resolve(true);
      }

      if (!isLoggedIn && userRole !== "auditor" && auth.currentUser) {
        if (firestoreSyncTimerRef.current) {
          clearTimeout(firestoreSyncTimerRef.current);
          firestoreSyncTimerRef.current = null;
        }
        pendingFirestoreSyncRef.current = { dbKey: canonicalDbKey, payload: compDb };
        firestoreSyncTimerRef.current = setTimeout(() => {
          firestoreSyncTimerRef.current = null;
          const pending = pendingFirestoreSyncRef.current;
          if (!pending) return;
          pendingFirestoreSyncRef.current = null;
          saveCompanyChangesToFirestore(pending.dbKey, { ...pending.payload, dbKey: pending.dbKey }).catch(() => {});
        }, 400);
      }

      applyCloudSaveOutcome(saveSeq, {
        ok: false,
        status: "offline_pending",
        error: "Perubahan disimpan dalam cache tempatan sahaja.",
      });
      return Promise.resolve(false);
    } catch (e) {
      console.warn("[SmartCost DB] Gagal menyimpan ke pangkalan data syarikat:", e);
      applyCloudSaveOutcome(saveSeq, {
        ok: false,
        status: "error",
        error: "Gagal menyimpan perubahan.",
      });
      return Promise.resolve(false);
    }
  };

  // Helper for Developer to clone any target company's DB into Sandbox for safe experimentation
  const handleCloneToDevSandbox = (sourceDbKey?: string, sourceCompanyName?: string) => {
    if (!isDevSuperuser) return;
    const keyToClone = sourceDbKey || activeLoadedDbKey;
    const raw = localStorage.getItem(keyToClone);
    if (!raw) return;

    try {
      const parsed = JSON.parse(raw);
      const clonedName = parsed.config?.namaSyarikat || sourceCompanyName || t.app.defaultCompany;
      const clonedTemplates = (parsed.templates || templates).map((tpl: any) => ({
        ...tpl,
        namaPerniagaan: `[SANDBOX KLON] ${clonedName}`,
        namaSyarikat: `[SANDBOX KLON] ${clonedName}`,
        konfigurasi: {
          ...(tpl.konfigurasi || {}),
          namaSyarikat: `[SANDBOX KLON] ${clonedName}`,
        },
      }));

      const clonedDb = {
        ...parsed,
        companyName: `KOTAK PASIR PEMBANGUN (Klon: ${clonedName})`,
        updatedAt: new Date().toISOString(),
        templates: clonedTemplates,
        isDevSandbox: true,
      };

      localStorage.setItem(DEV_SANDBOX_DB_KEY, JSON.stringify(clonedDb));
      getAuthFetchHeaders({ "Content-Type": "application/json" })
        .then((headers) =>
          fetch(apiUrl("/api/databases/clone-sandbox"), {
            method: "POST",
            credentials: getFetchCredentialsMode(),
            headers,
            body: JSON.stringify({ databaseId: keyToClone }),
          })
        )
        .catch(() => {});
      loadCompanyDatabase("KOTAK PASIR PEMBANGUN", currentUser?.username || "developer", currentUser?.id, DEV_SANDBOX_DB_KEY, true);
    } catch (e) {
      console.error("Gagal mengklon ke sandbox:", e);
    }
  };

  // Helper for Developer to immediately return to isolated sandbox
  const handleReturnToDevSandbox = () => {
    loadCompanyDatabase("KOTAK PASIR PEMBANGUN", currentUser?.username || "developer", currentUser?.id, DEV_SANDBOX_DB_KEY);
  };

  // Switch gracefully to another database if the currently active database was deleted by Developer
  const handleDatabaseDeleted = (deletedDbKey: string, nextActiveDbKey?: string) => {
    if (!deletedDbKey) return;
    try {
      if (localStorage.getItem("pengekosan_active_db_key") === deletedDbKey) {
        localStorage.removeItem("pengekosan_active_db_key");
      }
    } catch {}

    const available = getAllStoredDatabases().filter((d) => d.key !== deletedDbKey);
    const hasSuggested =
      nextActiveDbKey &&
      nextActiveDbKey !== deletedDbKey &&
      (nextActiveDbKey === DEV_SANDBOX_DB_KEY || Boolean(localStorage.getItem(nextActiveDbKey)));
    const fallbackKey = hasSuggested
      ? nextActiveDbKey!
      : (isDevSuperuser ? DEV_SANDBOX_DB_KEY : (available.find((d) => d.key !== DEV_SANDBOX_DB_KEY)?.key || ""));
    const matched = available.find((d) => d.key === fallbackKey);
    const fallbackName =
      fallbackKey === DEV_SANDBOX_DB_KEY
        ? "KOTAK PASIR PEMBANGUN"
        : (matched?.name || "SmartCost");

    if (currentUser?.dbKey === deletedDbKey) {
      const updatedUser = { ...currentUser, dbKey: fallbackKey };
      setCurrentUser(updatedUser);
      try {
        const rawSess = localStorage.getItem("pengekosan_current_session");
        if (rawSess) {
          const parsedSess = JSON.parse(rawSess);
          parsedSess.user = { ...(parsedSess.user || updatedUser), dbKey: fallbackKey };
          localStorage.setItem("pengekosan_current_session", JSON.stringify(parsedSess));
        }
      } catch {}
    }

    if (deletedDbKey !== activeLoadedDbKey) return;
    if (!fallbackKey && !isDevSuperuser) {
      handleLogout();
      return;
    }
    loadCompanyDatabase(fallbackName, currentUser?.username, currentUser?.id, fallbackKey || DEV_SANDBOX_DB_KEY, isDevSuperuser);
  };

  // Export company database file (.json)
  const handleExportCompanyDb = () => {
    const compName = config.namaSyarikat || "SCHOOL ENTERPRISE";
    const dbKey = activeDbKeyRef.current || activeLoadedDbKey || getCompanyDbKey(compName);
    const safeConfig: KonfigurasiSistem = { ...config, kataLaluanLogMasuk: "" };
    const syncedTemplates = (templates || []).map((tpl) => {
      const sanitizedKonfig: KonfigurasiSistem = {
        ...tpl.konfigurasi,
        kataLaluanLogMasuk: "",
      };
      if (tpl.id === activeProductId) {
        return {
          ...tpl,
          namaPerniagaan: compName,
          namaSyarikat: compName,
          namaProduk: safeConfig.namaProduk || tpl.namaProduk,
          konfigurasi: safeConfig,
          bahanMentah,
          buruhLangsung,
          overheadBerubah,
          overheadTetap,
        };
      }
      return {
        ...tpl,
        konfigurasi: sanitizedKonfig,
      };
    });

    const companyDb: CompanyDatabaseFile = {
      version: "2.0",
      companyId: dbKey,
      companyName: compName,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      templates: syncedTemplates,
      activeProductId,
      config: safeConfig,
      bahanMentah,
      buruhLangsung,
      overheadBerubah,
      overheadTetap,
    };

    const jsonString = JSON.stringify(companyDb, null, 2);
    const blob = new Blob([jsonString], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const sanitizedFileName = compName.toLowerCase().replace(/[^a-z0-9]/g, "_");
    link.download = `smartcost_${sanitizedFileName}_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showToast(
      systemLang === "en"
        ? `Exported "${compName}" JSON successfully.`
        : `Data JSON "${compName}" berjaya dieksport.`,
      "success"
    );
  };

  // Import company database file (.json) cleanly across environments
  const handleImportCompanyDb = (rawDbFile: CompanyDatabaseFile) => {
    const rawTemplates = Array.isArray(rawDbFile?.templates) ? rawDbFile.templates : [];
    const fallbackConfig = rawDbFile?.config || rawTemplates[0]?.konfigurasi || config;
    const compName =
      rawDbFile?.config?.namaSyarikat ||
      rawDbFile?.companyName ||
      fallbackConfig?.namaSyarikat ||
      config.namaSyarikat ||
      t.app.importedCompany;

    const normalizedTemplates: TemplatPerniagaan[] =
      rawTemplates.length > 0
        ? rawTemplates
        : [
            {
              id: rawDbFile?.activeProductId || activeProductId || `product-${Date.now()}`,
              namaPerniagaan: compName,
              namaSyarikat: compName,
              namaProduk: fallbackConfig?.namaProduk || "Mee Celup",
              konfigurasi: fallbackConfig,
              bahanMentah: Array.isArray(rawDbFile?.bahanMentah) ? rawDbFile.bahanMentah : bahanMentah,
              buruhLangsung: Array.isArray(rawDbFile?.buruhLangsung) ? rawDbFile.buruhLangsung : buruhLangsung,
              overheadBerubah: Array.isArray(rawDbFile?.overheadBerubah) ? rawDbFile.overheadBerubah : overheadBerubah,
              overheadTetap: Array.isArray(rawDbFile?.overheadTetap) ? rawDbFile.overheadTetap : overheadTetap,
            },
          ];

    const resolvedActiveId =
      rawDbFile?.activeProductId && normalizedTemplates.some((tpl) => tpl.id === rawDbFile.activeProductId)
        ? rawDbFile.activeProductId
        : normalizedTemplates[0].id;
    const activeTpl = normalizedTemplates.find((tpl) => tpl.id === resolvedActiveId) || normalizedTemplates[0];

    const importedBahan = Array.isArray(rawDbFile?.bahanMentah)
      ? rawDbFile.bahanMentah
      : Array.isArray(activeTpl?.bahanMentah)
        ? activeTpl.bahanMentah
        : [];
    const importedBuruh = Array.isArray(rawDbFile?.buruhLangsung)
      ? rawDbFile.buruhLangsung
      : Array.isArray(activeTpl?.buruhLangsung)
        ? activeTpl.buruhLangsung
        : [];
    const importedOHB = Array.isArray(rawDbFile?.overheadBerubah)
      ? rawDbFile.overheadBerubah
      : Array.isArray(activeTpl?.overheadBerubah)
        ? activeTpl.overheadBerubah
        : [];
    const importedOHT = Array.isArray(rawDbFile?.overheadTetap)
      ? rawDbFile.overheadTetap
      : Array.isArray(activeTpl?.overheadTetap)
        ? activeTpl.overheadTetap
        : [];

    const importedConfig: KonfigurasiSistem = {
      ...(activeTpl?.konfigurasi || config),
      ...(rawDbFile?.config || {}),
      namaSyarikat: compName,
      kataLaluanLogMasuk: "",
    };

    const targetDbKey =
      activeDbKeyRef.current ||
      activeLoadedDbKey ||
      currentUser?.dbKey ||
      getCompanyDbKey(compName);
    const nowIso = new Date().toISOString();

    const normalizedDb = normalizeAndApplyCompanyDb(
      {
        version: rawDbFile?.version || "2.0",
        companyName: compName,
        updatedAt: nowIso,
        templates: normalizedTemplates,
        activeProductId: resolvedActiveId,
        config: importedConfig,
        bahanMentah: importedBahan,
        buruhLangsung: importedBuruh,
        overheadBerubah: importedOHB,
        overheadTetap: importedOHT,
      },
      targetDbKey,
      currentUser?.username || importedConfig.usernameLogMasuk || "",
      true
    );

    if (currentUser && !isDevSuperuser) {
      setCurrentUser((prev) => (prev ? { ...prev, companyName: compName } : null));
    }

    saveStateToLocalStorage(
      normalizedDb.config,
      normalizedDb.bahanMentah,
      normalizedDb.buruhLangsung,
      normalizedDb.overheadBerubah,
      normalizedDb.overheadTetap,
      normalizedDb.templates,
      normalizedDb.activeProductId,
      true
    ).catch(() => {});

    showToast(
      systemLang === "en"
        ? `Imported "${compName}" JSON and synchronized all figures.`
        : `Fail JSON "${compName}" berjaya diimport dan disegerakkan.`,
      "success"
    );
  };

  const handleQuickJsonFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const readRes = await validateAndReadJsonFile(file, systemLang === "en" ? "en" : "ms");
    if (readRes.ok === false) {
      showToast(readRes.error, "error");
      return;
    }
    const parsed = readRes.data as any;
    if (!parsed || typeof parsed !== "object" || (!Array.isArray(parsed.templates) && !parsed.config)) {
      showToast(
        systemLang === "en"
          ? "Invalid SmartCost JSON file format."
          : "Format fail JSON SmartCost tidak sah.",
        "error"
      );
      return;
    }
    handleImportCompanyDb(parsed as CompanyDatabaseFile);
  };

  const syncActiveStateToTemplates = (
    c: KonfigurasiSistem,
    bm: BahanMentah[],
    bl: BuruhLangsung[],
    ob: OverheadBerubah[],
    ot: OverheadTetap[],
    allTemplates: TemplatPerniagaan[],
    activeId: string,
    immediateServerSync = false
  ): Promise<boolean> => {
    const finalBusinessName = c.namaSyarikat || "SCHOOL ENTERPRISE";
    const updated = allTemplates.map(tpl => {
      if (tpl.id === activeId) {
        return {
          ...tpl,
          namaPerniagaan: finalBusinessName,
          namaSyarikat: finalBusinessName,
          namaProduk: c.namaProduk,
          konfigurasi: {
            ...c,
            namaSyarikat: finalBusinessName
          },
          bahanMentah: bm,
          buruhLangsung: bl,
          overheadBerubah: ob,
          overheadTetap: ot
        };
      }
      // Keep other templates' business names and company profile/logo synchronized too
      return {
        ...tpl,
        namaPerniagaan: finalBusinessName,
        namaSyarikat: finalBusinessName,
        konfigurasi: {
          ...tpl.konfigurasi,
          namaSyarikat: finalBusinessName,
          ...(c.generalSetup ? { generalSetup: c.generalSetup } : {}),
        }
      };
    });
    latestStateRef.current = {
      config: c,
      bahanMentah: bm,
      buruhLangsung: bl,
      overheadBerubah: ob,
      overheadTetap: ot,
      templates: updated,
      activeProductId: activeId,
    };
    setTemplates(updated);
    return saveStateToLocalStorage(c, bm, bl, ob, ot, updated, activeId, immediateServerSync);
  };

  // State update handlers (all read & compose atomically via latestStateRef so sequential calls never overwrite each other)
  const handleUpdateConfig = (newConfig: KonfigurasiSistem) => {
    if (userRole !== "admin" && userRole !== "developer" && !roleDef.canEditSettings) {
      showToast(systemLang === "en"
        ? "Only System Administrator is allowed to modify system configuration or functions!"
        : "Hanya Pentadbir Sistem yang dibenarkan mengubah konfigurasi atau fungsi sistem!", "error");
      return;
    }
    const snap = latestStateRef.current;
    const finalBusinessName = newConfig.namaSyarikat || "SCHOOL ENTERPRISE";
    const updatedConfig = { ...newConfig, namaSyarikat: finalBusinessName };
    if (newConfig.language) {
      setSystemLang(newConfig.language);
      setStoredLanguage(newConfig.language);
    }
    setConfig(updatedConfig);
    syncActiveStateToTemplates(
      updatedConfig,
      snap.bahanMentah,
      snap.buruhLangsung,
      snap.overheadBerubah,
      snap.overheadTetap,
      snap.templates,
      snap.activeProductId
    );
  };

  const handleUpdateBahanMentah = (items: BahanMentah[]) => {
    const snap = latestStateRef.current;
    setBahanMentah(items);
    syncActiveStateToTemplates(
      snap.config,
      items,
      snap.buruhLangsung,
      snap.overheadBerubah,
      snap.overheadTetap,
      snap.templates,
      snap.activeProductId
    );
  };

  const handleUpdateBuruhLangsung = (items: BuruhLangsung[]) => {
    const snap = latestStateRef.current;
    setBuruhLangsung(items);
    syncActiveStateToTemplates(
      snap.config,
      snap.bahanMentah,
      items,
      snap.overheadBerubah,
      snap.overheadTetap,
      snap.templates,
      snap.activeProductId
    );
  };

  const handleUpdateOverheadBerubah = (items: OverheadBerubah[]) => {
    const snap = latestStateRef.current;
    setOverheadBerubah(items);
    syncActiveStateToTemplates(
      snap.config,
      snap.bahanMentah,
      snap.buruhLangsung,
      items,
      snap.overheadTetap,
      snap.templates,
      snap.activeProductId
    );
  };

  const handleUpdateOverheadTetap = (items: OverheadTetap[]) => {
    const snap = latestStateRef.current;
    setOverheadTetap(items);
    syncActiveStateToTemplates(
      snap.config,
      snap.bahanMentah,
      snap.buruhLangsung,
      snap.overheadBerubah,
      items,
      snap.templates,
      snap.activeProductId
    );
  };

  const handleUpdateSalesConfig = (
    partial: Partial<
      Pick<
        KonfigurasiSistem,
        | "sasaranKuantitiStandard"
        | "kuantitiSebenarDijual"
        | "hargaJualanStandard"
        | "hargaJualanSebenar"
        | "kuantitiPengeluaranPiawai"
        | "kuantitiPengeluaranSebenar"
      >
    >
  ) => {
    const activeDef = roleDefs[userRole] || ROLE_DEFINITIONS.admin;
    if (!activeDef.canEditDailyData && userRole !== "admin" && userRole !== "developer") {
      return;
    }
    const snap = latestStateRef.current;
    const prevCfg = snap.config;
    const nextStdQty =
      partial.sasaranKuantitiStandard !== undefined
        ? Math.max(0, Number.isFinite(partial.sasaranKuantitiStandard) ? partial.sasaranKuantitiStandard : 0)
        : prevCfg.sasaranKuantitiStandard;
    const nextActQty =
      partial.kuantitiSebenarDijual !== undefined
        ? Math.max(0, Number.isFinite(partial.kuantitiSebenarDijual) ? partial.kuantitiSebenarDijual : 0)
        : prevCfg.kuantitiSebenarDijual;
    const nextStdPrice =
      partial.hargaJualanStandard !== undefined
        ? Math.max(0, Number.isFinite(partial.hargaJualanStandard) ? partial.hargaJualanStandard : 0)
        : prevCfg.hargaJualanStandard;
    const nextActPrice =
      partial.hargaJualanSebenar !== undefined
        ? Math.max(0, Number.isFinite(partial.hargaJualanSebenar) ? partial.hargaJualanSebenar : 0)
        : prevCfg.hargaJualanSebenar;
    const nextStdBatch =
      partial.kuantitiPengeluaranPiawai !== undefined
        ? Math.max(0.01, Number.isFinite(partial.kuantitiPengeluaranPiawai) ? partial.kuantitiPengeluaranPiawai : 1)
        : prevCfg.kuantitiPengeluaranPiawai;
    const nextActBatch =
      partial.kuantitiPengeluaranSebenar !== undefined
        ? Math.max(0, Number.isFinite(partial.kuantitiPengeluaranSebenar) ? partial.kuantitiPengeluaranSebenar : 0)
        : prevCfg.kuantitiPengeluaranSebenar;

    const updatedConfig: KonfigurasiSistem = {
      ...prevCfg,
      sasaranKuantitiStandard: nextStdQty,
      kuantitiSebenarDijual: nextActQty,
      hargaJualanStandard: nextStdPrice,
      hargaJualanSebenar: nextActPrice,
      ...(nextStdBatch !== undefined ? { kuantitiPengeluaranPiawai: nextStdBatch } : {}),
      ...(nextActBatch !== undefined ? { kuantitiPengeluaranSebenar: nextActBatch } : {}),
    };
    setConfig(updatedConfig);
    syncActiveStateToTemplates(
      updatedConfig,
      snap.bahanMentah,
      snap.buruhLangsung,
      snap.overheadBerubah,
      snap.overheadTetap,
      snap.templates,
      snap.activeProductId
    );
  };

  const handleUpdateBatchSize = (nextBatchSize: number, immediate = true): Promise<boolean> => {
    const activeDef = roleDefs[userRole] || ROLE_DEFINITIONS.admin;
    if (!activeDef.canEditDailyData && userRole !== "admin" && userRole !== "developer") {
      return Promise.resolve(false);
    }
    const snap = latestStateRef.current;
    const cleanVal = Math.max(
      0.01,
      Number.isFinite(nextBatchSize) ? Math.round(nextBatchSize * 10000) / 10000 : 1
    );
    const updatedConfig: KonfigurasiSistem = {
      ...snap.config,
      saizBatchSimulasi: cleanVal,
    };
    setConfig(updatedConfig);
    return syncActiveStateToTemplates(
      updatedConfig,
      snap.bahanMentah,
      snap.buruhLangsung,
      snap.overheadBerubah,
      snap.overheadTetap,
      snap.templates,
      snap.activeProductId,
      immediate
    );
  };

  const handleUpdateStoreComparison = (updatedStoreComparison: StoreComparisonConfig) => {
    const activeDef = roleDefs[userRole] || ROLE_DEFINITIONS.admin;
    if (!activeDef.canEditDailyData && userRole !== "admin" && userRole !== "developer") {
      return;
    }
    const snap = latestStateRef.current;
    const updatedConfig: KonfigurasiSistem = {
      ...snap.config,
      storeComparison: updatedStoreComparison,
    };
    setConfig(updatedConfig);
    syncActiveStateToTemplates(
      updatedConfig,
      snap.bahanMentah,
      snap.buruhLangsung,
      snap.overheadBerubah,
      snap.overheadTetap,
      snap.templates,
      snap.activeProductId
    );
  };

  const handleActivateProductInList = (tplId: string, currentTemplatesList: TemplatPerniagaan[]) => {
    const targetTpl = currentTemplatesList.find(t => t.id === tplId);
    if (targetTpl) {
      setIsProductSwitching(true);
      setTimeout(() => {
        setIsProductSwitching(false);
      }, 200);

      setActiveProductId(tplId);
      try {
        localStorage.setItem("pengekosan_active_product_id", tplId);
      } catch {}

      const snap = latestStateRef.current;
      const currentNamaSyarikat = snap.config.namaSyarikat || "SCHOOL ENTERPRISE";
      const targetConfig = {
        ...targetTpl.konfigurasi,
        namaSyarikat: currentNamaSyarikat,
        usernameLogMasuk: currentUser?.username || snap.config.usernameLogMasuk || targetTpl.konfigurasi.usernameLogMasuk,
        kataLaluanLogMasuk: "",
        storeComparison: targetTpl.konfigurasi.storeComparison || snap.config.storeComparison,
        ...(snap.config.generalSetup || targetTpl.konfigurasi.generalSetup
          ? { generalSetup: snap.config.generalSetup || targetTpl.konfigurasi.generalSetup }
          : {}),
      };

      const nextBahan = [...targetTpl.bahanMentah];
      const nextBuruh = [...targetTpl.buruhLangsung];
      const nextOHB = [...targetTpl.overheadBerubah];
      const nextOHT = [...targetTpl.overheadTetap];

      latestStateRef.current = {
        config: targetConfig,
        bahanMentah: nextBahan,
        buruhLangsung: nextBuruh,
        overheadBerubah: nextOHB,
        overheadTetap: nextOHT,
        templates: currentTemplatesList,
        activeProductId: tplId,
      };

      setConfig(targetConfig);
      setBahanMentah(nextBahan);
      setBuruhLangsung(nextBuruh);
      setOverheadBerubah(nextOHB);
      setOverheadTetap(nextOHT);

      saveStateToLocalStorage(
        targetConfig,
        nextBahan,
        nextBuruh,
        nextOHB,
        nextOHT,
        currentTemplatesList,
        tplId,
        true
      );
    }
  };

  const handleActivateProduct = (tplId: string) => {
    handleActivateProductInList(tplId, latestStateRef.current.templates);
    setActiveTab("dashboard");
  };

  const handleAddProduct = (newTemplate: TemplatPerniagaan) => {
    const updated = [...latestStateRef.current.templates, newTemplate];
    setTemplates(updated);
    handleActivateProductInList(newTemplate.id, updated);
    setSuccessBanner({
      title: systemLang === "en" ? "Product Created Successfully" : "Produk Berjaya Ditambah",
      message: systemLang === "en"
        ? `"${newTemplate.namaProduk}" is now active and ready for standard recipe costing.`
        : `"${newTemplate.namaProduk}" kini aktif dan sedia untuk penetapan resipi kos piawai.`,
      nextActionLabel: systemLang === "en" ? "Configure Standard Sheet" : "Tetapkan Kos Piawai",
      onNextAction: () => {
        setSuccessBanner(null);
        setActiveTab("standard");
      }
    });
  };

  const handleDeleteProduct = (tplId: string) => {
    if (userRole !== "admin" && userRole !== "developer" && !roleDef.canEditSettings) {
      showToast(systemLang === "en" 
        ? "Only System Administrator is allowed to delete product items!" 
        : "Hanya Pentadbir Sistem yang dibenarkan memadam menu produk!", "error");
      return;
    }
    const snap = latestStateRef.current;
    const tplToDelete = snap.templates.find(t => t.id === tplId);
    const updated = snap.templates.filter(t => t.id !== tplId);

    if (updated.length > 0) {
      setTemplates(updated);
      if (snap.activeProductId === tplId) {
        const nextTpl = updated[0];
        latestStateRef.current = {
          config: nextTpl.konfigurasi,
          bahanMentah: nextTpl.bahanMentah,
          buruhLangsung: nextTpl.buruhLangsung,
          overheadBerubah: nextTpl.overheadBerubah,
          overheadTetap: nextTpl.overheadTetap,
          templates: updated,
          activeProductId: nextTpl.id,
        };
        setActiveProductId(nextTpl.id);
        setConfig(nextTpl.konfigurasi);
        setBahanMentah(nextTpl.bahanMentah);
        setBuruhLangsung(nextTpl.buruhLangsung);
        setOverheadBerubah(nextTpl.overheadBerubah);
        setOverheadTetap(nextTpl.overheadTetap);
        saveStateToLocalStorage(
          nextTpl.konfigurasi,
          nextTpl.bahanMentah,
          nextTpl.buruhLangsung,
          nextTpl.overheadBerubah,
          nextTpl.overheadTetap,
          updated,
          nextTpl.id,
          true
        );
      } else {
        latestStateRef.current = { ...snap, templates: updated };
        saveStateToLocalStorage(
          snap.config,
          snap.bahanMentah,
          snap.buruhLangsung,
          snap.overheadBerubah,
          snap.overheadTetap,
          updated,
          snap.activeProductId,
          true
        );
      }
      showToast(
        systemLang === "en" 
          ? `Product menu "${tplToDelete?.namaProduk || ''}" successfully deleted!` 
          : `Menu "${tplToDelete?.namaProduk || ''}" berjaya dipadamkan!`, 
        "success"
      );
    } else {
      // If user deletes the last remaining menu, initialize a clean slate menu for their company
      const compName = snap.config.namaSyarikat || "PERNIAGAAN SAYA";
      const freshTemplate: TemplatPerniagaan = {
        id: `product-${Date.now()}`,
        namaPerniagaan: compName,
        namaProduk: systemLang === "en" ? "New Product Menu" : "Menu Produk Baharu",
        namaSyarikat: compName,
        konfigurasi: {
          ...snap.config,
          namaProduk: systemLang === "en" ? "New Product Menu" : "Menu Produk Baharu",
        },
        bahanMentah: [],
        buruhLangsung: [],
        overheadBerubah: [],
        overheadTetap: [],
      };
      const newUpdated = [freshTemplate];
      latestStateRef.current = {
        config: freshTemplate.konfigurasi,
        bahanMentah: [],
        buruhLangsung: [],
        overheadBerubah: [],
        overheadTetap: [],
        templates: newUpdated,
        activeProductId: freshTemplate.id,
      };
      setTemplates(newUpdated);
      setActiveProductId(freshTemplate.id);
      setConfig(freshTemplate.konfigurasi);
      setBahanMentah([]);
      setBuruhLangsung([]);
      setOverheadBerubah([]);
      setOverheadTetap([]);
      saveStateToLocalStorage(
        freshTemplate.konfigurasi,
        [],
        [],
        [],
        [],
        newUpdated,
        freshTemplate.id,
        true
      );
      showToast(
        systemLang === "en" 
          ? `Product menu deleted. Fresh blank menu initialized!` 
          : `Menu dipadamkan. Menu baharu bersih telah disediakan!`, 
        "success"
      );
    }
  };

  const handleAddNewProduct = (name: string) => {
    if (userRole !== "admin" && userRole !== "developer" && !roleDef.canEditSettings) {
      showToast(systemLang === "en"
        ? "Only System Administrator is allowed to add new product items!"
        : "Hanya Pentadbir Sistem yang dibenarkan menambah menu produk baharu!", "error");
      return;
    }
    if (!name.trim()) return;

    const snap = latestStateRef.current;
    const newId = `product-${Date.now()}`;
    const refTpl = snap.templates.find(t => t.id === snap.activeProductId) || snap.templates[0];
    
    let copiedBahan: BahanMentah[] = [];
    let copiedBuruh: BuruhLangsung[] = [];
    let copiedOHB: OverheadBerubah[] = [];
    let copiedOHT: OverheadTetap[] = [];

    if (refTpl) {
      copiedBahan = refTpl.bahanMentah.map((item, idx) => ({
        ...item,
        id: `bm-c-${Date.now()}-${idx}`,
        sebenarKuantitiJumlah: 0,
        sebenarHargaPerUnit: item.stdHargaPerUnit,
      }));
      copiedBuruh = refTpl.buruhLangsung.map((item, idx) => ({
        ...item,
        id: `bl-c-${Date.now()}-${idx}`,
        sebenarJamJumlah: 0,
        sebenarKadarPerJam: item.stdKadarPerJam,
      }));
      copiedOHB = refTpl.overheadBerubah.map((item, idx) => ({
        ...item,
        id: `ob-c-${Date.now()}-${idx}`,
        sebenarKosJumlah: 0,
      }));
      copiedOHT = refTpl.overheadTetap.map((item, idx) => ({
        ...item,
        id: `ot-c-${Date.now()}-${idx}`,
        sebenarKosJumlah: 0,
      }));
    }

    const newConfig = {
      namaSyarikat: snap.config.namaSyarikat || "SCHOOL ENTERPRISE",
      namaProduk: name.trim(),
      hargaJualanStandard: snap.config.hargaJualanStandard || 4.49,
      hargaJualanSebenar: snap.config.hargaJualanStandard || 4.49,
      sasaranKuantitiStandard: snap.config.sasaranKuantitiStandard || 1000,
      kuantitiSebenarDijual: snap.config.sasaranKuantitiStandard || 1000,
      currency: (snap.config.currency && snap.config.currency !== "$") ? snap.config.currency : "RM",
      usernameLogMasuk: currentUser?.username || snap.config.usernameLogMasuk || "",
      kataLaluanLogMasuk: ""
    };

    const newTemplate: TemplatPerniagaan = {
      id: newId,
      namaPerniagaan: snap.config.namaSyarikat || "SCHOOL ENTERPRISE",
      namaSyarikat: snap.config.namaSyarikat || "SCHOOL ENTERPRISE",
      namaProduk: name.trim(),
      konfigurasi: newConfig,
      bahanMentah: copiedBahan,
      buruhLangsung: copiedBuruh,
      overheadBerubah: copiedOHB,
      overheadTetap: copiedOHT,
    };

    handleAddProduct(newTemplate);
  };

  // Template loaders
  const handleResetToTemplate = (tpl: TemplatPerniagaan) => {
    const snap = latestStateRef.current;
    const currentNamaSyarikat = snap.config.namaSyarikat || "SCHOOL ENTERPRISE";
    const resetConfig = {
      ...tpl.konfigurasi,
      namaSyarikat: currentNamaSyarikat,
      usernameLogMasuk: currentUser?.username || snap.config.usernameLogMasuk || tpl.konfigurasi.usernameLogMasuk,
      kataLaluanLogMasuk: "",
    };
    const nextBahan = [...tpl.bahanMentah];
    const nextBuruh = [...tpl.buruhLangsung];
    const nextOHB = [...tpl.overheadBerubah];
    const nextOHT = [...tpl.overheadTetap];
    setConfig(resetConfig);
    setBahanMentah(nextBahan);
    setBuruhLangsung(nextBuruh);
    setOverheadBerubah(nextOHB);
    setOverheadTetap(nextOHT);
    setActiveTab("dashboard");
    syncActiveStateToTemplates(resetConfig, nextBahan, nextBuruh, nextOHB, nextOHT, snap.templates, snap.activeProductId, true);
  };

  const handleApplySimulation = (updatedConfig: Partial<KonfigurasiSistem>) => {
    const snap = latestStateRef.current;
    const newConfig = { ...snap.config, ...updatedConfig };
    setConfig(newConfig);
    syncActiveStateToTemplates(
      newConfig,
      snap.bahanMentah,
      snap.buruhLangsung,
      snap.overheadBerubah,
      snap.overheadTetap,
      snap.templates,
      snap.activeProductId,
      true
    );
    showToast(
      systemLang === "en"
        ? "Simulation proposal successfully applied to active worksheet!"
        : "Cadangan simulasi berjaya digunakan pada helaian aktif!",
      "success"
    );
  };

  // Perform Calculations
  const stdSummary = kiraRingkasanKosStandard(config, bahanMentah, buruhLangsung, overheadBerubah, overheadTetap);
  const actSummary = kiraRingkasanKosSebenar(config, bahanMentah, buruhLangsung, overheadBerubah, overheadTetap);

  // Safety guard: Restrict developer tab strictly to server-verified developer sessions
  useEffect(() => {
    if (activeTab === "developer" && !isDevSuperuser) {
      setActiveTab("dashboard");
    }
    if (!isDevSuperuser && settingsInitialSubpage && settingsInitialSubpage.startsWith("developer-")) {
      setSettingsInitialSubpage(null);
    }
  }, [activeTab, isDevSuperuser, settingsInitialSubpage]);

  // Centralized logout handler: flush pending Cloud edit first, detach listeners, wipe memory & local session cache (never delete Cloud data)
  const handleLogout = async () => {
    try {
      if (pendingServerSyncRef.current || pendingFirestoreSyncRef.current) {
        flushPendingSyncNow(true);
      }
    } catch {}
    if (companyUnsubRef.current) {
      companyUnsubRef.current();
      companyUnsubRef.current = null;
    }
    dbLoadSeqRef.current += 1;
    autoSaveSeqRef.current += 1;
    if (dbSyncTimerRef.current) {
      clearTimeout(dbSyncTimerRef.current);
      dbSyncTimerRef.current = null;
    }
    if (firestoreSyncTimerRef.current) {
      clearTimeout(firestoreSyncTimerRef.current);
      firestoreSyncTimerRef.current = null;
    }
    if (autoSaveBadgeTimerRef.current) {
      clearTimeout(autoSaveBadgeTimerRef.current);
      autoSaveBadgeTimerRef.current = null;
    }
    pendingServerSyncRef.current = null;
    pendingFirestoreSyncRef.current = null;
    lastFailedSaveRef.current = null;
    lastCommittedDbRef.current = null;
    deletedIdsRef.current = {};
    lastCommittedUpdatedMsRef.current = 0;
    setMigrationCandidate(null);
    setIsInitialCloudLoading(false);
    setCloudSyncError("");
    setLastCloudSavedAt(null);
    setAutoSaveStatus("idle");

    const headersPromise = getAuthFetchHeaders();
    try {
      localStorage.removeItem("pengekosan_current_session");
      localStorage.removeItem("pengekosan_templates");
      localStorage.removeItem("pengekosan_active_product_id");
      localStorage.removeItem("pengekosan_config");
      localStorage.removeItem("pengekosan_bahan");
      localStorage.removeItem("pengekosan_buruh");
      localStorage.removeItem("pengekosan_ohb");
      localStorage.removeItem("pengekosan_oht");
      localStorage.removeItem("pengekosan_active_db_key");
    } catch {}

    // Reset in-memory business state so next user never glimpses previous company data
    const emptyState = createEmptyBusinessDatabase("", "");
    setTemplates(emptyState.templates);
    setActiveProductId(emptyState.activeProductId);
    setConfig(emptyState.config);
    setBahanMentah([]);
    setBuruhLangsung([]);
    setOverheadBerubah([]);
    setOverheadTetap([]);

    headersPromise
      .then((headers) =>
        fetch(apiUrl("/api/auth/logout"), {
          method: "POST",
          credentials: getFetchCredentialsMode(),
          headers,
        })
      )
      .catch(() => {});
    clearServerSessionToken();
    logOut().catch(console.warn);
    setIsLoggedIn(false);
    setCurrentUser(null);
    setUserRole("admin");
    setIsDevSuperuser(false);
    setDevAuthModalOpen(false);
    setSettingsInitialSubpage(null);
    setActiveTab("dashboard");
    setMobileSidebarOpen(false);
  };

  // Return to Login Screen if not authenticated
  if (!isLoggedIn) {
    return (
      <LoginScreen
        namaSyarikat={config.namaSyarikat}
        onLoginSuccess={(user) => {
          setCurrentUser(user);
          const role = (user.role || "staf") as UserRole;
          const isDev = role === "developer" && devEntryEnabled;
          const verifiedRole: UserRole = isDev ? "developer" : (role === "developer" ? "staf" : role);
          setUserRole(verifiedRole);
          setIsDevSuperuser(isDev);
          if (isDev) {
            setActiveTab("developer");
            setSettingsInitialSubpage("developer-console");
          } else {
            setActiveTab("dashboard");
            setSettingsInitialSubpage(null);
          }
          setIsLoggedIn(true);

          try {
            localStorage.setItem(
              "pengekosan_current_session",
              JSON.stringify({
                user: { ...user, role: verifiedRole },
                role: verifiedRole,
                isDev,
              })
            );
          } catch (e) {
            console.warn("[SmartCost DB] Failed to store session:", e);
          }

          loadCompanyDatabase(
            user.companyName || config.namaSyarikat,
            user.username,
            user.id,
            user.dbKey,
            isDev
          );
        }}
        defaultUsername=""
        defaultPassword=""
        systemLang={systemLang}
        onLanguageChange={handleSetLanguage}
      />
    );
  }

  const roleDef = getLocalizedRoleDef(userRole, roleDefs[userRole] || ROLE_DEFINITIONS.admin, systemLang);

  // Group navigation into 4 clean SME-friendly categories
  const navigationGroups = [
    {
      groupTitle: systemLang === "en" ? "Main" : "Utama",
      items: [
        { id: "dashboard", label: t.nav.dashboard, icon: LayoutDashboard },
        { id: "standard", label: t.nav.standard, icon: Coins },
        { id: "sebenar", label: t.nav.sebenar, icon: TrendingUp },
      ],
    },
    {
      groupTitle: systemLang === "en" ? "Analysis" : "Analisis",
      items: [
        { id: "varians", label: t.nav.varians, icon: Flame },
        { id: "bep", label: t.nav.bep, icon: Scale },
        { id: "chart", label: t.nav.chart, icon: LineChart },
        { id: "procurement", label: t.nav.procurement, icon: Store },
      ],
    },
    {
      groupTitle: systemLang === "en" ? "Reports & Help" : "Laporan & Bantuan",
      items: [
        { id: "statement", label: t.nav.statement, icon: FileText },
        { id: "mrcost", label: t.nav.mrcost, icon: Bot },
      ],
    },
    {
      groupTitle: systemLang === "en" ? "System" : "Sistem & Tetapan",
      items: [
        { id: "settings", label: t.nav.settings, icon: Settings },
      ],
    },
  ];

  const allNavigationItems = navigationGroups.flatMap((g) => g.items);
  const navigationItems = allNavigationItems.filter((item) => roleDef.allowedTabs.includes(item.id));
  const isTabAllowed =
    activeTab === "developer"
      ? isDevSuperuser
      : (roleDef.allowedTabs.includes(activeTab) || userRole === "admin" || isDevSuperuser);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0b1528] text-slate-800 dark:text-slate-100 flex flex-col lg:flex-row relative transition-colors duration-200">
      
      {/* STATE 04: NO INTERNET BANNER */}
      {isOffline && (
        <div className="fixed top-0 left-0 right-0 z-50">
          <NoInternetBanner onRetry={checkConnection} lang={systemLang} />
        </div>
      )}
      
      {/* 1. SIDEBAR DESKTOP */}
      <aside className="hidden lg:flex print:hidden flex-col w-64 xl:w-72 h-dvh max-h-dvh sticky top-0 bg-[#061830] text-white shrink-0 shadow-2xl border-r border-blue-950/60 overflow-hidden z-30">
        {/* Company Logo & Brand Header */}
        <div className="shrink-0 p-5 xl:p-6 border-b border-white/10 relative z-10 flex items-center gap-3 bg-black/15">
          {hasValidBrandLogo ? (
            <div className="w-10 h-10 bg-white rounded-[10px] flex items-center justify-center border border-sky-300/30 p-0.5 shrink-0 overflow-hidden shadow-2xs">
              <img
                src={brandLogoUrl}
                alt={config.namaSyarikat || t.nav.systemTitle}
                className="w-full h-full object-contain rounded-[8px]"
                onError={() => setBrandLogoFailed(true)}
              />
            </div>
          ) : (
            <div className="w-10 h-10 bg-sky-500/20 rounded-[10px] flex items-center justify-center border border-sky-300/30 shrink-0">
              <Soup className="w-5 h-5 text-sky-300" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="font-bold text-xs tracking-wide text-sky-300">
              {t.nav.systemTitle}
            </h1>
            <p className="font-bold text-sm tracking-tight text-white truncate">
              {config.namaSyarikat || t.app.defaultCompany}
            </p>
            <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-sky-200/90">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block animate-pulse"></span>
              <span className="truncate">{t.nav.isolatedDb}</span>
            </div>
          </div>
        </div>

        {/* Grouped Navigation Items */}
        <nav className="flex-1 min-h-0 px-3.5 py-4 space-y-4 relative z-10 overflow-y-auto overscroll-contain touch-pan-y">
          {navigationGroups.map((group) => {
            const visibleItems = group.items.filter((item) => roleDef.allowedTabs.includes(item.id));
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.groupTitle} className="space-y-1">
                <p className="px-3 text-[11px] font-semibold text-sky-300/60 tracking-wide">
                  {group.groupTitle}
                </p>
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      id={`tab-${item.id}`}
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-[10px] text-xs font-medium transition-all duration-150 focus:outline-hidden group cursor-pointer min-h-[44px] ${
                        isActive 
                          ? "bg-white/15 text-white border-l-4 border-sky-400 font-bold shadow-xs" 
                          : "text-blue-100/80 hover:bg-white/5 hover:text-white"
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 transition-transform duration-200 ${isActive ? 'text-sky-300' : 'text-blue-300/70'}`} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/* User Profile & Logout Bottom Footer */}
        <div className="shrink-0 p-4 border-t border-white/10 relative z-10 space-y-2.5 bg-black/15">
          {currentUser && (
            <div className="p-3 bg-white/5 rounded-[10px] border border-white/10 space-y-2.5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-[8px] bg-sky-400/20 text-sky-200 flex items-center justify-center font-bold text-xs shrink-0 border border-sky-300/30">
                  {currentUser.fullName ? currentUser.fullName.charAt(0).toUpperCase() : "U"}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-white text-xs truncate leading-tight">{currentUser.fullName}</p>
                  <p className="text-[10px] text-sky-300/80 truncate">@{currentUser.username}</p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-white/10">
                <span className={`px-2 py-0.5 rounded-[6px] text-[10px] font-medium border ${roleDef.badgeColor}`}>
                  {roleDef.title}
                </span>
                <button
                  type="button"
                  onClick={() => setAccessMatrixModalOpen(true)}
                  className="p-1 hover:bg-white/15 text-sky-300 rounded-[6px] transition-colors cursor-pointer"
                  title={systemLang === "en" ? "View Role-Based Access Control Matrix" : "Lihat Matriks Kawalan Akses Mengikut Peranan"}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-rose-200 hover:text-white hover:bg-rose-900/30 rounded-[10px] border border-rose-900/30 transition-all cursor-pointer min-h-[44px]"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t.nav.logout}
          </button>
        </div>
      </aside>

      {/* 2. MOBILE HEADER & SIDEBAR OVERLAY */}
      <div className="lg:hidden print:hidden w-full sticky top-0 left-0 bg-[#061830] text-white p-3 flex items-center justify-between shadow-md z-40 border-b border-white/10">
        <div className="flex items-center gap-2.5 min-w-0 flex-1 mr-2">
          {hasValidBrandLogo ? (
            <div className="w-8 h-8 bg-white rounded-[8px] flex items-center justify-center border border-sky-300/30 p-0.5 shrink-0 overflow-hidden">
              <img
                src={brandLogoUrl}
                alt={config.namaSyarikat || "SmartCost"}
                className="w-full h-full object-contain rounded-[6px]"
                onError={() => setBrandLogoFailed(true)}
              />
            </div>
          ) : (
            <Soup className="w-5 h-5 text-sky-300 shrink-0" />
          )}
          <div className="min-w-0 flex-1">
            <h1 className="font-bold text-xs text-white truncate leading-tight">
              {config.namaSyarikat || "SmartCost"}
            </h1>
            <div className="relative mt-0.5 max-w-[200px]">
              <select
                id="mobile-product-switcher"
                value={activeProductId}
                onChange={(e) => handleActivateProductInList(e.target.value, templates)}
                className="w-full bg-white/10 text-white text-xs font-medium rounded-[6px] px-2 py-1 pr-6 border border-white/20 truncate focus:outline-none cursor-pointer appearance-none"
                aria-label={t.app.selectProduct}
              >
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id} className="bg-[#061830] text-white">
                    {tpl.namaProduk}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-sky-300 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen((prev) => !prev)}
            className="p-2 rounded-[10px] hover:bg-white/10 text-white min-h-[44px] min-w-[44px] flex items-center justify-center transition-colors cursor-pointer"
            aria-label={mobileSidebarOpen ? t.common.close : t.app.openMenu}
            aria-expanded={mobileSidebarOpen}
            aria-controls="mobile-navigation-drawer"
          >
            {mobileSidebarOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {/* Mobile Sidebar overlay menu: portaled as independent fixed sibling layers for Android WebView reliability */}
      {mobileSidebarOpen && typeof document !== "undefined" && createPortal(
        <>
          <div
            className="lg:hidden print:hidden smartcost-mobile-backdrop"
            aria-hidden="true"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside
            id="mobile-navigation-drawer"
            role="dialog"
            aria-modal="true"
            aria-label={t.nav.menuSystem}
            className="lg:hidden print:hidden smartcost-mobile-drawer"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Fixed Top Header */}
            <div className="smartcost-mobile-drawer-header flex items-center justify-between border-b border-white/10 bg-black/15">
              <div className="flex items-center gap-2 min-w-0">
                {hasValidBrandLogo ? (
                  <div className="w-8 h-8 bg-white rounded-[8px] flex items-center justify-center border border-sky-300/30 p-0.5 shrink-0 overflow-hidden">
                    <img
                      src={brandLogoUrl}
                      alt={config.namaSyarikat || t.nav.menuSystem}
                      className="w-full h-full object-contain rounded-[6px]"
                      onError={() => setBrandLogoFailed(true)}
                    />
                  </div>
                ) : (
                  <Soup className="w-5 h-5 text-sky-300 shrink-0" />
                )}
                <span className="font-bold text-sm text-white truncate">
                  {t.nav.menuSystem}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(false)}
                className="text-white p-2 hover:bg-white/10 rounded-[10px] min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer shrink-0"
                aria-label={t.common.close}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Middle Area (Navigation + Tetapan Pantas) */}
            <div className="smartcost-mobile-drawer-scroll px-4 py-3 space-y-4">
              <nav className="space-y-4">
                {navigationGroups.map((group) => {
                  const visibleItems = group.items.filter((item) => roleDef.allowedTabs.includes(item.id));
                  if (visibleItems.length === 0) return null;
                  return (
                    <div key={group.groupTitle} className="space-y-1">
                      <p className="px-3 text-[11px] font-semibold text-sky-300/60 tracking-wide">
                        {group.groupTitle}
                      </p>
                      {visibleItems.map((item) => {
                        const Icon = item.icon;
                        const isActive = activeTab === item.id;
                        return (
                          <button
                            key={item.id}
                            onClick={() => {
                              setActiveTab(item.id);
                              setMobileSidebarOpen(false);
                            }}
                            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-[10px] text-xs font-medium transition-all cursor-pointer min-h-[44px] ${
                              isActive
                                ? "bg-white/15 text-white font-bold border-l-4 border-sky-400"
                                : "text-blue-100 hover:bg-white/5"
                            }`}
                          >
                            <Icon className="w-4 h-4 shrink-0 text-sky-300" />
                            <span className="truncate">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </nav>

              {/* Quick Controls inside scrollable middle panel */}
              <div className="pt-3 border-t border-white/10 space-y-2">
                <p className="text-[10px] font-bold text-sky-300/60 uppercase tracking-wider px-1">
                  {systemLang === "en" ? "Quick Controls" : "Tetapan Pantas"}
                </p>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleTheme()}
                    className="px-2.5 py-2 bg-white/10 hover:bg-white/15 rounded-[10px] text-xs font-medium text-white flex items-center justify-center gap-1.5 min-h-[44px] cursor-pointer"
                  >
                    {theme === "dark" ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-sky-300" />}
                    <span>{theme === "dark" ? t.common.bright : t.common.dark}</span>
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleExportCompanyDb}
                      className="px-2.5 py-2 bg-emerald-600/80 hover:bg-emerald-600 rounded-[10px] text-xs font-medium text-white flex items-center justify-center gap-1.5 min-h-[44px] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>{systemLang === "en" ? "Export" : "Eksport"}</span>
                    </button>
                    {(userRole === "admin" || userRole === "developer" || roleDef.canEditSettings) && (
                      <button
                        type="button"
                        onClick={() => quickJsonImportInputRef.current?.click()}
                        className="px-2.5 py-2 bg-sky-600/80 hover:bg-sky-600 rounded-[10px] text-xs font-medium text-white flex items-center justify-center gap-1.5 min-h-[44px] cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 shrink-0" />
                        <span>{systemLang === "en" ? "Import" : "Import"}</span>
                      </button>
                    )}
                  </div>
                </div>
                {isDevSuperuser ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileSidebarOpen(false);
                      setCompanyDbModalOpen(true);
                    }}
                    className="w-full px-3 py-2 bg-white/10 hover:bg-white/15 rounded-[10px] text-xs font-medium text-white flex items-center justify-between min-h-[44px] cursor-pointer"
                    title={config.namaSyarikat || "School Enterprise"}
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <Database className="w-4 h-4 text-sky-400 shrink-0" />
                      <span className="shrink-0 text-sky-200/80 font-normal">
                        {systemLang === "en" ? "Company:" : "Syarikat:"}
                      </span>
                      <span className="truncate font-semibold">
                        {toTitleCase(config.namaSyarikat || "School Enterprise")}
                      </span>
                    </span>
                    <span className="text-[10px] text-sky-300 font-medium shrink-0 ml-2">
                      {systemLang === "en" ? "Change" : "Tukar"}
                    </span>
                  </button>
                ) : (
                  <div
                    className="w-full px-3 py-2 bg-white/10 rounded-[10px] text-xs font-medium text-white flex items-center min-h-[44px] select-none"
                    title={config.namaSyarikat || "School Enterprise"}
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <Database className="w-4 h-4 text-sky-400 shrink-0" />
                      <span className="shrink-0 text-sky-200/80 font-normal">
                        {systemLang === "en" ? "Company:" : "Syarikat:"}
                      </span>
                      <span className="truncate font-semibold">
                        {toTitleCase(config.namaSyarikat || "School Enterprise")}
                      </span>
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Pinned Fixed Bottom Footer: User Profile & Log Out */}
            <div className="smartcost-mobile-drawer-footer border-t border-white/10 space-y-2.5 bg-black/20">
              {currentUser && (
                <div className="flex items-center gap-2.5 px-3 py-2 bg-white/10 rounded-[10px] border border-white/10">
                  <div className="w-7 h-7 rounded-[6px] bg-sky-400/20 text-sky-200 flex items-center justify-center font-bold text-xs shrink-0 border border-sky-300/30">
                    {currentUser.fullName ? currentUser.fullName.charAt(0).toUpperCase() : "U"}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-white text-xs truncate leading-tight">{currentUser.fullName}</p>
                    <p className="text-[10px] text-sky-300 truncate">@{currentUser.username}</p>
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-rose-200 hover:text-white hover:bg-rose-900/30 rounded-[10px] border border-rose-900/30 transition-all cursor-pointer min-h-[44px]"
              >
                <LogOut className="w-4 h-4" />
                {t.nav.logout}
              </button>
            </div>
          </aside>
        </>,
        document.body
      )}

      {/* 3. MAIN CONTENT BODY */}
      <main className="flex-1 min-w-0 p-3 sm:p-5 lg:p-8 pt-4 sm:pt-6 lg:pt-8 overflow-y-auto overflow-x-hidden max-w-full pb-[calc(env(safe-area-inset-bottom,16px)+5.5rem)] lg:pb-8 print:p-0 print:m-0 print:overflow-visible">
        <div className="max-w-7xl mx-auto space-y-6 sm:space-y-8 print:max-w-none print:space-y-0">
          
          {/* Top Bar: Clean Product Dropdown Selector & Quick Add Button */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3.5 print:hidden">
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="quick-product-switcher" className="text-xs font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                {systemLang === "en" ? "Active Product:" : "Produk Semasa:"}
              </label>
              <div className="relative min-w-[200px] sm:min-w-[260px] max-w-full">
                <select
                  id="quick-product-switcher"
                  value={activeProductId}
                  onChange={(e) => handleActivateProductInList(e.target.value, templates)}
                  className="w-full appearance-none bg-white dark:bg-[#132238] text-slate-800 dark:text-slate-100 font-semibold text-sm rounded-[10px] pl-3.5 pr-9 py-2 border border-slate-300 dark:border-slate-700 shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#0b3c7a] dark:focus:ring-sky-500 cursor-pointer h-10 min-h-[40px]"
                  aria-label={systemLang === "en" ? "Select Product" : "Pilih Produk"}
                >
                  {templates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.namaProduk}
                    </option>
                  ))}
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3 text-slate-500 dark:text-slate-400">
                  <ChevronDown className="w-4 h-4 shrink-0" />
                </div>
              </div>

              {autoSaveStatus !== "idle" && (
                <div
                  id="auto-save-status-badge"
                  aria-live="polite"
                  title={cloudSyncError || (lastCloudSavedAt ? `${systemLang === "en" ? "Last saved" : "Terakhir disimpan"}: ${new Date(lastCloudSavedAt).toLocaleTimeString()}` : "")}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-all ${
                    autoSaveStatus === "saving" || autoSaveStatus === "loading_cloud"
                      ? "bg-slate-100 dark:bg-[#182a44] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                      : autoSaveStatus === "offline_pending"
                        ? "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/60"
                        : autoSaveStatus === "error"
                          ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200/80 dark:border-rose-800/60"
                          : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/60"
                  }`}
                >
                  {autoSaveStatus === "loading_cloud" ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                      <span>{systemLang === "en" ? "Loading Cloud..." : "Memuatkan Cloud..."}</span>
                    </>
                  ) : autoSaveStatus === "saving" ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                      <span>{systemLang === "en" ? "Saving to Cloud..." : "Menyimpan ke Cloud..."}</span>
                    </>
                  ) : autoSaveStatus === "offline_pending" ? (
                    <>
                      <CloudOff className="w-3 h-3 shrink-0" />
                      <span>{systemLang === "en" ? "Offline (Queued)" : "Menunggu sambungan"}</span>
                    </>
                  ) : autoSaveStatus === "error" ? (
                    <>
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      <span>{systemLang === "en" ? "Save failed" : "Gagal simpan ke Cloud"}</span>
                      <button
                        type="button"
                        onClick={handleRetryCloudSave}
                        className="ml-1 inline-flex items-center gap-0.5 underline font-semibold hover:opacity-80 cursor-pointer"
                      >
                        <RefreshCw className="w-2.5 h-2.5" />
                        <span>{systemLang === "en" ? "Retry" : "Cuba Semula"}</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <Cloud className="w-3 h-3 shrink-0" />
                      <span>{systemLang === "en" ? "Saved to Cloud" : "Tersimpan di Cloud"}</span>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Right side controls: theme & database pills for desktop */}
            <input
              ref={quickJsonImportInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleQuickJsonFileChange}
            />
            <div className="hidden sm:flex items-center gap-2">
              <button
                type="button"
                id="quick-theme-toggle-btn"
                onClick={() => handleToggleTheme()}
                className="px-3 py-2 bg-white dark:bg-[#182a44] hover:bg-slate-100 dark:hover:bg-[#1f3554] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-[10px] text-xs font-semibold flex items-center gap-1.5 transition-all shadow-2xs hover:shadow-xs cursor-pointer min-h-[40px]"
                title={theme === "dark" ? t.app.switchToLight : t.app.switchToDark}
                aria-label={t.app.toggleTheme}
              >
                {theme === "dark" ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    <span>{t.common.bright}</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-indigo-600" />
                    <span>{t.common.dark}</span>
                  </>
                )}
              </button>

              {isDevSuperuser ? (
                <button
                  type="button"
                  onClick={() => setCompanyDbModalOpen(true)}
                  className="px-3.5 py-2 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white rounded-[10px] text-xs font-semibold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer whitespace-nowrap border border-slate-800 dark:border-slate-700 min-h-[40px] max-w-[200px] sm:max-w-[240px]"
                  title={config.namaSyarikat || "School Enterprise"}
                >
                  <Database className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="shrink-0 text-slate-300 font-normal">
                    {systemLang === "en" ? "Company:" : "Syarikat:"}
                  </span>
                  <span className="truncate">
                    {toTitleCase(config.namaSyarikat || "School Enterprise")}
                  </span>
                </button>
              ) : (
                <div
                  className="px-3.5 py-2 bg-slate-900 dark:bg-slate-800 text-white rounded-[10px] text-xs font-semibold flex items-center gap-1.5 shadow-xs whitespace-nowrap border border-slate-800 dark:border-slate-700 min-h-[40px] max-w-[200px] sm:max-w-[240px] select-none"
                  title={config.namaSyarikat || "School Enterprise"}
                >
                  <Database className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="shrink-0 text-slate-300 font-normal">
                    {systemLang === "en" ? "Company:" : "Syarikat:"}
                  </span>
                  <span className="truncate">
                    {toTitleCase(config.namaSyarikat || "School Enterprise")}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* STATE 05: SLOW NETWORK NOTICE */}
          {isSlowNetwork && (
            <SlowNetworkNotice
              progress={networkProgress}
              operationLabel={slowOperationLabel}
              lang={systemLang}
              onUseOffline={() => {
                dismissSlowNetwork();
                showToast(
                  systemLang === "en" ? "Switched to fast local cache mode." : "Beralih ke mod pantas storan cache tempatan.",
                  "info"
                );
              }}
            />
          )}

          {/* STATE 10: SUCCESS BANNER */}
          {successBanner && (
            <SuccessBanner
              title={successBanner.title}
              message={successBanner.message}
              actionLabel={successBanner.nextActionLabel}
              onAction={successBanner.onNextAction}
              onDismiss={() => setSuccessBanner(null)}
            />
          )}

          {/* CLOUD LOADING INDICATOR (blocks stale local cache from appearing official before Cloud responds) */}
          {isInitialCloudLoading && (
            <div className="flex items-center gap-3 px-4 py-3 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 text-xs font-medium print:hidden">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>
                {systemLang === "en"
                  ? "Loading latest company data from Cloud..."
                  : "Memuatkan data terkini dari Cloud..."}
              </span>
            </div>
          )}

          {/* ONE-TIME SAFE MANUAL MIGRATION BANNER (never auto-overwrites Cloud) */}
          {migrationCandidate && !isInitialCloudLoading && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-xs print:hidden">
              <div className="space-y-0.5">
                <p className="font-bold">
                  {migrationCandidate.comparison.cloudMissing
                    ? (systemLang === "en" ? "Local Data Detected (Cloud Empty)" : "Data Tempatan Dikesan (Cloud Kosong)")
                    : (systemLang === "en" ? "Newer Local Data Detected" : "Data Tempatan Lebih Baharu Dikesan")}
                </p>
                <p className="opacity-90">
                  {systemLang === "en"
                    ? `Local: ${migrationCandidate.comparison.localProductCount} products / ${migrationCandidate.comparison.localItemCount} cost items vs Cloud: ${migrationCandidate.comparison.cloudProductCount} products / ${migrationCandidate.comparison.cloudItemCount} items. Upload manually only if you want to sync this device's data to Cloud.`
                    : `Tempatan: ${migrationCandidate.comparison.localProductCount} produk / ${migrationCandidate.comparison.localItemCount} item kos berbanding Cloud: ${migrationCandidate.comparison.cloudProductCount} produk / ${migrationCandidate.comparison.cloudItemCount} item. Muat naik secara manual hanya jika anda mahu menyelaraskan data peranti ini ke Cloud.`}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isMigratingToCloud}
                  onClick={handleConfirmManualMigration}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isMigratingToCloud
                    ? (systemLang === "en" ? "Uploading..." : "Memuat naik...")
                    : (systemLang === "en" ? "Upload to Cloud" : "Banding & Muat Naik ke Cloud")}
                </button>
                <button
                  type="button"
                  disabled={isMigratingToCloud}
                  onClick={() => setMigrationCandidate(null)}
                  className="px-3 py-1.5 rounded-lg border border-amber-400 dark:border-amber-700 font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer"
                >
                  {systemLang === "en" ? "Dismiss" : "Abaikan"}
                </button>
              </div>
            </div>
          )}

          {/* Main Content Router with Smooth View Transition & UI States */}
          {isProductSwitching || (isInitialCloudLoading && !isDevSuperuser) ? (
            <div className="py-4">
              <SkeletonLoader
                type={activeTab === "standard" || activeTab === "sebenar" ? "table" : "dashboard"}
                count={activeTab === "dashboard" ? 3 : 1}
              />
            </div>
          ) : !isTabAllowed ? (
            <div className="py-6">
              <PermissionDenied
                roleName={roleDef.title}
                requiredPermission={activeTab}
                lang={systemLang}
                onGoBack={() => setActiveTab("dashboard")}
              />
            </div>
          ) : (
            <div key={activeTab} className="animate-fadeIn space-y-8">
            {activeTab === "dashboard" && (
              <DashboardOverview
                config={config}
                stdSummary={stdSummary}
                actSummary={actSummary}
                onNavigate={(tab, focusElementId) => {
                  setActiveTab(tab);
                  if (focusElementId) {
                    window.setTimeout(() => {
                      const el = document.getElementById(focusElementId);
                      if (el) {
                        el.scrollIntoView({ behavior: "smooth", block: "center" });
                        if (typeof (el as HTMLElement).focus === "function") {
                          (el as HTMLElement).focus();
                        }
                      }
                    }, 120);
                  }
                }}
                systemLang={systemLang}
                bahanMentah={bahanMentah}
                buruhLangsung={buruhLangsung}
                overheadBerubah={overheadBerubah}
                overheadTetap={overheadTetap}
                onApplySimulation={handleApplySimulation}
              />
            )}

            {activeTab === "standard" && (
              <StandardSheet
                config={config}
                bahanMentah={bahanMentah}
                buruhLangsung={buruhLangsung}
                overheadBerubah={overheadBerubah}
                overheadTetap={overheadTetap}
                onUpdateBahanMentah={handleUpdateBahanMentah}
                onUpdateBuruhLangsung={handleUpdateBuruhLangsung}
                onUpdateOverheadBerubah={handleUpdateOverheadBerubah}
                onUpdateOverheadTetap={handleUpdateOverheadTetap}
                onUpdateSalesConfig={handleUpdateSalesConfig}
                onUpdateBatchSize={handleUpdateBatchSize}
                userRole={userRole}
                systemLang={systemLang}
                onApplySimulation={handleApplySimulation}
              />
            )}

            {activeTab === "sebenar" && (
              <ActualSheet
                config={config}
                bahanMentah={bahanMentah}
                buruhLangsung={buruhLangsung}
                overheadBerubah={overheadBerubah}
                overheadTetap={overheadTetap}
                onUpdateBahanMentah={handleUpdateBahanMentah}
                onUpdateBuruhLangsung={handleUpdateBuruhLangsung}
                onUpdateOverheadBerubah={handleUpdateOverheadBerubah}
                onUpdateOverheadTetap={handleUpdateOverheadTetap}
                onUpdateSalesConfig={handleUpdateSalesConfig}
                userRole={userRole}
                systemLang={systemLang}
              />
            )}

            {activeTab === "varians" && (
              <VarianceSheet
                config={config}
                bahanMentah={bahanMentah}
                buruhLangsung={buruhLangsung}
                overheadBerubah={overheadBerubah}
                overheadTetap={overheadTetap}
                systemLang={systemLang}
              />
            )}

            {activeTab === "bep" && (
              <BepSheet
                config={config}
                stdSummary={stdSummary}
                actSummary={actSummary}
                systemLang={systemLang}
              />
            )}

            {activeTab === "chart" && (
              <BepChart
                config={config}
                stdSummary={stdSummary}
                actSummary={actSummary}
                systemLang={systemLang}
              />
            )}

            {activeTab === "procurement" && (
              <ProcurementSheet
                config={config}
                bahanMentah={bahanMentah}
                onUpdateBahanMentah={handleUpdateBahanMentah}
                onUpdateStoreComparison={handleUpdateStoreComparison}
                readOnly={!roleDef.canEditDailyData && userRole !== "admin" && !isDevSuperuser}
                systemLang={systemLang}
              />
            )}

            {activeTab === "statement" && (
              <StatementSheet
                config={config}
                bahanMentah={bahanMentah}
                buruhLangsung={buruhLangsung}
                overheadBerubah={overheadBerubah}
                overheadTetap={overheadTetap}
                stdSummary={stdSummary}
                actSummary={actSummary}
                templates={templates}
                systemLang={systemLang}
              />
            )}

            {activeTab === "mrcost" && (
              <MrCostSheet
                databaseId={activeLoadedDbKey}
                config={config}
                bahanMentah={bahanMentah}
                buruhLangsung={buruhLangsung}
                overheadBerubah={overheadBerubah}
                overheadTetap={overheadTetap}
                stdSummary={stdSummary}
                actSummary={actSummary}
                templates={templates}
                systemLang={systemLang}
                userRole={userRole}
                currentUser={currentUser}
                onApplySimulation={handleApplySimulation}
              />
            )}

            {(activeTab === "settings" || (activeTab === "developer" && isDevSuperuser)) && (
              <SettingsSheet
                config={config}
                templates={templates}
                activeProductId={activeProductId}
                theme={theme}
                onThemeChange={handleToggleTheme}
                onUpdateConfig={handleUpdateConfig}
                onResetToTemplate={handleResetToTemplate}
                onDeleteProduct={handleDeleteProduct}
                onAddProduct={handleAddNewProduct}
                onOpenDatabaseModal={isDevSuperuser ? () => setCompanyDbModalOpen(true) : undefined}
                onOpenAccessMatrixModal={() => setAccessMatrixModalOpen(true)}
                userRole={userRole}
                onSwitchToDeveloper={() => {
                  if (!isDevSuperuser || !devEntryEnabled) return;
                  setUserRole("developer");
                  setSettingsInitialSubpage("developer-console");
                  loadCompanyDatabase("KOTAK PASIR PEMBANGUN", currentUser?.username || "developer", currentUser?.id, DEV_SANDBOX_DB_KEY, true);
                }}
                currentUser={currentUser}
                onLogout={handleLogout}
                onLanguageChange={handleSetLanguage}
                isRealDeveloperSuperuser={isDevSuperuser}
                activeLoadedDbKey={activeLoadedDbKey}
                onUpdateTemplates={(updated) => {
                  const snap = latestStateRef.current;
                  const nextActive = updated.find((tpl) => tpl.id === snap.activeProductId) || updated[0];
                  const nextConfig = nextActive ? { ...nextActive.konfigurasi, kataLaluanLogMasuk: "" } : snap.config;
                  const nextBahan = nextActive ? [...nextActive.bahanMentah] : snap.bahanMentah;
                  const nextBuruh = nextActive ? [...nextActive.buruhLangsung] : snap.buruhLangsung;
                  const nextOHB = nextActive ? [...nextActive.overheadBerubah] : snap.overheadBerubah;
                  const nextOHT = nextActive ? [...nextActive.overheadTetap] : snap.overheadTetap;
                  const nextActiveId = nextActive?.id || snap.activeProductId;

                  latestStateRef.current = {
                    config: nextConfig,
                    bahanMentah: nextBahan,
                    buruhLangsung: nextBuruh,
                    overheadBerubah: nextOHB,
                    overheadTetap: nextOHT,
                    templates: updated,
                    activeProductId: nextActiveId,
                  };
                  setTemplates(updated);
                  if (nextActive) {
                    setActiveProductId(nextActiveId);
                    setConfig(nextConfig);
                    setBahanMentah(nextBahan);
                    setBuruhLangsung(nextBuruh);
                    setOverheadBerubah(nextOHB);
                    setOverheadTetap(nextOHT);
                  }
                  saveStateToLocalStorage(
                    nextConfig,
                    nextBahan,
                    nextBuruh,
                    nextOHB,
                    nextOHT,
                    updated,
                    nextActiveId,
                    true
                  ).catch(() => {});
                  showToast(
                    systemLang === "en"
                      ? "Templates successfully restored from backup!"
                      : "Templat produk berjaya dipulihkan dari sandaran data!",
                    "success"
                  );
                }}
                onSwitchRole={(newRole) => {
                  if (newRole === "developer" && !isDevSuperuser) return;
                  setUserRole(newRole);
                }}
                onCredentialsUpdated={(updatedUser) => {
                  const snap = latestStateRef.current;
                  const nextUsername = updatedUser.username || currentUser?.username || snap.config.usernameLogMasuk;
                  const mergedUser = currentUser
                    ? { ...currentUser, ...updatedUser, username: nextUsername }
                    : updatedUser;
                  setCurrentUser(mergedUser as any);
                  const nextConfig: KonfigurasiSistem = {
                    ...snap.config,
                    usernameLogMasuk: nextUsername,
                    kataLaluanLogMasuk: "",
                  };
                  const nextTemplates = snap.templates.map((tpl) => ({
                    ...tpl,
                    konfigurasi: {
                      ...tpl.konfigurasi,
                      usernameLogMasuk: nextUsername,
                      kataLaluanLogMasuk: "",
                    },
                  }));
                  latestStateRef.current = {
                    ...snap,
                    config: nextConfig,
                    templates: nextTemplates,
                  };
                  setConfig(nextConfig);
                  setTemplates(nextTemplates);
                  saveStateToLocalStorage(
                    nextConfig,
                    snap.bahanMentah,
                    snap.buruhLangsung,
                    snap.overheadBerubah,
                    snap.overheadTetap,
                    nextTemplates,
                    snap.activeProductId,
                    true
                  );
                  try {
                    const rawSess = localStorage.getItem("pengekosan_current_session");
                    if (rawSess) {
                      const parsed = JSON.parse(rawSess);
                      localStorage.setItem(
                        "pengekosan_current_session",
                        JSON.stringify({
                          ...parsed,
                          user: { ...(parsed.user || {}), ...mergedUser, username: nextUsername },
                        })
                      );
                    }
                    const rawUsers = localStorage.getItem("pengekosan_registered_users");
                    if (rawUsers) {
                      const arr = JSON.parse(rawUsers);
                      if (Array.isArray(arr)) {
                        const nextArr = arr.map((u: any) =>
                          u.id === mergedUser.id ? { ...u, username: nextUsername } : u
                        );
                        localStorage.setItem("pengekosan_registered_users", JSON.stringify(nextArr));
                      }
                    }
                  } catch {}
                }}
                onDatabaseDeleted={handleDatabaseDeleted}
                onExportCompanyDb={handleExportCompanyDb}
                onImportCompanyDb={handleImportCompanyDb}
                systemLang={systemLang}
                initialSubpage={activeTab === "developer" ? "developer-console" : settingsInitialSubpage}
              />
            )}
          </div>
          )}

        </div>
      </main>

      {/* Modal Pengurusan Database Syarikat Terasing (Strictly Verified Developer Only) */}
      <CompanyDatabaseModal
        isOpen={companyDbModalOpen}
        onClose={() => setCompanyDbModalOpen(false)}
        currentCompanyName={config.namaSyarikat}
        onSwitchCompanyDb={(compName, dbKey) => {
          if (!isDevSuperuser) return;
          loadCompanyDatabase(compName, undefined, undefined, dbKey, true);
        }}
        onExportCompanyDb={handleExportCompanyDb}
        onImportCompanyDb={(dbFile) => {
          if (!isDevSuperuser) return;
          handleImportCompanyDb(dbFile);
        }}
        userRole={userRole}
        isVerifiedDeveloper={isDevSuperuser}
        onCloneToSandbox={isDevSuperuser ? handleCloneToDevSandbox : undefined}
        onReturnToSandbox={isDevSuperuser ? handleReturnToDevSandbox : undefined}
        onDatabaseDeleted={isDevSuperuser ? handleDatabaseDeleted : undefined}
        activeLoadedDbKey={activeLoadedDbKey}
        systemLang={systemLang}
        currentUserEmail={currentUser?.email}
        currentUsername={currentUser?.username}
      />

      {/* Modal Matriks Hak Akses System (RBAC) */}
      <AccessMatrixModal
        isOpen={accessMatrixModalOpen}
        onClose={() => setAccessMatrixModalOpen(false)}
        currentUserRole={userRole}
        currentUsername={currentUser?.username || "admin"}
        systemLang={systemLang}
        onRoleChanged={(newRole) => {
          if (newRole === "developer" && !isDevSuperuser) return;
          setUserRole(newRole);
          if (newRole === "developer" && isDevSuperuser) {
            setActiveTab("developer");
            loadCompanyDatabase("KOTAK PASIR PEMBANGUN", currentUser?.username || "developer", currentUser?.id, DEV_SANDBOX_DB_KEY);
          }
          if (currentUser) {
            setCurrentUser({ ...currentUser, role: newRole });
          }
        }}
        onUpdateRoleDefinitions={(newDefs) => {
          setRoleDefs(newDefs);
        }}
      />

      {/* Hidden Developer Authentication Modal (Activated via Alt+D or configured alternative) */}
      <DeveloperAuthModal
        isOpen={devEntryEnabled && devAuthModalOpen}
        onClose={() => setDevAuthModalOpen(false)}
        onSuccess={(devUser) => {
          const normalizedDevUser = {
            ...devUser,
            authProvider: devUser.email ? "google" : "manual",
          };
          setCurrentUser(normalizedDevUser);
          setUserRole("developer");
          setIsDevSuperuser(true);
          setDevAuthModalOpen(false);
          setActiveTab("developer");
          setSettingsInitialSubpage("developer-console");
          try {
            localStorage.setItem(
              "pengekosan_current_session",
              JSON.stringify({
                user: normalizedDevUser,
                role: "developer",
                isDev: true,
              })
            );
          } catch {}
          loadCompanyDatabase(
            "KOTAK PASIR PEMBANGUN",
            devUser.username,
            devUser.id,
            DEV_SANDBOX_DB_KEY,
            true
          );
        }}
        lang={systemLang}
        devEntryEnabled={devEntryEnabled}
      />

      {/* In-App Floating Toast Notification (Safe for iframe, positioned above safe area and bottom nav) */}
      {toast && (
        <div className="fixed bottom-[calc(env(safe-area-inset-bottom,16px)+4.5rem)] lg:bottom-6 right-3 sm:right-6 z-[110] max-w-md animate-fadeIn print:hidden">
          <div className={`p-4 rounded-2xl shadow-xl border flex items-start gap-3 backdrop-blur-md ${
            toast.type === "error"
              ? "bg-rose-950/90 border-rose-700/80 text-rose-100"
              : toast.type === "success"
              ? "bg-emerald-950/90 border-emerald-700/80 text-emerald-100"
              : toast.type === "info"
              ? "bg-sky-950/90 border-sky-700/80 text-sky-100"
              : "bg-amber-950/90 border-amber-700/80 text-amber-100"
          }`}>
            <AlertCircle className={`w-5 h-5 shrink-0 mt-0.5 ${
              toast.type === "error" ? "text-rose-400" : toast.type === "success" ? "text-emerald-400" : "text-amber-400"
            }`} />
            <div className="flex-1 text-xs font-medium leading-relaxed">
              {toast.message}
            </div>
            <button
              onClick={() => setToast(null)}
              className="text-white/60 hover:text-white text-xs font-bold p-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* 4. MOBILE BOTTOM NAVIGATION TAB BAR (< 1024px) with Safe Area inset */}
      <nav 
        aria-label={t.app.mobileNav}
        className="lg:hidden print:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0c182b]/95 backdrop-blur-md border-t border-slate-200/90 dark:border-slate-800 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] px-2 pt-1 pb-[max(env(safe-area-inset-bottom,8px),8px)]"
      >
        <div className="grid grid-cols-5 gap-1 max-w-md mx-auto items-center">
          <button
            type="button"
            onClick={() => setActiveTab("dashboard")}
            className={`min-h-[44px] flex flex-col items-center justify-center rounded-xl px-1 py-1 transition-all cursor-pointer ${
              activeTab === "dashboard"
                ? "text-[#0b3c7a] dark:text-sky-400 font-bold"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
            }`}
          >
            <LayoutDashboard className={`w-5 h-5 ${activeTab === "dashboard" ? "scale-110" : ""}`} />
            <span className="text-[10px] tracking-tight mt-0.5 truncate max-w-full">
              {systemLang === "en" ? "Overview" : "Utama"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("standard")}
            className={`min-h-[44px] flex flex-col items-center justify-center rounded-xl px-1 py-1 transition-all cursor-pointer ${
              activeTab === "standard"
                ? "text-[#0b3c7a] dark:text-sky-400 font-bold"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
            }`}
          >
            <Coins className={`w-5 h-5 ${activeTab === "standard" ? "scale-110" : ""}`} />
            <span className="text-[10px] tracking-tight mt-0.5 truncate max-w-full">
              {systemLang === "en" ? "Standard" : "Piawai"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("sebenar")}
            className={`min-h-[44px] flex flex-col items-center justify-center rounded-xl px-1 py-1 transition-all cursor-pointer ${
              activeTab === "sebenar"
                ? "text-[#0b3c7a] dark:text-sky-400 font-bold"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
            }`}
          >
            <TrendingUp className={`w-5 h-5 ${activeTab === "sebenar" ? "scale-110" : ""}`} />
            <span className="text-[10px] tracking-tight mt-0.5 truncate max-w-full">
              {systemLang === "en" ? "Actual" : "Sebenar"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("varians")}
            className={`min-h-[44px] flex flex-col items-center justify-center rounded-xl px-1 py-1 transition-all cursor-pointer ${
              activeTab === "varians"
                ? "text-[#0b3c7a] dark:text-sky-400 font-bold"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
            }`}
          >
            <Flame className={`w-5 h-5 ${activeTab === "varians" ? "scale-110" : ""}`} />
            <span className="text-[10px] tracking-tight mt-0.5 truncate max-w-full">
              {systemLang === "en" ? "Variance" : "Varians"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            aria-expanded={mobileSidebarOpen}
            aria-controls="mobile-navigation-drawer"
            className={`min-h-[44px] flex flex-col items-center justify-center rounded-xl px-1 py-1 transition-all cursor-pointer ${
              !["dashboard", "standard", "sebenar", "varians"].includes(activeTab)
                ? "text-[#0b3c7a] dark:text-sky-400 font-bold"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
            }`}
          >
            <Menu className="w-5 h-5" />
            <span className="text-[10px] tracking-tight mt-0.5 truncate max-w-full">
              {systemLang === "en" ? "Menu" : "Menu"}
            </span>
          </button>
        </div>
      </nav>

      {/* STATE 08: SESSION EXPIRED MODAL (Saves work before prompt, 1-click restore & sign in) */}
      {isSessionExpired && (
        <SessionExpiredModal
          lang={systemLang}
          onReLogin={() => {
            handleRestoreSession();
            setIsLoggedIn(false);
          }}
        />
      )}

    </div>
  );
}
