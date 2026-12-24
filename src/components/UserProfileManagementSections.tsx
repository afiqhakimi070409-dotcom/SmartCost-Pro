/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from "react";
import {
  Users,
  Search,
  Save,
  Shield,
  Lock,
  History,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Calendar,
  Mail,
  AlertTriangle,
  Database,
} from "lucide-react";
import { UserRole } from "../types";
import { Language } from "../utils/i18n";
import { getAuthFetchHeaders } from "../utils/authSessionClient";
import { apiUrl, getFetchCredentialsMode } from "../utils/apiBase";

interface EmployeeRow {
  id: string;
  username: string;
  fullName: string;
  email?: string;
  role: UserRole;
  jobTitle: string;
  companyId: string;
  companyName?: string;
  isActive: boolean;
  updatedAt?: string;
}

interface EmployeeAuditEntry {
  id: string;
  changedAt: string;
  companyId: string;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  targetUserId: string;
  targetName: string;
  targetEmail: string;
  oldRole: string;
  newRole: string;
  oldJobTitle: string;
  newJobTitle: string;
  oldIsActive: boolean;
  newIsActive: boolean;
  summary: string;
}

interface EmailLoginLogEntry {
  id: string;
  companyId: string;
  userId?: string;
  email: string;
  fullName: string;
  jobTitle: string;
  role: string;
  timestamp: string;
  status: "BERJAYA" | "GAGAL";
  method: "manual" | "google" | "developer";
  reason?: string;
  ipMasked: string;
}

interface EmployeeDraft {
  role: UserRole;
  jobTitle: string;
  isActive: boolean;
}

interface UserProfileManagementSectionsProps {
  currentUserId?: string;
  userRole: UserRole;
  companyId?: string;
  lang: Language;
  onSelfUpdated?: (updated: { role?: UserRole; jobTitle?: string }) => void;
}

const JOB_TITLE_OPTIONS: Array<{ role: UserRole; labelMs: string; labelEn: string }> = [
  { role: "admin", labelMs: "Pentadbir Sistem", labelEn: "System Administrator" },
  { role: "pengurus", labelMs: "Pengurus Operasi", labelEn: "Operations Manager" },
  { role: "penyelia", labelMs: "Penyelia Pengeluaran", labelEn: "Production Supervisor" },
  { role: "kerani", labelMs: "Kerani Akaun", labelEn: "Accounts Clerk" },
  { role: "staf", labelMs: "Staf Sistem", labelEn: "System Staff" },
  { role: "auditor", labelMs: "Auditor", labelEn: "Auditor" },
];

function getDefaultTitleForRole(role: string, lang: Language): string {
  const match = JOB_TITLE_OPTIONS.find((opt) => opt.role === role);
  if (match) return lang === "en" ? match.labelEn : match.labelMs;
  if (role === "developer") return lang === "en" ? "System Developer" : "Pembangun Sistem";
  return lang === "en" ? "System Staff" : "Staf Sistem";
}

function formatDateTime(iso: string, lang: Language): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso || "—";
  try {
    return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "ms-MY", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date(ms));
  } catch {
    return iso;
  }
}

export default function UserProfileManagementSections({
  currentUserId,
  userRole,
  companyId,
  lang,
  onSelfUpdated,
}: UserProfileManagementSectionsProps) {
  const isEn = lang === "en";
  const isAdmin = userRole === "admin" || userRole === "developer";

  // Employee management state
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [activeCompanyId, setActiveCompanyId] = useState<string>(companyId || "");
  const [auditLogs, setAuditLogs] = useState<EmployeeAuditEntry[]>([]);
  const [employeeEmailSearch, setEmployeeEmailSearch] = useState("");
  const [drafts, setDrafts] = useState<Record<string, EmployeeDraft>>({});
  const [loadingEmployees, setLoadingEmployees] = useState(false);
  const [employeeError, setEmployeeError] = useState("");
  const [employeeSuccess, setEmployeeSuccess] = useState("");
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [pendingReauth, setPendingReauth] = useState<{ emp: EmployeeRow; draft: EmployeeDraft } | null>(null);
  const [reauthPassword, setReauthPassword] = useState("");

  // Email login access log state
  const [loginLogs, setLoginLogs] = useState<EmailLoginLogEntry[]>([]);
  const [logScope, setLogScope] = useState<"all" | "company" | "self">(isAdmin ? "company" : "self");
  const [logTotal, setLogTotal] = useState(0);
  const [logEmailFilter, setLogEmailFilter] = useState("");
  const [logDateFrom, setLogDateFrom] = useState("");
  const [logDateTo, setLogDateTo] = useState("");
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logError, setLogError] = useState("");

  const fetchEmployees = useCallback(
    async (searchEmail: string) => {
      if (!isAdmin) return;
      setLoadingEmployees(true);
      setEmployeeError("");
      try {
        const params = new URLSearchParams();
        if (searchEmail.trim()) params.set("email", searchEmail.trim());
        if (companyId) params.set("companyId", companyId);
        const headers = await getAuthFetchHeaders();
        const resp = await fetch(apiUrl(`/api/admin/employees?${params.toString()}`), {
          credentials: getFetchCredentialsMode(),
          headers,
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          setEmployeeError(
            data?.error ||
              (isEn ? "Failed to load company employees." : "Gagal memuatkan senarai pekerja syarikat.")
          );
          setEmployees([]);
          return;
        }
        const rows: EmployeeRow[] = Array.isArray(data?.employees) ? data.employees : [];
        setActiveCompanyId(data?.companyId || companyId || "");
        setEmployees(rows);
        setAuditLogs(Array.isArray(data?.auditLogs) ? data.auditLogs : []);
        const nextDrafts: Record<string, EmployeeDraft> = {};
        for (const emp of rows) {
          nextDrafts[emp.id] = {
            role: emp.role,
            jobTitle: emp.jobTitle || getDefaultTitleForRole(emp.role, lang),
            isActive: Boolean(emp.isActive),
          };
        }
        setDrafts(nextDrafts);
      } catch {
        setEmployeeError(
          isEn ? "Could not reach server to load employees." : "Tidak dapat menghubungi pelayan untuk memuatkan pekerja."
        );
      } finally {
        setLoadingEmployees(false);
      }
    },
    [isAdmin, companyId, isEn, lang]
  );

  const fetchLoginLogs = useCallback(
    async (emailVal: string, dateFromVal: string, dateToVal: string) => {
      setLoadingLogs(true);
      setLogError("");
      try {
        const params = new URLSearchParams();
        if (emailVal.trim()) params.set("email", emailVal.trim());
        if (dateFromVal) params.set("dateFrom", dateFromVal);
        if (dateToVal) params.set("dateTo", dateToVal);
        if (companyId && userRole === "developer") params.set("companyId", companyId);
        params.set("limit", "100");
        const headers = await getAuthFetchHeaders();
        const resp = await fetch(apiUrl(`/api/profile/login-logs?${params.toString()}`), {
          credentials: getFetchCredentialsMode(),
          headers,
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          setLogError(
            data?.error ||
              (isEn ? "Failed to load email access logs." : "Gagal memuatkan log akses e-mel.")
          );
          setLoginLogs([]);
          return;
        }
        setLoginLogs(Array.isArray(data?.logs) ? data.logs : []);
        setLogTotal(typeof data?.total === "number" ? data.total : 0);
        if (data?.scope === "all" || data?.scope === "company" || data?.scope === "self") {
          setLogScope(data.scope);
        }
      } catch {
        setLogError(
          isEn ? "Could not reach server to load login logs." : "Tidak dapat menghubungi pelayan untuk memuatkan log masuk."
        );
      } finally {
        setLoadingLogs(false);
      }
    },
    [companyId, userRole, isEn]
  );

  useEffect(() => {
    fetchEmployees("");
  }, [fetchEmployees]);

  useEffect(() => {
    fetchLoginLogs("", "", "");
  }, [fetchLoginLogs]);

  const handleSaveEmployee = async (
    emp: EmployeeRow,
    overrideDraft?: EmployeeDraft,
    suppliedReauthPassword?: string
  ) => {
    const draft = overrideDraft || drafts[emp.id];
    if (!draft || !isAdmin) return;

    setEmployeeError("");
    setEmployeeSuccess("");
    setSavingUserId(emp.id);

    try {
      const headers = await getAuthFetchHeaders({ "Content-Type": "application/json" });
      const resp = await fetch(apiUrl(`/api/admin/employees/${encodeURIComponent(emp.id)}`), {
        method: "PATCH",
        credentials: getFetchCredentialsMode(),
        headers,
        body: JSON.stringify({
          role: draft.role,
          jobTitle: draft.jobTitle,
          isActive: draft.isActive,
          ...(suppliedReauthPassword ? { reauthPassword: suppliedReauthPassword } : {}),
        }),
      });
      const data = await resp.json().catch(() => ({}));

      if (resp.status === 403 && data?.code === "REAUTH_REQUIRED") {
        setPendingReauth({ emp, draft });
        setReauthPassword("");
        setEmployeeError(
          isEn
            ? "Please enter your System Administrator password to confirm this role change."
            : "Sila masukkan kata laluan Pentadbir Sistem anda untuk mengesahkan pertukaran jawatan ini."
        );
        return;
      }

      if (!resp.ok || !data?.success) {
        setEmployeeError(
          data?.error || (isEn ? "Failed to save employee changes." : "Gagal menyimpan perubahan pekerja.")
        );
        return;
      }

      setPendingReauth(null);
      setReauthPassword("");
      setEmployeeSuccess(
        isEn
          ? `Saved changes for ${emp.fullName || emp.username} and recorded audit entry.`
          : `Perubahan untuk ${emp.fullName || emp.username} telah disimpan dan direkodkan dalam audit.`
      );
      if (emp.id === currentUserId && onSelfUpdated && data?.employee) {
        onSelfUpdated({ role: data.employee.role, jobTitle: data.employee.jobTitle });
      }
      await fetchEmployees(employeeEmailSearch);
      await fetchLoginLogs(logEmailFilter, logDateFrom, logDateTo);
    } catch {
      setEmployeeError(
        isEn ? "Server error while saving employee record." : "Ralat pelayan semasa menyimpan rekod pekerja."
      );
    } finally {
      setSavingUserId(null);
    }
  };

  const hasRowChanges = (emp: EmployeeRow): boolean => {
    const draft = drafts[emp.id];
    if (!draft) return false;
    return (
      draft.role !== emp.role ||
      draft.jobTitle !== (emp.jobTitle || getDefaultTitleForRole(emp.role, lang)) ||
      draft.isActive !== emp.isActive
    );
  };

  return (
    <div className="space-y-6">
      {/* Section 2: Pengurusan Pekerja & Jawatan */}
      <div className="bg-white dark:bg-[#061830] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-sky-950/60 border border-blue-100 dark:border-sky-800/60 flex items-center justify-center text-[#0b3c7a] dark:text-sky-400 shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                {isEn ? "Employee & Position Management" : "Pengurusan Pekerja & Jawatan"}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isEn
                  ? "Manage employees within your company scope, update job titles and active status with full audit logging."
                  : "Urus pekerja mengikut syarikat, tukar jawatan serta status aktif lengkap dengan rekod audit perubahan."}
              </p>
            </div>
          </div>
          {isAdmin && activeCompanyId && (
            <div className="text-xs font-mono text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-2.5 py-1 rounded-lg max-w-full truncate">
              {isEn ? "Company Reference:" : "Rujukan Syarikat:"}{" "}
              <strong className="text-slate-900 dark:text-white">{activeCompanyId}</strong>
            </div>
          )}
        </div>

        {!isAdmin ? (
          <div className="flex items-start gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
            <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <div>
              <strong className="text-slate-800 dark:text-slate-100 block">
                {isEn ? "Restricted Access (System Administrator Only)" : "Akses Terhad (Pentadbir Sistem Sahaja)"}
              </strong>
              <p className="mt-1">
                {isEn
                  ? "Only a verified System Administrator can view, search, or modify employee job titles and account statuses. Server access controls strictly reject non-administrator updates."
                  : "Hanya Pentadbir Sistem yang disahkan dibenarkan melihat, mencari, atau mengubah jawatan dan status akaun pekerja. Kawalan akses pelayan menyekat sebarang perubahan oleh bukan Pentadbir Sistem."}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Search Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                fetchEmployees(employeeEmailSearch);
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={employeeEmailSearch}
                  onChange={(e) => setEmployeeEmailSearch(e.target.value)}
                  placeholder={isEn ? "Search by employee email or name..." : "Cari mengikut e-mel atau nama pekerja..."}
                  aria-label={isEn ? "Search employee email" : "Cari e-mel pekerja"}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0b3c7a]"
                />
              </div>
              <button
                type="submit"
                disabled={loadingEmployees}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-[#0b3c7a] hover:bg-[#093163] text-white transition-colors cursor-pointer disabled:opacity-60 flex items-center gap-1.5"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{isEn ? "Search" : "Cari"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmployeeEmailSearch("");
                  fetchEmployees("");
                }}
                disabled={loadingEmployees}
                className="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingEmployees ? "animate-spin" : ""}`} />
                <span>{isEn ? "Refresh" : "Muat Semula"}</span>
              </button>
            </form>

            {employeeError && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{employeeError}</span>
              </div>
            )}

            {employeeSuccess && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{employeeSuccess}</span>
              </div>
            )}

            {pendingReauth && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (reauthPassword.trim()) {
                    handleSaveEmployee(pendingReauth.emp, pendingReauth.draft, reauthPassword);
                  }
                }}
                className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-2.5"
              >
                <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                  {isEn
                    ? `Confirm System Administrator password to update ${pendingReauth.emp.fullName}`
                    : `Sahkan kata laluan Pentadbir Sistem untuk mengemas kini ${pendingReauth.emp.fullName}`}
                </p>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="password"
                    value={reauthPassword}
                    onChange={(e) => setReauthPassword(e.target.value)}
                    placeholder={isEn ? "System Administrator password" : "Kata laluan Pentadbir Sistem"}
                    className="flex-1 min-w-[180px] px-3 py-1.5 text-xs rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    autoComplete="current-password"
                  />
                  <button
                    type="submit"
                    disabled={!reauthPassword.trim() || savingUserId === pendingReauth.emp.id}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#0b3c7a] text-white cursor-pointer disabled:opacity-50"
                  >
                    {isEn ? "Confirm & Save" : "Sahkan & Simpan"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingReauth(null);
                      setReauthPassword("");
                      setEmployeeError("");
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    {isEn ? "Cancel" : "Batal"}
                  </button>
                </div>
              </form>
            )}

            {/* Employees Table */}
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-900/90 text-slate-500 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-3.5 py-2.5">{isEn ? "Employee & Email" : "Pekerja & E-mel"}</th>
                    <th className="px-3.5 py-2.5">{isEn ? "Job Title / Role" : "Jawatan / Peranan"}</th>
                    <th className="px-3.5 py-2.5">{isEn ? "Status" : "Status Aktif"}</th>
                    <th className="px-3.5 py-2.5 text-right">{isEn ? "Action" : "Tindakan"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {loadingEmployees && employees.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3.5 py-6 text-center text-slate-400">
                        {isEn ? "Loading employees..." : "Memuatkan senarai pekerja..."}
                      </td>
                    </tr>
                  ) : employees.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3.5 py-6 text-center text-slate-400">
                        {isEn ? "No employees found for this company." : "Tiada rekod pekerja ditemui bagi syarikat ini."}
                      </td>
                    </tr>
                  ) : (
                    employees.map((emp) => {
                      const draft = drafts[emp.id] || {
                        role: emp.role,
                        jobTitle: emp.jobTitle || getDefaultTitleForRole(emp.role, lang),
                        isActive: emp.isActive,
                      };
                      const dirty = hasRowChanges(emp);
                      const isSelf = emp.id === currentUserId;
                      return (
                        <tr key={emp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                          <td className="px-3.5 py-3 align-middle">
                            <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                              <span>{emp.fullName || emp.username}</span>
                              {isSelf && (
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-blue-50 text-[#0b3c7a] dark:bg-sky-950 dark:text-sky-300 border border-blue-200 dark:border-sky-800">
                                  {isEn ? "You" : "Anda"}
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {emp.email || `@${emp.username}`}
                            </div>
                          </td>
                          <td className="px-3.5 py-3 align-middle">
                            <select
                              value={draft.role}
                              disabled={emp.role === "developer" && userRole !== "developer"}
                              aria-label={isEn ? `Job title for ${emp.fullName}` : `Jawatan bagi ${emp.fullName}`}
                              onChange={(e) => {
                                const nextRole = e.target.value as UserRole;
                                setDrafts((prev) => ({
                                  ...prev,
                                  [emp.id]: {
                                    ...draft,
                                    role: nextRole,
                                    jobTitle: getDefaultTitleForRole(nextRole, lang),
                                  },
                                }));
                              }}
                              className="w-full min-w-[165px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs font-medium"
                            >
                              {emp.role === "developer" && (
                                <option value="developer">
                                  {isEn ? "System Developer (developer)" : "Pembangun Sistem (developer)"}
                                </option>
                              )}
                              {JOB_TITLE_OPTIONS.map((opt) => (
                                <option key={opt.role} value={opt.role}>
                                  {isEn ? opt.labelEn : opt.labelMs} ({opt.role.toUpperCase()})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3.5 py-3 align-middle">
                            <select
                              value={draft.isActive ? "active" : "inactive"}
                              disabled={isSelf}
                              aria-label={isEn ? `Active status for ${emp.fullName}` : `Status aktif bagi ${emp.fullName}`}
                              onChange={(e) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [emp.id]: { ...draft, isActive: e.target.value === "active" },
                                }))
                              }
                              className={`min-w-[115px] px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                                draft.isActive
                                  ? "border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300"
                                  : "border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300"
                              } disabled:opacity-60`}
                            >
                              <option value="active">{isEn ? "Active" : "Aktif"}</option>
                              <option value="inactive">{isEn ? "Inactive" : "Tidak Aktif"}</option>
                            </select>
                          </td>
                          <td className="px-3.5 py-3 align-middle text-right">
                            <button
                              type="button"
                              disabled={!dirty || savingUserId === emp.id}
                              onClick={() => handleSaveEmployee(emp)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#0b3c7a] hover:bg-[#093163] text-white transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Save className="w-3.5 h-3.5" />
                              <span>
                                {savingUserId === emp.id
                                  ? isEn
                                    ? "Saving..."
                                    : "Menyimpan..."
                                  : isEn
                                  ? "Save"
                                  : "Simpan"}
                              </span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Employee Change Audit Log */}
            <div className="pt-2 space-y-2">
              <h4 className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-[#0b3c7a] dark:text-sky-400" />
                <span>{isEn ? "Position & Status Audit Trail" : "Rekod Audit Perubahan Jawatan & Status"}</span>
              </h4>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-400 bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 rounded-xl px-3.5 py-2.5">
                  {isEn
                    ? "No employee role or status changes recorded yet for this company."
                    : "Belum ada rekod perubahan jawatan atau status pekerja bagi syarikat ini."}
                </p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {auditLogs.slice(0, 20).map((log) => (
                    <div
                      key={log.id}
                      className="text-xs bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 rounded-xl px-3.5 py-2.5 flex flex-col gap-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-800 dark:text-slate-100">
                          {log.targetName}{" "}
                          <span className="font-mono font-normal text-slate-500 dark:text-slate-400">
                            ({log.targetEmail})
                          </span>
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {formatDateTime(log.changedAt, lang)}
                        </span>
                      </div>
                      <div className="text-slate-700 dark:text-slate-300 font-medium">{log.summary}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isEn ? "Changed by:" : "Diubah oleh:"} <strong>{log.actorName}</strong>{" "}
                        {log.actorEmail ? `(${log.actorEmail})` : ""} · {log.actorRole.toUpperCase()}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Section 3: Log Akses E-mel (Database) */}
      <div className="bg-white dark:bg-[#061830] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-100 dark:border-emerald-800/60 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
              <Database className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                {isEn ? "Email Access Log (Database)" : "Log Akses E-mel (Pangkalan Data)"}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isEn
                  ? "Sign-in history recorded by email used at login, resolved against each user's current position."
                  : "Sejarah log masuk berdasarkan e-mel semasa log masuk dengan jawatan semasa pengguna."}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
            <Shield className="w-3.5 h-3.5 text-[#0b3c7a] dark:text-sky-400" />
            {logScope === "all"
              ? isEn
                ? "Scope: All Companies"
                : "Skop: Semua Syarikat"
              : logScope === "company"
              ? isEn
                ? "Scope: Company (System Administrator)"
                : "Skop: Syarikat (Pentadbir Sistem)"
              : isEn
              ? "Scope: Your Email Only"
              : "Skop: E-mel Anda Sahaja"}
          </span>
        </div>

        {/* Filters */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchLoginLogs(logEmailFilter, logDateFrom, logDateTo);
          }}
          className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
        >
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              {isEn ? "Filter by Email / Name" : "Tapis E-mel / Nama"}
            </label>
            <div className="relative">
              <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={logEmailFilter}
                onChange={(e) => setLogEmailFilter(e.target.value)}
                placeholder="cth: nama@syarikat.my"
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0b3c7a]"
              />
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                {isEn ? "From" : "Dari Tarikh"}
              </span>
            </label>
            <input
              type="date"
              value={logDateFrom}
              onChange={(e) => setLogDateFrom(e.target.value)}
              className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                {isEn ? "To" : "Hingga Tarikh"}
              </span>
            </label>
            <input
              type="date"
              value={logDateTo}
              onChange={(e) => setLogDateTo(e.target.value)}
              className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
            />
          </div>
          <div className="sm:col-span-3 flex gap-2">
            <button
              type="submit"
              disabled={loadingLogs}
              className="flex-1 px-3 py-2 rounded-xl text-xs font-bold bg-[#0b3c7a] hover:bg-[#093163] text-white transition-colors cursor-pointer disabled:opacity-60"
            >
              {isEn ? "Filter" : "Tapis"}
            </button>
            <button
              type="button"
              onClick={() => {
                setLogEmailFilter("");
                setLogDateFrom("");
                setLogDateTo("");
                fetchLoginLogs("", "", "");
              }}
              className="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {isEn ? "Reset" : "Set Semula"}
            </button>
          </div>
        </form>

        {logError && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{logError}</span>
          </div>
        )}

        {/* Logs Table */}
        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/90 text-slate-500 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-3.5 py-2.5">{isEn ? "Email" : "E-mel"}</th>
                <th className="px-3.5 py-2.5">{isEn ? "Name" : "Nama"}</th>
                <th className="px-3.5 py-2.5">{isEn ? "Current Position" : "Jawatan Semasa"}</th>
                <th className="px-3.5 py-2.5">{isEn ? "Sign-In Time" : "Masa Masuk"}</th>
                <th className="px-3.5 py-2.5 text-right">{isEn ? "Status" : "Status"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loadingLogs && loginLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3.5 py-6 text-center text-slate-400">
                    {isEn ? "Loading access logs..." : "Memuatkan log akses e-mel..."}
                  </td>
                </tr>
              ) : loginLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3.5 py-6 text-center text-slate-400">
                    {isEn
                      ? "No email sign-in records match your filter."
                      : "Tiada rekod log masuk e-mel yang sepadan dengan tapisan."}
                  </td>
                </tr>
              ) : (
                loginLogs.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {row.email}
                    </td>
                    <td className="px-3.5 py-2.5 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {row.fullName}
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {row.jobTitle}
                      {row.role && row.role !== "—" ? (
                        <span className="ml-1.5 text-[10px] font-mono text-slate-400 uppercase">({row.role})</span>
                      ) : null}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatDateTime(row.timestamp, lang)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                          row.status === "BERJAYA"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800"
                            : "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800"
                        }`}
                      >
                        {row.status === "BERJAYA" ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <XCircle className="w-3 h-3" />
                        )}
                        {row.status === "BERJAYA"
                          ? isEn
                            ? "Success"
                            : "Berjaya"
                          : isEn
                          ? "Failed"
                          : "Gagal"}
                      </span>
                      {row.reason && (
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">{row.reason}</div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
          <span>
            {isEn
              ? `Showing ${loginLogs.length} of ${logTotal} record(s)`
              : `Memaparkan ${loginLogs.length} daripada ${logTotal} rekod`}
          </span>
          <span>
            {isEn ? "New sign-ins are logged automatically." : "Setiap log masuk baharu direkod secara automatik."}
          </span>
        </div>
      </div>
    </div>
  );
}
