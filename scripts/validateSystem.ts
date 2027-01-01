/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * SmartCost / MR COST AI Full System & Security Validation Suite
 * Tests costing calculations, BEP edge cases, admin backup validation, and security rules.
 */

import {
  safeNum,
  kiraProfitMargin,
  kiraMarkup,
  kiraAnalisisBEP,
  calculateBatchMaterialUnitCost,
  calculateCrewLaborCost,
  resolveStandardMaterialBatchCost,
  resolveStandardLaborEntry,
  analisisVariansOverheadBerubah,
  analisisVariansOverheadTetap,
  kiraPenyataKewangan,
  getVarianceCode,
  roundToPrecision,
  formatCurrencyRM,
  decAdd,
  decSub,
} from "../src/utils/costCalculations.ts";
import { validateBackupContent } from "../src/utils/adminBackup.ts";
import { getStoredTheme, THEME_STORAGE_KEY } from "../src/utils/theme.ts";
import { getTranslation, formatLocalizedDate } from "../src/utils/i18n.ts";
import {
  buildSafeBusinessContextBlock,
  validateMrCostOutput,
  getOutputBoundaryReplacementText,
  stripSensitiveBusinessData,
} from "../src/utils/mrCostPrivacy.ts";
import {
  sanitizeBackupContentPayload,
} from "../src/serverValidation.ts";
import edgeWorker, {
  sanitizeFirestoreDocId,
  isValidDbKey,
  canEdgeActorAccessDatabase,
  fromFirestoreDocument,
  toFirestoreValue,
  sanitizeCompanyPayloadForFirestore,
} from "../workers/smartcost-edge-worker.ts";
import {
  hashPassword,
  verifyPassword,
  registerNewManualUser,
  authenticateManualLogin,
  findUserByUsername,
  findUserByEmail,
  loadServerUsers,
  isEmailWhitelistedForDeveloper,
  listEmployeesForCompany,
  updateEmployeeByAdmin,
  updateUserRoleByAdmin,
  listEmailLoginLogsForActor,
} from "../src/serverAuth.ts";

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failed++;
  }
}

console.log("\n=======================================================");
console.log("SMARTCOST / MR COST AI — FULL SYSTEM VALIDATION SUITE");
console.log("=======================================================\n");

// 1. Math and Division-by-Zero Safety
console.log("Test 1: Safe Number Parsing and Division-by-Zero Protection");
assert(safeNum(null) === 0, "safeNum(null) returns 0");
assert(safeNum(undefined) === 0, "safeNum(undefined) returns 0");
assert(safeNum(NaN) === 0, "safeNum(NaN) returns 0");
assert(safeNum("abc") === 0, "safeNum('abc') returns 0");
assert(safeNum(4.49) === 4.49, "safeNum(4.49) returns 4.49");
assert(safeNum(-5) === -5, "safeNum(-5) returns -5");

// 2. Profit Margin vs Markup Precision
console.log("\nTest 2: Profit Margin vs Markup Calculations");
// Selling price RM 10.00, Cost RM 6.00 -> Profit RM 4.00
// Margin = ((Selling Price - Total Cost) / Selling Price) * 100 = ((10 - 6) / 10) * 100 = 40%
// Markup = ((Selling Price - Total Cost) / Total Cost) * 100 = ((10 - 6) / 6) * 100 = 66.67%
const margin = kiraProfitMargin(10.0, 6.0);
const markup = kiraMarkup(10.0, 6.0);
assert(Math.abs(margin - 40.0) < 0.01, `Profit margin is 40.0% (got ${margin.toFixed(2)}%)`);
assert(Math.abs(markup - 66.67) < 0.01, `Markup is 66.67% (got ${markup.toFixed(2)}%)`);

// Guard against zero division in margin & markup
assert(kiraProfitMargin(0, 5.0) === 0, "kiraProfitMargin with zero price returns 0 safely");
assert(kiraMarkup(5.0, 0) === 0, "kiraMarkup with zero cost returns 0 safely");

// 3. Break-Even Analysis (BEP) and Unattainable Edge Cases
console.log("\nTest 3: Break-Even Point (BEP) Calculations and Edge Cases");
// Normal profitable case: Fixed cost RM 100, Price RM 5.00, Variable cost RM 3.00
// CM = RM 2.00, BEP = 100 / 2 = 50 units, BEP RM = 50 * 5 = RM 250
const normalBep = kiraAnalisisBEP(100, 5.0, 3.0, 100);
assert(normalBep.isAttainable === true, "Normal scenario BEP is attainable");
assert(normalBep.bepMangkuk === 50, "Normal BEP units is 50");
assert(normalBep.bepRM === 250, "Normal BEP revenue is RM 250");
assert(normalBep.marginCarumanMangkuk === 2.0, "Unit contribution margin is RM 2.00");

// Zero Margin case: Price == Variable cost (CM == 0)
const zeroMarginBep = kiraAnalisisBEP(100, 3.0, 3.0, 100);
assert(zeroMarginBep.isAttainable === false, "Zero margin BEP is correctly marked NOT attainable");
assert(zeroMarginBep.status === "zero_margin", "Zero margin status is 'zero_margin'");
assert(zeroMarginBep.bepMangkuk === 0, "Zero margin BEP units returns 0 without dividing by zero");
assert(zeroMarginBep.bepRM === 0, "Zero margin BEP revenue returns 0");

// Negative Margin case: Price < Variable cost (loss per unit)
const negMarginBep = kiraAnalisisBEP(100, 2.5, 3.0, 100);
assert(negMarginBep.isAttainable === false, "Negative margin BEP is correctly marked NOT attainable");
assert(negMarginBep.status === "negative_margin", "Negative margin status is 'negative_margin'");
assert(negMarginBep.bepMangkuk === 0, "Negative margin BEP units returns 0");
assert(negMarginBep.bepRM === 0, "Negative margin BEP revenue returns 0");

// 4. Admin Backup Validation Integrity
console.log("\nTest 4: Admin Backup Structure and Template Integrity");
const validBackup = {
  metadata: {
    app: "SMARTCOST",
    backupVersion: "2.0.0",
    schemaVersion: "2026.1",
    exportedAt: new Date().toISOString(),
    exportedBy: "Admin",
    companyName: "SCHOOL ENTERPRISE",
    currency: "RM",
    totalProducts: 1,
    totalRawMaterials: 0,
    totalLaborItems: 0,
    totalOverheadItems: 0,
  },
  templates: [
    {
      id: "popia-cabonara",
      namaProduk: "Crispy Carbonara Rolls",
      bahanMentah: [],
      buruhLangsung: [],
      overheadBerubah: [],
      overheadTetap: [],
    },
  ],
};

const validResult = validateBackupContent(validBackup);
assert(validResult.valid === true, "Valid SMARTCOST backup passes validation");
assert(validResult.metadata?.companyName === "SCHOOL ENTERPRISE", "Backup metadata extracted correctly");

// Corrupt backup: Missing product name
const corruptBackupNoName = {
  metadata: { app: "SMARTCOST" },
  templates: [
    {
      id: "corrupt-1",
      // namaProduk missing
      bahanMentah: [],
    },
  ],
};
const corruptResult = validateBackupContent(corruptBackupNoName);
assert(corruptResult.valid === false, "Corrupt backup without product name is rejected (valid: false)");

// Corrupt backup: Non-SMARTCOST random file
const foreignFile = { app: "OTHER_APP", data: [] };
const foreignResult = validateBackupContent(foreignFile);
assert(foreignResult.valid === false, "Foreign JSON file signature is rejected");

// ---------------------------------------------------------------------------
// TEST 5: Google Authentication Error Formatting & Redirect Failover
// ---------------------------------------------------------------------------
console.log("\nTest 5: Google Authentication Error Formatting & Human-Friendly Messages");

import { formatAuthErrorMessage } from "../src/firebase.ts";

const popupBlockedMs = formatAuthErrorMessage({ code: "auth/popup-blocked" }, "ms");
assert(popupBlockedMs.includes("popup disekat") || popupBlockedMs.includes("pelayar"), "auth/popup-blocked translated gracefully in BM");

const popupBlockedEn = formatAuthErrorMessage({ code: "auth/popup-blocked" }, "en");
assert(popupBlockedEn.includes("Popup was blocked"), "auth/popup-blocked translated gracefully in EN");

const closedByUserMs = formatAuthErrorMessage({ code: "auth/popup-closed-by-user" }, "ms");
assert(closedByUserMs.includes("ditutup"), "auth/popup-closed-by-user translated gracefully");

const unauthDomainMs = formatAuthErrorMessage({ code: "auth/unauthorized-domain" }, "ms");
assert(unauthDomainMs.includes("Authorized Domains"), "auth/unauthorized-domain explains Authorized Domains clearly");

const networkFailMs = formatAuthErrorMessage({ code: "auth/network-request-failed" }, "ms");
assert(networkFailMs.includes("sambungan") || networkFailMs.includes("rangkaian"), "auth/network-request-failed explains network connection clearly");

const accExistsMs = formatAuthErrorMessage({ code: "auth/account-exists-with-different-credential" }, "ms");
assert(accExistsMs.includes("berbeza") || accExistsMs.includes("wujud"), "auth/account-exists-with-different-credential handled cleanly");

const generalErrorSafe = formatAuthErrorMessage(new Error("Firebase: Error (auth/popup-blocked)"), "ms");
assert(!generalErrorSafe.startsWith("Firebase: Error"), "Raw technical Firebase string is converted to clean message");

// ---------------------------------------------------------------------------
// TEST 6: Kos Standard vs Kos Sebenar 1:1 Value Parity & Multiplier Protection
// ---------------------------------------------------------------------------
console.log("\nTest 6: Kos Standard vs Kos Sebenar 1:1 Value Parity & Multiplier Protection");

import {
  resolveActualQty,
  resolveActualHours,
  resolveActualOverhead,
  kiraRingkasanKosStandard,
  kiraRingkasanKosSebenar,
  analisisVariansBahan,
  analisisVariansBuruh,
} from "../src/utils/costCalculations.ts";
import { KonfigurasiSistem, BahanMentah, BuruhLangsung, OverheadBerubah, OverheadTetap } from "../src/types.ts";

const testConfig: KonfigurasiSistem = {
  namaSyarikat: "SCHOOL ENTERPRISE",
  namaProduk: "Produk Ujian",
  hargaJualanStandard: 5.00,
  hargaJualanSebenar: 5.00,
  sasaranKuantitiStandard: 1000,
  kuantitiSebenarDijual: 1000,
  currency: "RM",
  usernameLogMasuk: "admin",
  kataLaluanLogMasuk: "123",
};

// 1. Kuantiti: 1 -> 1, 2 -> 2, 10 -> 10 (never 1000, 2000, 10000)
const qty1 = resolveActualQty(1, 1, 1000);
assert(qty1.perUnit === 1, "Input Kuantiti 1 retains value 1 without multiplying by 1,000");
assert(qty1.perUnit !== 1000, "Input Kuantiti 1 does NOT display 1000");

const qty2 = resolveActualQty(2, 2, 1000);
assert(qty2.perUnit === 2, "Input Kuantiti 2 retains value 2");

const qty10 = resolveActualQty(10, 10, 1000);
assert(qty10.perUnit === 10, "Input Kuantiti 10 retains value 10");

// 2. Jam bekerja: 1 -> 1, 2 -> 2, 8 -> 8 (never 1000, 2000, 8000)
const jam1 = resolveActualHours(1, 1, 1000);
assert(jam1.perUnit === 1, "Input Jam bekerja 1 retains value 1 without multiplying by 1,000");
assert(jam1.perUnit !== 1000, "Input Jam bekerja 1 does NOT display 1000");

const jam2 = resolveActualHours(2, 2, 1000);
assert(jam2.perUnit === 2, "Input Jam bekerja 2 retains value 2");

const jam8 = resolveActualHours(8, 8, 1000);
assert(jam8.perUnit === 8, "Input Jam bekerja 8 retains value 8");

// 3. Perpuluhan: 1.5, 0.5, 2.25 berfungsi dengan tepat tanpa dipotong
const dec15 = resolveActualQty(1.5, 1.5, 1000);
assert(dec15.perUnit === 1.5, "Input perpuluhan 1.5 dipelihara tepat");

const dec05 = resolveActualQty(0.5, 0.5, 1000);
assert(dec05.perUnit === 0.5, "Input perpuluhan 0.5 dipelihara tepat");

const dec225 = resolveActualQty(2.25, 2.25, 1000);
assert(dec225.perUnit === 2.25, "Input perpuluhan 2.25 dipelihara tepat");

// 4. Kos: RM1.00 -> RM1.00, RM10.00 -> RM10.00
const testBahan1: BahanMentah[] = [
  {
    id: "bm-test-1",
    nama: "Tepung",
    unit: "kg",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 1.00,
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 1.00,
  },
];
const ringkasan1 = kiraRingkasanKosSebenar(testConfig, testBahan1, [], [], []);
assert(Math.abs(ringkasan1.bahanMentahSemangkuk - 1.00) < 0.001, "Kos Bahan Sebenar seunit ialah RM1.00 bagi input RM1.00");

const testBahan10: BahanMentah[] = [
  {
    id: "bm-test-10",
    nama: "Daging",
    unit: "kg",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 10.00,
    sebenarKuantitiJumlah: 1,
    sebenarHargaPerUnit: 10.00,
  },
];
const ringkasan10 = kiraRingkasanKosSebenar(testConfig, testBahan10, [], [], []);
assert(Math.abs(ringkasan10.bahanMentahSemangkuk - 10.00) < 0.001, "Kos Bahan Sebenar seunit ialah RM10.00 bagi input RM10.00");

// 5. Analisis Varians tepat dan seimbang bila standard = sebenar
const variansBahan = analisisVariansBahan(1000, testBahan1);
assert(Math.abs(variansBahan[0].variansJumlah) < 0.001, "Varians Bahan ialah 0 apabila Kos Standard = Kos Sebenar (1:1)");

const testBuruh1: BuruhLangsung[] = [
  {
    id: "bl-test-1",
    nama: "Penyedia",
    stdJamPerUnit: 1,
    stdKadarPerJam: 10.00,
    sebenarJamJumlah: 1,
    sebenarKadarPerJam: 10.00,
  },
];
const variansBuruh = analisisVariansBuruh(1000, testBuruh1);
assert(Math.abs(variansBuruh[0].variansJumlah) < 0.001, "Varians Buruh ialah 0 apabila Jam Standard = Jam Sebenar (1:1)");

// ---------------------------------------------------------------------------
// TEST 7: Unit Measurement, Conversions, Raw Material & Labour Integrity
// ---------------------------------------------------------------------------
console.log("\nTest 7: Comprehensive Unit Measurements, Conversions & Accounting Integrity");

import {
  calculateMaterialCost,
  resolveLaborHours,
  calculateLaborCost,
  convertToStdUnit,
  convertUnit,
} from "../src/utils/costCalculations.ts";

// A. Unit Conversions (Weight, Volume, Time, Count)
// 1 kg = 1,000 g
const c1kg = convertUnit(1, "kg", "g");
assert(c1kg.success && Math.abs((c1kg.convertedValue || 0) - 1000) < 0.001, "Unit conversion: 1 kg = 1,000 g");

// 1 g = 1,000 mg
const c1g = convertUnit(1, "g", "mg");
assert(c1g.success && Math.abs((c1g.convertedValue || 0) - 1000) < 0.001, "Unit conversion: 1 g = 1,000 mg");

// 500 g = 0.5 kg
const c500g = convertUnit(500, "g", "kg");
assert(c500g.success && Math.abs((c500g.convertedValue || 0) - 0.5) < 0.001, "Unit conversion: 500 g = 0.5 kg");

// 250 g = 0.25 kg
const c250g = convertUnit(250, "g", "kg");
assert(c250g.success && Math.abs((c250g.convertedValue || 0) - 0.25) < 0.001, "Unit conversion: 250 g = 0.25 kg");

// 1 L = 1,000 ml
const c1L = convertUnit(1, "L", "ml");
assert(c1L.success && Math.abs((c1L.convertedValue || 0) - 1000) < 0.001, "Unit conversion: 1 L = 1,000 ml");

// 500 ml = 0.5 L
const c500ml = convertUnit(500, "ml", "L");
assert(c500ml.success && Math.abs((c500ml.convertedValue || 0) - 0.5) < 0.001, "Unit conversion: 500 ml = 0.5 L");

// 250 ml = 0.25 L
const c250ml = convertUnit(250, "ml", "L");
assert(c250ml.success && Math.abs((c250ml.convertedValue || 0) - 0.25) < 0.001, "Unit conversion: 250 ml = 0.25 L");

// Time conversions
assert(Math.abs(resolveLaborHours(1, "jam") - 1) < 0.001, "Labor time: 1 jam = 1.0 hr");
assert(Math.abs(resolveLaborHours(8, "jam") - 8) < 0.001, "Labor time: 8 jam = 8.0 hr");
assert(Math.abs(resolveLaborHours(30, "minit") - 0.5) < 0.001, "Labor time: 30 minit = 0.5 hr");
assert(Math.abs(resolveLaborHours(15, "minit") - 0.25) < 0.001, "Labor time: 15 minit = 0.25 hr");
assert(Math.abs(resolveLaborHours(60, "minit") - 1.0) < 0.001, "Labor time: 60 minit = 1.0 hr");
assert(Math.abs(resolveLaborHours(120, "minit") - 2.0) < 0.001, "Labor time: 120 minit = 2.0 hr");
assert(Math.abs(resolveLaborHours(3600, "saat") - 1.0) < 0.001, "Labor time: 3600 saat = 1.0 hr");

// B. Raw Material Cost Calculations
// Flour 1 kg @ RM4.00/kg = RM 4.00
const costFlour = calculateMaterialCost(1, "kg", 4.00, "kg");
assert(Math.abs(costFlour - 4.00) < 0.001, "Flour: 1 kg @ RM4.00/kg = RM 4.00");

// Sugar 2 kg @ RM3.00/kg = RM 6.00
const costSugar = calculateMaterialCost(2, "kg", 3.00, "kg");
assert(Math.abs(costSugar - 6.00) < 0.001, "Sugar: 2 kg @ RM3.00/kg = RM 6.00");

// Oil 500 ml @ RM8.00/L = RM 4.00
const costOil = calculateMaterialCost(500, "ml", 8.00, "L");
assert(Math.abs(costOil - 4.00) < 0.001, "Oil: 500 ml @ RM8.00/L = RM 4.00");

// Seasoning 500 g @ RM4.00/kg = RM 2.00
const costSeasoning = calculateMaterialCost(500, "g", 4.00, "kg");
assert(Math.abs(costSeasoning - 2.00) < 0.001, "Seasoning: 500 g @ RM4.00/kg = RM 2.00");

// Packaging 10 unit @ RM0.50/unit = RM 5.00
const costPack = calculateMaterialCost(10, "unit", 0.50, "unit");
assert(Math.abs(costPack - 5.00) < 0.001, "Packaging: 10 unit @ RM0.50/unit = RM 5.00");

// C. Labour Cost Calculations
// 1 hour @ RM10.00/hr = RM 10.00
assert(Math.abs(calculateLaborCost(1, "jam", 10.00) - 10.00) < 0.001, "Labour: 1 hr @ RM10.00/hr = RM 10.00");

// 2 hours @ RM10.00/hr = RM 20.00
assert(Math.abs(calculateLaborCost(2, "jam", 10.00) - 20.00) < 0.001, "Labour: 2 hr @ RM10.00/hr = RM 20.00");

// 8 hours @ RM10.00/hr = RM 80.00
assert(Math.abs(calculateLaborCost(8, "jam", 10.00) - 80.00) < 0.001, "Labour: 8 hr @ RM10.00/hr = RM 80.00");

// 9 hours @ RM10.00/hr = RM 90.00
assert(Math.abs(calculateLaborCost(9, "jam", 10.00) - 90.00) < 0.001, "Labour: 9 hr @ RM10.00/hr = RM 90.00");

// 30 minutes @ RM10.00/hr = RM 5.00
assert(Math.abs(calculateLaborCost(30, "minit", 10.00) - 5.00) < 0.001, "Labour: 30 min @ RM10.00/hr = RM 5.00");

// 60 minutes @ RM10.00/hr = RM 10.00
assert(Math.abs(calculateLaborCost(60, "minit", 10.00) - 10.00) < 0.001, "Labour: 60 min @ RM10.00/hr = RM 10.00");

// 120 minutes @ RM10.00/hr = RM 20.00
assert(Math.abs(calculateLaborCost(120, "minit", 10.00) - 20.00) < 0.001, "Labour: 120 min @ RM10.00/hr = RM 20.00");

// D. Comparison & Variance with Equivalent Cross-Units
// Standard: 1 kg @ RM4.00, Actual: 1000 g @ RM4.00/kg -> Variance = 0
const crossUnitBahan: BahanMentah[] = [
  {
    id: "bm-cross-1",
    nama: "Tepung Gandum",
    unit: "kg",
    stdKuantitiPerUnit: 1,
    stdHargaPerUnit: 4.00,
    sebenarKuantitiJumlah: 1000,
    sebenarUnit: "g",
    sebenarHargaPerUnit: 4.00,
    sebenarHargaUnit: "kg",
  },
];
const crossUnitVariance = analisisVariansBahan(1, crossUnitBahan);
assert(Math.abs(crossUnitVariance[0].variansJumlah) < 0.001, "Cross-unit variance: 1 kg std vs 1000 g actual yields 0 variance");
assert(Math.abs(crossUnitVariance[0].variansPenggunaan) < 0.001, "Usage variance for 1 kg std vs 1000 g actual is 0");

// Standard: 8 hours @ RM10.00, Actual: 9 hours @ RM10.00 -> Variance = Standard (8h) - Actual (9h) = -1 hr = -RM10.00 (Unfavourable)
const laborOvertime: BuruhLangsung[] = [
  {
    id: "bl-ot-1",
    nama: "Chef",
    unitMasa: "jam",
    stdJamPerUnit: 8,
    stdKadarPerJam: 10.00,
    sebenarJamJumlah: 9,
    sebenarUnitMasa: "jam",
    sebenarKadarPerJam: 10.00,
  },
];
const laborOtVariance = analisisVariansBuruh(1, laborOvertime);
assert(Math.abs(laborOtVariance[0].variansKecekapan - (-10.00)) < 0.001, "Labour variance for 8 hr std vs 9 hr actual is -RM 10.00 (Unfavourable)");
assert(laborOtVariance[0].keadaanKecekapan === "U", "Labour efficiency status for 8 hr std vs 9 hr actual is 'U'");
// 9. Dual-Theme System & Token Architecture
console.log("\nTest 9: Dual-Theme System & Token Architecture");
assert(THEME_STORAGE_KEY === "smartcost_theme_preference", "Theme storage key is correctly standardized to 'smartcost_theme_preference'");
const fallbackTheme = getStoredTheme();
assert(fallbackTheme === "light" || fallbackTheme === "dark", `getStoredTheme() safely returns a valid ThemeMode ('${fallbackTheme}')`);

const enTrans = getTranslation("en") as any;
const msTrans = getTranslation("ms") as any;
assert(Boolean(enTrans.theme?.themeSection && enTrans.theme?.brightMode && enTrans.theme?.darkMode), "English dictionary contains complete theme translations");
assert(Boolean(msTrans.theme?.themeSection && msTrans.theme?.brightMode && msTrans.theme?.darkMode), "Bahasa Melayu dictionary contains complete theme translations");

// 10. Authentication Engine, Optional Email, Scrypt Hashing & Database Isolation
console.log("\nTest 10: Authentication Engine, Optional Email, Scrypt Hashing & Database Isolation");

// A. Cryptographic Password Hashing & Verification
const testPlain = "RahsiaSyarikat123!";
const testEnc = hashPassword(testPlain);
assert(Boolean(testEnc.salt && testEnc.hash), "Password produces cryptographically random salt and scrypt hash");
assert(verifyPassword(testPlain, testEnc.salt, testEnc.hash), "Correct password validates successfully via timingSafeEqual");
assert(!verifyPassword("WrongPassword!", testEnc.salt, testEnc.hash), "Incorrect password correctly rejected");

// B. Manual Registration WITHOUT Email (Strictly Optional Email)
const uniqueTestUser = `usertestnoemail_${Date.now()}`;
const regResult = registerNewManualUser({
  username: uniqueTestUser,
  password: "SafePassword888!",
  fullName: "Ahmad Usahawan",
  companyName: "Kerepek Rangup Ent",
  role: "developer", // Attempted privilege escalation MUST be ignored
  email: "", // Email omitted
});
assert(regResult.success === true && Boolean(regResult.user?.id), "Registration without email succeeds with permanent UID");
assert(regResult.user?.email === undefined || regResult.user?.email === "", "User record explicitly confirms optional email");
assert(regResult.user?.role === "admin", "New manual company founder receives 'admin' strictly for their own isolated workspace");
assert(regResult.user?.role !== "developer", "Client-supplied 'developer' role escalation is ignored during manual registration");
assert(
  Boolean(
    regResult.user?.dbKey &&
      regResult.user.dbKey.includes("kerepek_rangup_ent") &&
      regResult.user.dbKey !== "pengekosan_dev_sandbox_db" &&
      regResult.user.dbKey !== "pengekosan_company_db_sabaidee_siah"
  ),
  "User allocated dedicated and isolated database scope"
);

// C. Verify Manual Credentials via Auth Service
const loginSuccess = authenticateManualLogin(uniqueTestUser, "SafePassword888!");
assert(loginSuccess.success === true && loginSuccess.user?.username === uniqueTestUser, "Manual login succeeds for account without email");

const loginFailed = authenticateManualLogin(uniqueTestUser, "SalahPassword!");
assert(loginFailed.success === false, "Manual login with wrong password rejected");

// Clean up synthetic test user, database & lockout entry so validateSystem does not pollute data/*.json
try {
  const fs = await import("fs");
  const path = await import("path");
  const dataDir = path.resolve(process.cwd(), "data");
  const usersFile = path.join(dataDir, "server_users.json");
  const dbsFile = path.join(dataDir, "server_databases.json");
  const lockoutsFile = path.join(dataDir, "server_lockouts.json");
  if (fs.existsSync(usersFile)) {
    const users = JSON.parse(fs.readFileSync(usersFile, "utf-8"));
    if (Array.isArray(users)) {
      fs.writeFileSync(usersFile, JSON.stringify(users.filter((u: any) => u.username !== uniqueTestUser), null, 2), "utf-8");
    }
  }
  if (fs.existsSync(dbsFile) && regResult.user?.dbKey) {
    const dbs = JSON.parse(fs.readFileSync(dbsFile, "utf-8"));
    if (Array.isArray(dbs)) {
      fs.writeFileSync(dbsFile, JSON.stringify(dbs.filter((d: any) => d.databaseId !== regResult.user?.dbKey), null, 2), "utf-8");
    }
  }
  if (fs.existsSync(lockoutsFile)) {
    const lockouts = JSON.parse(fs.readFileSync(lockoutsFile, "utf-8"));
    if (lockouts && typeof lockouts === "object") {
      delete lockouts[`user:${uniqueTestUser}`];
      fs.writeFileSync(lockoutsFile, JSON.stringify(lockouts, null, 2), "utf-8");
    }
  }
  if (regResult.user?.dbKey) {
    const companyDbsDir = path.join(dataDir, "company_databases");
    const safeDbFile = path.join(companyDbsDir, `${regResult.user.dbKey.replace(/[^a-zA-Z0-9_\-]/g, "_")}.json`);
    if (fs.existsSync(safeDbFile)) {
      fs.unlinkSync(safeDbFile);
    }
  }
} catch {}

// D. Developer Role Hardening & Database Isolation (no hardcoded personal email in test source)
const configuredTestDevEmail = String(process.env.TEST_DEV_EMAIL || process.env.DEV_ADMIN_EMAIL || "").trim().toLowerCase();
const devLookup =
  (configuredTestDevEmail ? findUserByEmail(configuredTestDevEmail) : null) ||
  loadServerUsers().find((u) => u.role === "developer") ||
  null;
assert(devLookup !== null, "Official developer account registered in server auth store");
if (devLookup) {
  assert(devLookup.role === "developer", "Developer account has verified 'developer' role");
  assert(devLookup.dbKey === "pengekosan_dev_sandbox_db", "Developer account isolated to dedicated sandbox database");
}

// E. Fail-Closed Developer Allowlist Check (unknown email MUST return false)
assert(
  isEmailWhitelistedForDeveloper("unauthorized-probe@example.test") === false,
  "Developer allowlist fails closed for unconfigured/unknown email"
);

// F. Automated Multi-Tenant Isolation & Non-Admin RBAC Checks
console.log("\nTest 10F: Multi-Tenant Isolation, Non-Admin RBAC, Backup Sanitization & Mr. Cost Privacy");
const staffBlockedList = listEmployeesForCompany({
  actorRole: "staf",
  actorDbKey: "pengekosan_company_db_a",
  requestedCompanyId: "pengekosan_company_db_b",
});
assert(staffBlockedList.employees.length === 0 && staffBlockedList.auditLogs.length === 0, "Non-admin staff cannot list company employees or audit logs");

const staffBlockedUpdate = updateEmployeeByAdmin({
  actorId: "u_staff_a",
  actorName: "Staf A",
  actorRole: "staf",
  actorDbKey: "pengekosan_company_db_a",
  targetUserId: "u_target_b",
  newRole: "admin",
});
assert(staffBlockedUpdate.success === false && staffBlockedUpdate.status === 403, "Non-admin staff blocked (403) from changing employee role");

const staffBlockedRoleFn = updateUserRoleByAdmin({
  actorId: "u_staff_a",
  actorRole: "staf",
  actorDbKey: "pengekosan_company_db_a",
  targetUserId: "u_target_b",
  newRole: "admin",
});
assert(staffBlockedRoleFn.success === false, "updateUserRoleByAdmin rejects non-admin staff caller");

const staffLogScope = listEmailLoginLogsForActor({
  actorId: "u_staff_a",
  actorEmail: "staf-a@example.test",
  actorRole: "staf",
  actorDbKey: "pengekosan_company_db_a",
  requestedCompanyId: "pengekosan_company_db_b",
  scope: "all",
});
assert(staffLogScope.scope === "self", "Non-admin staff Email Access Logs scope locked to 'self'");

const adminCrossTenant = listEmployeesForCompany({
  actorRole: "admin",
  actorDbKey: "pengekosan_company_db_a",
  requestedCompanyId: "pengekosan_company_db_b",
});
assert(
  adminCrossTenant.companyId === "pengekosan_company_db_a",
  "Admin cannot override requestedCompanyId to enumerate Company B employees"
);

// G. JSON Backup Sanitization & Negative-Number Rejection
const dirtyBackup: Record<string, unknown> = {
  companyId: "forged_company_b",
  dbKey: "pengekosan_company_db_forged",
  role: "developer",
  employees: [{ id: "evil" }],
  auditLogs: [{ action: "tamper" }],
  loginLogs: [{ email: "leak@example.test" }],
  config: {
    namaSyarikat: "Syarikat Ujian",
    password: "secret",
    sessionToken: "tok_123",
    role: "developer",
    companyId: "forged_b",
    hargaJualanStandard: 10,
  },
  templates: [
    {
      id: "prod-1",
      namaProduk: "Produk Ujian",
      dbKey: "forged_b",
      bahanMentah: [{ id: "m1", nama: "Tepung", stdKuantitiPerUnit: 1, stdHargaPerUnit: 3 }],
    },
  ],
};
const cleanRes = sanitizeBackupContentPayload(dirtyBackup);
assert(cleanRes.valid === true && cleanRes.cleaned !== undefined, "Valid backup with extra forbidden keys sanitizes cleanly");
if (cleanRes.cleaned) {
  const c = cleanRes.cleaned as Record<string, any>;
  assert(
    !("companyId" in c) && !("dbKey" in c) && !("role" in c) && !("employees" in c) && !("auditLogs" in c) && !("loginLogs" in c),
    "Backup sanitizer strips companyId, dbKey, role, employees, auditLogs, and loginLogs"
  );
  assert(
    !("password" in c.config) && !("sessionToken" in c.config) && !("role" in c.config) && !("companyId" in c.config),
    "Backup sanitizer strips passwords, sessionToken, role, and companyId from config"
  );
}

const negBackup = sanitizeBackupContentPayload({
  config: { namaSyarikat: "Ujian", hargaJualanStandard: -5 },
});
assert(negBackup.valid === false, "Backup sanitizer rejects negative price in config");

const negMatBackup = sanitizeBackupContentPayload({
  templates: [{ id: "p1", namaProduk: "P1", bahanMentah: [{ id: "m1", stdHargaPerUnit: -1 }] }],
});
assert(negMatBackup.valid === false, "Backup sanitizer rejects negative material cost in template");

// H. Mr. Cost PII Stripping
const scrubbed = stripSensitiveBusinessData({
  config: {
    namaSyarikat: "Syarikat Test",
    namaProduk: "Mee",
    email: "user@example.test",
    phone: "0123456789",
    passwordHash: "hash",
    sessionToken: "tok",
    csrfToken: "csrf",
    twoFactorSecretEnc: "enc",
    dbKey: "internal_db",
    ownerId: "internal_uid",
    auditLog: [{ id: 1 }],
    loginLogs: [{ id: 2 }],
  },
});
assert(
  !("email" in scrubbed.config) &&
    !("phone" in scrubbed.config) &&
    !("passwordHash" in scrubbed.config) &&
    !("sessionToken" in scrubbed.config) &&
    !("csrfToken" in scrubbed.config) &&
    !("twoFactorSecretEnc" in scrubbed.config) &&
    !("dbKey" in scrubbed.config) &&
    !("ownerId" in scrubbed.config) &&
    !("auditLog" in scrubbed.config) &&
    !("loginLogs" in scrubbed.config),
  "Mr. Cost payload scrubber removes all PII, secrets, internal IDs, and audit logs"
);

// ---------------------------------------------------------------------------
// TEST A: Batch-Based Raw Material Costing (Kangkung Celup & Multi-Ingredient)
// ---------------------------------------------------------------------------
console.log("\nTest A: Batch-Based Raw Material Costing");
const kangkungBatch = calculateBatchMaterialUnitCost(2, 10.0, 100);
assert(Math.abs(kangkungBatch.costPerPurchaseUnit - 5.0) < 1e-6, `Kangkung 2 kg @ RM10 -> RM5.00/kg (got ${kangkungBatch.costPerPurchaseUnit})`);
assert(Math.abs(kangkungBatch.costPerProductUnit - 0.1) < 1e-6, `Kangkung RM10 / 100 bowls -> RM0.10/bowl (got ${kangkungBatch.costPerProductUnit})`);

const batchConfigStd: KonfigurasiSistem = {
  ...testConfig,
  namaProduk: "Kangkung Celup",
  unitProduk: "mangkuk",
  unitPengeluaran: "mangkuk",
  kuantitiPengeluaranPiawai: 100,
  kuantitiPengeluaranSebenar: 100,
  sasaranKuantitiStandard: 100,
  kuantitiSebenarDijual: 100,
  hargaJualanStandard: 5.0,
  hargaJualanSebenar: 5.0,
};
const multiIngredients: BahanMentah[] = [
  {
    id: "bm-kangkung",
    nama: "Kangkung",
    unit: "kg",
    entryMode: "batch_total",
    stdBelianKuantiti: 2,
    stdJumlahHarga: 10.0,
    stdKuantitiPerUnit: 2,
    stdHargaPerUnit: 5.0,
    sebenarBelianKuantiti: 2,
    sebenarJumlahHarga: 10.0,
    sebenarKuantitiJumlah: 2,
    sebenarHargaPerUnit: 5.0,
  },
  {
    id: "bm-sotong",
    nama: "Sotong & Kuah",
    unit: "kg",
    entryMode: "batch_total",
    stdBelianKuantiti: 5,
    stdJumlahHarga: 100.0,
    stdKuantitiPerUnit: 5,
    stdHargaPerUnit: 20.0,
    sebenarBelianKuantiti: 5,
    sebenarJumlahHarga: 100.0,
    sebenarKuantitiJumlah: 5,
    sebenarHargaPerUnit: 20.0,
  },
];
const resolvedKangkungStd = resolveStandardMaterialBatchCost(multiIngredients[0]);
assert(Math.abs(resolvedKangkungStd.unitPrice - 5.0) < 1e-6, "resolveStandardMaterialBatchCost computes RM 5.00/kg");
assert(Math.abs(resolvedKangkungStd.batchCost - 10.0) < 1e-6, "resolveStandardMaterialBatchCost computes batch cost RM 10.00");
const stdBatchSummary = kiraRingkasanKosStandard(batchConfigStd, multiIngredients, [], [], []);
assert(Math.abs(stdBatchSummary.kosBahanKelompok - 110.0) < 1e-6, `Multi-ingredient batch material total = RM 110.00 (got ${stdBatchSummary.kosBahanKelompok})`);
assert(Math.abs(stdBatchSummary.bahanMentahSemangkuk - 1.1) < 1e-6, `Multi-ingredient unit cost = RM 1.10/bowl (got ${stdBatchSummary.bahanMentahSemangkuk})`);

// ---------------------------------------------------------------------------
// TEST B: Crew / Daily Wage Labour Costing
// ---------------------------------------------------------------------------
console.log("\nTest B: Crew / Daily Wage Labour Costing (No Double Multiplication)");
const crewCalc = calculateCrewLaborCost(3, 70, 8, 1);
assert(Math.abs(crewCalc.totalCost - 210.0) < 1e-6, `Crew cost: 3 × RM70 × 1 day = RM 210.00 (got ${crewCalc.totalCost})`);
assert(Math.abs(crewCalc.totalHours - 24.0) < 1e-6, `Crew hours: 3 × 8 hrs × 1 day = 24 hrs (got ${crewCalc.totalHours})`);
assert(Math.abs(crewCalc.effectiveHourlyRate - 8.75) < 1e-6, `Effective hourly rate: 210 / 24 = RM 8.75/hr (got ${crewCalc.effectiveHourlyRate})`);
assert(crewCalc.totalCost !== 1680, "Crew cost does NOT double-multiply daily wage by hours (not 1680)");

const crewLaborEntry: BuruhLangsung[] = [
  {
    id: "bl-crew-1",
    nama: "Kru Dapur",
    modKira: "pekerja_harian",
    stdBilanganPekerja: 3,
    stdUpahHarian: 70,
    stdJamSehari: 8,
    stdBilanganHari: 1,
    stdJamPerUnit: 24,
    stdKadarPerJam: 8.75,
    sebenarBilanganPekerja: 3,
    sebenarUpahHarian: 70,
    sebenarJamSehari: 8,
    sebenarBilanganHari: 1,
    sebenarJamJumlah: 24,
    sebenarKadarPerJam: 8.75,
  },
];
const resolvedCrewEntry = resolveStandardLaborEntry(crewLaborEntry[0]);
assert(Math.abs(resolvedCrewEntry.totalCost - 210.0) < 1e-6, "resolveStandardLaborEntry matches RM 210.00");
const stdCrewSummary = kiraRingkasanKosStandard(batchConfigStd, [], crewLaborEntry, [], []);
assert(Math.abs(stdCrewSummary.buruhLangsungSemangkuk - 2.1) < 1e-6, `Crew unit cost over 100 bowls = RM 2.10/bowl (got ${stdCrewSummary.buruhLangsungSemangkuk})`);

// ---------------------------------------------------------------------------
// TEST C: Actual Output Differs From Standard Output & Full Internal Precision
// ---------------------------------------------------------------------------
console.log("\nTest C: Actual Output Differs From Standard Output (Std 100 vs Act 90)");
const actDiffOutputConfig: KonfigurasiSistem = {
  ...batchConfigStd,
  kuantitiPengeluaranPiawai: 100,
  kuantitiPengeluaranSebenar: 90,
  kuantitiSebenarDijual: 90,
};
const actDiffSummary = kiraRingkasanKosSebenar(actDiffOutputConfig, multiIngredients, [], [], []);
const expectedUnitMat = 110 / 90; // 1.2222222222...
assert(Math.abs(actDiffSummary.kuantitiKelompok - 90) < 1e-6, `Actual batch output respects 90 bowls (got ${actDiffSummary.kuantitiKelompok})`);
assert(Math.abs(actDiffSummary.bahanMentahSemangkuk - expectedUnitMat) < 1e-6, `Actual unit cost preserves full precision 110/90 = ${actDiffSummary.bahanMentahSemangkuk}`);
assert(actDiffSummary.bahanMentahSemangkuk > 1.222, "Actual unit cost is NOT prematurely rounded to 1.22");
assert(formatCurrencyRM(actDiffSummary.bahanMentahSemangkuk) === "RM 1.22", `Display formatting rounds cleanly to 'RM 1.22' (got '${formatCurrencyRM(actDiffSummary.bahanMentahSemangkuk)}')`);
assert(Math.abs(actDiffSummary.jumlahKosBerubahMingguan - 110.0) < 1e-4, `Multiplying back by 90 yields RM 110.00 without rounding drift (got ${actDiffSummary.jumlahKosBerubahMingguan})`);

// ---------------------------------------------------------------------------
// TEST D: Break-Even Point (BEP) Extended Edge Cases
// ---------------------------------------------------------------------------
console.log("\nTest D: Break-Even Point (BEP) Whole-Unit Ceiling, Zero FC & Unattainable Cases");
const bepExact = kiraAnalisisBEP(400, 10, 6, 150);
assert(bepExact.isAttainable === true && Math.abs(bepExact.marginCarumanMangkuk - 4) < 1e-6, "FC=400, P=10, V=6 -> CM=4");
assert(bepExact.bepMangkuk === 100 && Math.abs(bepExact.bepRM - 1000) < 1e-6, `Exact BEP: 100 units, RM 1,000 (got ${bepExact.bepMangkuk} units, RM ${bepExact.bepRM})`);

const bepCeil = kiraAnalisisBEP(100, 10, 7, 50); // CM = 3, 100/3 = 33.333... -> ceil = 34
assert(bepCeil.bepMangkuk === 34 && Math.abs(bepCeil.bepRM - 340) < 1e-6, `Fractional BEP rounds UP: 100/3 -> 34 units, RM 340 (got ${bepCeil.bepMangkuk} units, RM ${bepCeil.bepRM})`);

const bepZeroFc = kiraAnalisisBEP(0, 10, 6, 50);
assert(bepZeroFc.isAttainable === true && bepZeroFc.bepMangkuk === 0 && bepZeroFc.bepRM === 0, "Zero FC with CM > 0 gives BEP = 0 units, RM 0");

const bepZeroCm = kiraAnalisisBEP(400, 6, 6, 50);
assert(bepZeroCm.isAttainable === false && bepZeroCm.status === "zero_margin" && bepZeroCm.bepMangkuk === 0, "P=6, V=6 gives unattainable 'zero_margin'");

const bepNegCm = kiraAnalisisBEP(400, 5, 6, 50);
assert(bepNegCm.isAttainable === false && bepNegCm.status === "negative_margin" && bepNegCm.bepMangkuk === 0, "P=5, V=6 gives unattainable 'negative_margin'");

// ---------------------------------------------------------------------------
// TEST E: Variance Direction & Sign Convention (Standard - Actual)
// ---------------------------------------------------------------------------
console.log("\nTest E: Variance Sign Convention (Standard - Actual => +F / -U / 0Z)");
const varUnfav = 500 - 550;
assert(varUnfav === -50 && getVarianceCode(varUnfav) === "U", `Std 500 vs Act 550 => -50 ('U')`);
const varFav = 500 - 450;
assert(varFav === 50 && getVarianceCode(varFav) === "F", `Std 500 vs Act 450 => +50 ('F')`);
const varZero = 500 - 500;
assert(varZero === 0 && getVarianceCode(varZero) === "Z", `Std 500 vs Act 500 => 0 ('Z')`);

// Sub-variance reconciliation: MPV + MQV === DMV, LRV + LEV === DLV
const matVarTestItems: BahanMentah[] = [
  {
    id: "bm-var-1",
    nama: "Mi Kuning",
    unit: "kg",
    stdKuantitiPerUnit: 10, // per 100 bowls = 0.1 kg/bowl
    stdHargaPerUnit: 5.0,
    sebenarKuantitiJumlah: 12, // per 90 bowls
    sebenarHargaPerUnit: 5.5,
  },
];
const matVarRes = analisisVariansBahan(90, matVarTestItems, 100, 90);
assert(Math.abs((matVarRes[0].variansHarga + matVarRes[0].variansPenggunaan) - matVarRes[0].variansJumlah) < 1e-6, "MPV + MQV === DMV");
assert(matVarRes[0].keadaanJumlah === "U" && matVarRes[0].variansJumlah < 0, `Higher qty & price yields negative Unfavourable material variance (${matVarRes[0].variansJumlah})`);

const labVarTestItems: BuruhLangsung[] = [
  {
    id: "bl-var-1",
    nama: "Tukang Masak",
    unitMasa: "jam",
    stdJamPerUnit: 10, // per 100 bowls
    stdKadarPerJam: 12.0,
    sebenarJamJumlah: 8, // per 90 bowls (faster)
    sebenarKadarPerJam: 11.0, // lower rate
  },
];
const labVarRes = analisisVariansBuruh(90, labVarTestItems, 100, 90);
assert(Math.abs((labVarRes[0].variansKadar + labVarRes[0].variansKecekapan) - labVarRes[0].variansJumlah) < 1e-6, "LRV + LEV === DLV");
assert(labVarRes[0].keadaanJumlah === "F" && labVarRes[0].variansJumlah > 0, `Lower hours & rate yields positive Favourable labour variance (${labVarRes[0].variansJumlah})`);

// ---------------------------------------------------------------------------
// TEST F: Financial Statement Reconciliation, MOH Allocation & Guardrails
// ---------------------------------------------------------------------------
console.log("\nTest F: Financial Statement Reconciliation, MOH Allocation & Edge-Case Guards");
const mohBerubahTest: OverheadBerubah[] = [
  {
    id: "oh-elec",
    nama: "Elektrik Dapur",
    kategori: "electricity",
    asasAgihan: "per_batch",
    pengelasan: "manufacturing",
    stdKosPerUnit: 30.0,
    sebenarKosJumlah: 36.0,
  },
  {
    id: "oh-pack",
    nama: "Mangkuk & Sudu",
    kategori: "other",
    asasAgihan: "per_unit",
    pengelasan: "manufacturing",
    stdKosPerUnit: 0.25,
    sebenarKosJumlah: 0.30,
  },
  {
    id: "oh-gas-hr",
    nama: "Gas Memasak",
    kategori: "gas",
    asasAgihan: "per_hour",
    pengelasan: "manufacturing",
    stdKosPerUnit: 1.5, // RM 1.50 per labour hour
    sebenarKosJumlah: 1.5,
  },
];
const mohTetapTest: OverheadTetap[] = [
  {
    id: "fx-sewa-kilang",
    nama: "Sewa Dapur Pengeluaran",
    kategori: "rental",
    asasAgihan: "fixed_weekly",
    pengelasan: "manufacturing",
    stdKosMingguan: 120.0,
    sebenarKosJumlah: 120.0,
  },
  {
    id: "fx-admin",
    nama: "Pemasaran & Pentadbiran",
    kategori: "other",
    asasAgihan: "fixed_weekly",
    pengelasan: "operating",
    stdKosMingguan: 80.0,
    sebenarKosJumlah: 95.0,
  },
];

const stmtConfig: KonfigurasiSistem = {
  ...batchConfigStd,
  kuantitiPengeluaranPiawai: 100,
  kuantitiPengeluaranSebenar: 90,
  sasaranKuantitiStandard: 100,
  kuantitiSebenarDijual: 90,
  hargaJualanStandard: 7.0,
  hargaJualanSebenar: 7.0,
};

const stmt = kiraPenyataKewangan(stmtConfig, multiIngredients, crewLaborEntry, mohBerubahTest, mohTetapTest);

// Standard MOH check: 30 (per_batch) + 0.25*100 (25, per_unit) + 1.5*24 (36, per_hour) = 91
assert(Math.abs(stmt.standard.variableMoh - 91.0) < 1e-4, `Standard Variable MOH = RM 91.00 (got ${stmt.standard.variableMoh})`);
// Actual MOH check: 36 (per_batch) + 0.30*90 (27, per_unit) + 1.5*24 (36, per_hour) = 99
assert(Math.abs(stmt.actual.variableMoh - 99.0) < 1e-4, `Actual Variable MOH = RM 99.00 (got ${stmt.actual.variableMoh})`);

// Strict accounting reconciliation on both Standard and Actual sides
assert(Math.abs(decSub(stmt.standard.revenue, stmt.standard.cogs) - stmt.standard.grossProfit) < 1e-4, "Standard: Revenue - COGS === Gross Profit");
assert(Math.abs(decSub(stmt.standard.grossProfit, stmt.standard.operatingExpenses) - stmt.standard.netProfit) < 1e-4, "Standard: Gross Profit - OpEx === Net Profit");
assert(Math.abs(decSub(stmt.standard.revenue, stmt.standard.totalVariableCosts) - stmt.standard.contributionMargin) < 1e-4, "Standard: Revenue - Total Variable Costs === Contribution Margin");
assert(Math.abs(decSub(stmt.standard.contributionMargin, stmt.standard.totalFixedCosts) - stmt.standard.netProfit) < 1e-4, "Standard: Contribution Margin - Total Fixed Costs === Net Profit");
assert(Math.abs(stmt.standard.netProfit - stmt.stdSummary.untungBersihMingguan) < 1e-4, "Standard: Statement Net Profit === Summary Net Profit");

assert(Math.abs(decSub(stmt.actual.revenue, stmt.actual.cogs) - stmt.actual.grossProfit) < 1e-4, "Actual: Revenue - COGS === Gross Profit");
assert(Math.abs(decSub(stmt.actual.grossProfit, stmt.actual.operatingExpenses) - stmt.actual.netProfit) < 1e-4, "Actual: Gross Profit - OpEx === Net Profit");
assert(Math.abs(decSub(stmt.actual.revenue, stmt.actual.totalVariableCosts) - stmt.actual.contributionMargin) < 1e-4, "Actual: Revenue - Total Variable Costs === Contribution Margin");
assert(Math.abs(decSub(stmt.actual.contributionMargin, stmt.actual.totalFixedCosts) - stmt.actual.netProfit) < 1e-4, "Actual: Contribution Margin - Total Fixed Costs === Net Profit");
assert(Math.abs(stmt.actual.netProfit - stmt.actSummary.untungBersihMingguan) < 1e-4, "Actual: Statement Net Profit === Summary Net Profit");

// MOH Variance tests
const varMohRes = analisisVariansOverheadBerubah(90, mohBerubahTest, 100, 90, 24, 24);
const fixedMohRes = analisisVariansOverheadTetap(mohTetapTest);
assert(varMohRes.length === 3 && fixedMohRes.length === 2, "MOH variance engine evaluates all variable and fixed overhead items");
assert(Math.abs(fixedMohRes[1].variansPerbelanjaan - (-15.0)) < 1e-6 && fixedMohRes[1].keadaan === "U", "Fixed overhead variance: RM 80 budget - RM 95 actual = -RM 15.00 ('U')");

// Zero-division & negative-input guards
const zeroBatch = calculateBatchMaterialUnitCost(-5, -10, 0);
assert(zeroBatch.costPerPurchaseUnit === 0 && zeroBatch.costPerProductUnit === 0, "Negative/zero batch inputs safely return 0 without NaN/Infinity");
const zeroConfigSummary = kiraRingkasanKosSebenar(
  { ...stmtConfig, kuantitiPengeluaranSebenar: 0, kuantitiSebenarDijual: 0, hargaJualanSebenar: NaN as unknown as number },
  multiIngredients,
  crewLaborEntry,
  mohBerubahTest,
  mohTetapTest
);
assert(Number.isFinite(zeroConfigSummary.kosPenuhSeunit) && zeroConfigSummary.kosPenuhSeunit === 0, "Zero actual batch output & NaN price safely yield finite 0 unit cost");

// ---------------------------------------------------------------------------
// TEST G: Bilingual Dictionary Parity, Terminology Standards & Formatting
// ---------------------------------------------------------------------------
console.log("\nTest G: Bilingual Dictionary Parity, Accounting Terminology & Localization");
const enDict = getTranslation("en");
const msDict = getTranslation("ms");

function collectLeafStrings(obj: Record<string, any>, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const keyPath = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") {
      out[keyPath] = v;
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      Object.assign(out, collectLeafStrings(v, keyPath));
    }
  }
  return out;
}

const enLeaves = collectLeafStrings(enDict);
const msLeaves = collectLeafStrings(msDict);
const missingInMs = Object.keys(enLeaves).filter((k) => !(k in msLeaves));
const missingInEn = Object.keys(msLeaves).filter((k) => !(k in enLeaves));
assert(missingInMs.length === 0 && missingInEn.length === 0, `EN & BM translation dictionaries have 100% key parity (missingInMs=${missingInMs.length}, missingInEn=${missingInEn.length})`);

const msAllText = Object.values(msLeaves).join("\n");
const enAllText = Object.values(enLeaves).join("\n");
assert(!/\bKos Standard\b/i.test(msAllText), "BM dictionary avoids 'Kos Standard' (uses 'Kos Piawai')");
assert(!/\bMargin Caruman\b/i.test(msAllText), "BM dictionary avoids 'Margin Caruman' (uses 'Margin Sumbangan')");
assert(!/\bPersediaan Umum\b/i.test(msAllText), "BM dictionary avoids 'Persediaan Umum' (uses 'Tetapan Umum')");
assert(!/\bLabor\b/.test(enAllText), "EN dictionary uses Commonwealth 'Labour' instead of US 'Labor'");
assert(!/\bFavorable\b|\bUnfavorable\b/.test(enAllText), "EN dictionary uses 'Favourable'/'Unfavourable'");

const testDate = new Date("2026-12-14T12:00:00Z");
const bmDateStr = formatLocalizedDate(testDate, "ms");
const enDateStr = formatLocalizedDate(testDate, "en");
assert(bmDateStr.includes("Disember") && bmDateStr.includes("2026"), `BM date uses full month name ('14 Disember 2026', got '${bmDateStr}')`);
assert(enDateStr.includes("December") && enDateStr.includes("2026"), `EN date uses full month name ('14 December 2026', got '${enDateStr}')`);
assert(formatCurrencyRM(1250) === "RM 1,250.00" && formatCurrencyRM(0) === "RM 0.00", "Currency formatting enforces 'RM 0.00' spacing");

const enCtx = buildSafeBusinessContextBlock({
  language: "en",
  message: "Calculate my cost",
  currency: "RM",
  productName: "Mee Celup",
  unitLabel: "bowls",
  Q_std: 250,
  P_std: 7,
  Q_act: 250,
  P_act: 7,
  dmPerUnitStd: 4.31,
  dlPerUnitStd: 1.58,
  vohPerUnitStd: 0,
  varCostPerUnitStd: 5.89,
  totalFohStd: 50,
  fullCostPerUnitStd: 6.09,
  cmPerUnitStd: 1.11,
  cmRatioStd: 15.9,
  bepUnitsStd: 45,
  bepRevenueStd: 315,
  pricing30: 8.7,
  pricing35: 9.37,
  pricing40: 10.15,
});
assert(enCtx.contextBlock.includes("Direct Labour/Unit") && enCtx.contextBlock.includes("Contribution Margin/Unit"), "EN Mr. Cost context uses standardized English terminology");

const msCtx = buildSafeBusinessContextBlock({
  language: "ms",
  message: "Kira kos produk saya",
  currency: "RM",
  productName: "Mee Celup",
  unitLabel: "mangkuk",
  Q_std: 250,
  P_std: 7,
  Q_act: 250,
  P_act: 7,
  dmPerUnitStd: 4.31,
  dlPerUnitStd: 1.58,
  vohPerUnitStd: 0,
  varCostPerUnitStd: 5.89,
  totalFohStd: 50,
  fullCostPerUnitStd: 6.09,
  cmPerUnitStd: 1.11,
  cmRatioStd: 15.9,
  bepUnitsStd: 45,
  bepRevenueStd: 315,
  pricing30: 8.7,
  pricing35: 9.37,
  pricing40: 10.15,
});
assert(msCtx.contextBlock.includes("Kuantiti Piawai") && msCtx.contextBlock.includes("Margin Sumbangan/Unit"), "BM Mr. Cost context uses standardized Bahasa Melayu terminology");

const enBlocked = validateMrCostOutput("See Company Secret DB", [{ databaseId: "secret_db", companyName: "Company Secret DB" }], ["Mee Celup"], "en");
const msBlocked = validateMrCostOutput("Lihat Company Secret DB", [{ databaseId: "secret_db", companyName: "Company Secret DB" }], ["Mee Celup"], "ms");
assert(enBlocked.blocked && enBlocked.safeText === getOutputBoundaryReplacementText("en"), "EN output boundary returns English message");
assert(msBlocked.blocked && msBlocked.safeText === getOutputBoundaryReplacementText("ms"), "BM output boundary returns Malay message");

// ---------------------------------------------------------------------------
// Test H: Cloudflare Worker /api/databases/data & Firestore REST Sync Guards
// ---------------------------------------------------------------------------
console.log("\nTest H: Cloudflare Worker /api/databases/data & Firestore Sync Guards");

assert(
  sanitizeFirestoreDocId("Sabaidee Siah! 2026") === "Sabaidee_Siah__2026",
  "sanitizeFirestoreDocId replaces spaces & special chars identically to client sync"
);
assert(
  isValidDbKey("pengekosan_company_db_sabaidee_siah") &&
    isValidDbKey("pengekosan_userdb_uid123:main") &&
    !isValidDbKey("") &&
    !isValidDbKey("bad db/key") &&
    !isValidDbKey("a".repeat(129)),
  "isValidDbKey enforces safe key format and length bounds"
);

assert(
  canEdgeActorAccessDatabase(
    { uid: "user_a", dbKey: "company_a_db", role: "admin", isVerifiedDeveloper: false },
    "company_a_db"
  ),
  "Non-developer can access own assigned company dbKey"
);
assert(
  canEdgeActorAccessDatabase(
    { uid: "user_a", dbKey: "company_a_db", role: "admin", isVerifiedDeveloper: false },
    "pengekosan_userdb_user_a"
  ),
  "Non-developer can access own pengekosan_userdb_<uid>"
);
assert(
  !canEdgeActorAccessDatabase(
    { uid: "user_a", dbKey: "company_a_db", role: "admin", isVerifiedDeveloper: false },
    "company_b_db"
  ) &&
    !canEdgeActorAccessDatabase(
      { uid: "user_a", dbKey: "company_a_db", role: "admin", isVerifiedDeveloper: false },
      "pengekosan_dev_sandbox_db"
    ),
  "Non-developer is blocked from Company B database and developer sandbox"
);
assert(
  canEdgeActorAccessDatabase(
    { uid: "dev_1", dbKey: "pengekosan_dev_sandbox_db", role: "developer", isVerifiedDeveloper: true },
    "company_b_db"
  ),
  "Verified developer can read any valid company database"
);

const sampleDoc = {
  id: "company_a_db",
  count: 250,
  price: 7.5,
  active: true,
  empty: null,
  badNum: Number.NaN,
  infNum: Number.POSITIVE_INFINITY,
  tags: ["mee", 2, { nested: true }],
};
const fsEncoded = { fields: toFirestoreValue(sampleDoc).mapValue.fields };
const fsDecoded = fromFirestoreDocument(fsEncoded);
assert(
  fsDecoded.id === "company_a_db" &&
    fsDecoded.count === 250 &&
    fsDecoded.price === 7.5 &&
    fsDecoded.active === true &&
    fsDecoded.empty === null &&
    fsDecoded.badNum === 0 &&
    fsDecoded.infNum === 0 &&
    Array.isArray(fsDecoded.tags) &&
    fsDecoded.tags[2]?.nested === true,
  "Firestore REST value encode/decode round-trips types safely and guards NaN/Infinity"
);

const allowedCompanyKeys = new Set([
  "id",
  "dbKey",
  "companyName",
  "ownerId",
  "updatedAt",
  "activeProductId",
  "config",
  "templates",
  "version",
  "savedAt",
  "bahanMentah",
  "buruhLangsung",
  "overheadBerubah",
  "overheadTetap",
  "isDevSandbox",
]);
const sanitizedCompany = sanitizeCompanyPayloadForFirestore(
  {
    companyName: "Sabaidee Siah",
    extraInjectedField: "must-be-dropped",
    isDevSandbox: true,
    activeProductId: "mee-celup",
    config: {
      namaSyarikat: "Sabaidee Siah",
      password: "secret",
      passwordHash: "hash",
      salt: "salt",
      kataLaluanLogMasuk: "pw",
    },
    templates: [
      {
        id: "t1",
        konfigurasi: { password: "p", passwordHash: "h", salt: "s", kataLaluanLogMasuk: "pw2" },
      },
    ],
    bahanMentah: Array.from({ length: 1005 }, (_, i) => ({ id: i })),
  },
  {
    sanitizedId: "company_a_db",
    dbKey: "company_a_db",
    ownerId: "user_a",
    fallbackCompanyName: "Fallback",
  }
);
const extraSanitizedKeys = Object.keys(sanitizedCompany).filter((k) => !allowedCompanyKeys.has(k));
assert(
  extraSanitizedKeys.length === 0 &&
    !("extraInjectedField" in sanitizedCompany) &&
    !("password" in sanitizedCompany.config) &&
    !("passwordHash" in sanitizedCompany.config) &&
    !("salt" in sanitizedCompany.config) &&
    sanitizedCompany.config.kataLaluanLogMasuk === "" &&
    !("passwordHash" in sanitizedCompany.templates[0].konfigurasi) &&
    sanitizedCompany.templates[0].konfigurasi.kataLaluanLogMasuk === "" &&
    sanitizedCompany.isDevSandbox === false &&
    sanitizedCompany.bahanMentah.length === 1000,
  "sanitizeCompanyPayloadForFirestore enforces firestore.rules schema, strips credentials, and blocks non-sandbox flag"
);

async function runEdgeWorkerIntegrationTests() {
  const testEnv = {
    SESSION_SECRET: "test-edge-secret-for-validation-only",
    FIRESTORE_PROJECT_ID: "reflecting-booth-740ks",
    FIRESTORE_DATABASE_ID: "ai-studio-remixsmartcostpr-940297e1-af61-42e5-8469-9bca8d60c481",
  } as any;
  const origin = "https://smartcost-pro.smartcost.workers.dev";

  // 1. Unauthenticated GET/PUT -> 401
  const unauthGet = await edgeWorker.fetch(
    new Request(`${origin}/api/databases/data?databaseId=company_a_db`, { method: "GET" }),
    testEnv
  );
  const unauthPut = await edgeWorker.fetch(
    new Request(`${origin}/api/databases/data`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ databaseId: "company_a_db", data: {} }),
    }),
    testEnv
  );
  assert(
    unauthGet.status === 401 && unauthPut.status === 401,
    `Unauthenticated GET/PUT /api/databases/data rejected with 401 (got ${unauthGet.status}/${unauthPut.status})`
  );

  // 2. Mint Edge session trying to hijack DEV_SANDBOX_DB_ID -> sandbox key rejected
  const mintResp = await edgeWorker.fetch(
    new Request(`${origin}/api/auth/edge-session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: "user_a",
        username: "usera",
        role: "admin",
        companyName: "Company A",
        dbKey: "pengekosan_dev_sandbox_db",
      }),
    }),
    testEnv
  );
  const mintJson: any = await mintResp.json();
  assert(
    mintResp.status === 200 &&
      mintJson.activeDbKey !== "pengekosan_dev_sandbox_db" &&
      mintJson.isVerifiedDeveloper === false,
    "POST /api/auth/edge-session blocks sandbox hijack and developer escalation"
  );
  const userAToken: string = mintJson.sessionToken;
  const userACsrf: string = mintJson.csrfToken;
  const userADbKey: string = mintJson.activeDbKey;

  // 3. Authenticated standalone session without Firebase token -> clean 200 local-cache (NOT 503)
  const localGetResp = await edgeWorker.fetch(
    new Request(`${origin}/api/databases/data?databaseId=${encodeURIComponent(userADbKey)}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${userAToken}` },
    }),
    testEnv
  );
  const localGetJson: any = await localGetResp.json();
  assert(
    localGetResp.status === 200 &&
      localGetJson.syncProvider === "local-cache" &&
      localGetJson.found === false,
    `GET /api/databases/data without Firebase token returns 200 local-cache instead of 503 (got ${localGetResp.status})`
  );

  const localPutResp = await edgeWorker.fetch(
    new Request(`${origin}/api/databases/data`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${userAToken}`,
        "X-CSRF-Token": userACsrf,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ databaseId: userADbKey, data: { companyName: "Company A" } }),
    }),
    testEnv
  );
  const localPutJson: any = await localPutResp.json();
  assert(
    localPutResp.status === 200 &&
      localPutJson.syncProvider === "local-cache" &&
      localPutJson.persisted === false &&
      localPutJson.requiresFirebaseAuth === true,
    `PUT /api/databases/data without Firebase token returns honest 200 local-cache (got ${localPutResp.status})`
  );

  // 4. Cross-tenant isolation on /api/databases/data, /active, and /register
  const crossGet = await edgeWorker.fetch(
    new Request(`${origin}/api/databases/data?databaseId=company_b_db`, {
      method: "GET",
      headers: { Authorization: `Bearer ${userAToken}` },
    }),
    testEnv
  );
  const crossPut = await edgeWorker.fetch(
    new Request(`${origin}/api/databases/data`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${userAToken}`,
        "X-CSRF-Token": userACsrf,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ databaseId: "company_b_db", data: { companyName: "Hacked" } }),
    }),
    testEnv
  );
  const crossActive = await edgeWorker.fetch(
    new Request(`${origin}/api/databases/active`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${userAToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ databaseId: "company_b_db" }),
    }),
    testEnv
  );
  const crossRegister = await edgeWorker.fetch(
    new Request(`${origin}/api/databases/register`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${userAToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ databaseId: "company_b_db", companyName: "Company B" }),
    }),
    testEnv
  );
  assert(
    crossGet.status === 403 &&
      crossPut.status === 403 &&
      crossActive.status === 403 &&
      crossRegister.status === 403,
    `Cross-tenant Company B access blocked (403) across data/active/register (got ${crossGet.status}/${crossPut.status}/${crossActive.status}/${crossRegister.status})`
  );

  // 5. Auditor role read-only enforcement
  const audMintResp = await edgeWorker.fetch(
    new Request(`${origin}/api/auth/edge-session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: "auditor_1",
        username: "auditor1",
        role: "auditor",
        companyName: "Company A",
        dbKey: "company_a_db",
      }),
    }),
    testEnv
  );
  const audMint: any = await audMintResp.json();
  const audPut = await edgeWorker.fetch(
    new Request(`${origin}/api/databases/data`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${audMint.sessionToken}`,
        "X-CSRF-Token": audMint.csrfToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ databaseId: "company_a_db", data: { companyName: "Company A" } }),
    }),
    testEnv
  );
  assert(audPut.status === 403, `Auditor PUT /api/databases/data blocked with 403 (got ${audPut.status})`);

  // 6. Real RS256 Firebase ID token -> mocked Firestore REST API v1 GET & PUT round-trip + 429 pre-read abort
  const rsaPair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"]
  );
  const pubJwk = (await crypto.subtle.exportKey("jwk", rsaPair.publicKey)) as Record<string, any>;
  const kid = "test-kid-smartcost-1";
  const b64url = (input: Uint8Array | string) => {
    const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
    return Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  };
  const nowSec = Math.floor(Date.now() / 1000);
  const jwtHeader = b64url(JSON.stringify({ alg: "RS256", kid, typ: "JWT" }));
  const jwtPayload = b64url(
    JSON.stringify({
      aud: testEnv.FIRESTORE_PROJECT_ID,
      iss: `https://securetoken.google.com/${testEnv.FIRESTORE_PROJECT_ID}`,
      sub: "user_a",
      user_id: "user_a",
      email: "usera@example.com",
      email_verified: true,
      iat: nowSec - 10,
      exp: nowSec + 3600,
    })
  );
  const sigBuf = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    rsaPair.privateKey,
    new TextEncoder().encode(`${jwtHeader}.${jwtPayload}`)
  );
  const fbIdToken = `${jwtHeader}.${jwtPayload}.${b64url(new Uint8Array(sigBuf))}`;

  let capturedPatchBody: any = null;
  let capturedPatchUrl = "";
  let simulatePreRead429 = false;
  let mockExistingDbKey = userADbKey;
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const reqUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (reqUrl.includes("googleapis.com/service_accounts/v1/jwk/securetoken")) {
      return new Response(JSON.stringify({ keys: [{ ...pubJwk, kid, use: "sig", alg: "RS256" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=300" },
      });
    }
    if (reqUrl.includes("firestore.googleapis.com/v1/")) {
      const method = (init?.method || "GET").toUpperCase();
      if (method === "GET") {
        if (simulatePreRead429) {
          return new Response(JSON.stringify({ error: { message: "Quota exceeded" } }), { status: 429 });
        }
        return new Response(
          JSON.stringify({
            fields: toFirestoreValue({
              id: userADbKey,
              dbKey: mockExistingDbKey,
              ownerId: "user_a",
              companyName: "Company A",
              updatedAt: "2026-12-30T00:00:00.000Z",
              templates: [{ id: "mee-celup", nama: "Mee Celup" }],
              overheadTetap: [{ id: "sewa", nama: "Sewa Kedai", amaun: 500 }],
            }).mapValue.fields,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (method === "PATCH") {
        capturedPatchUrl = reqUrl;
        capturedPatchBody = JSON.parse(String(init?.body || "{}"));
        return new Response(JSON.stringify({ name: reqUrl }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
    }
    throw new Error(`Unexpected fetch in test: ${reqUrl}`);
  }) as typeof fetch;

  try {
    const fsGetResp = await edgeWorker.fetch(
      new Request(`${origin}/api/databases/data?databaseId=${encodeURIComponent(userADbKey)}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${userAToken}`,
          "X-Firebase-Id-Token": fbIdToken,
        },
      }),
      testEnv
    );
    const fsGetJson: any = await fsGetResp.json();
    assert(
      fsGetResp.status === 200 &&
        fsGetJson.syncProvider === "firestore" &&
        fsGetJson.found === true &&
        fsGetJson.data?.companyName === "Company A" &&
        fsGetJson.data?.templates?.[0]?.id === "mee-celup",
      "GET /api/databases/data with valid Firebase ID token reads & decodes Firestore doc"
    );

    // Partial payload missing templates must be rejected with 400 and never issue PATCH
    capturedPatchBody = null;
    const fsPartialResp = await edgeWorker.fetch(
      new Request(`${origin}/api/databases/data`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${userAToken}`,
          "X-Firebase-Id-Token": fbIdToken,
          "X-CSRF-Token": userACsrf,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          databaseId: userADbKey,
          data: { companyName: "Partial Update Only", config: {} },
        }),
      }),
      testEnv
    );
    assert(
      fsPartialResp.status === 400 && capturedPatchBody === null,
      "PUT /api/databases/data rejects partial payload missing templates (400) without PATCH"
    );

    // Mismatched existing dbKey must be rejected with 409 and never issue PATCH
    capturedPatchBody = null;
    mockExistingDbKey = "other_company_db";
    const fsMismatchResp = await edgeWorker.fetch(
      new Request(`${origin}/api/databases/data`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${userAToken}`,
          "X-Firebase-Id-Token": fbIdToken,
          "X-CSRF-Token": userACsrf,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          databaseId: userADbKey,
          data: {
            companyName: "Company A Updated",
            config: {},
            templates: [{ id: "mee-celup", nama: "Mee Celup" }],
          },
        }),
      }),
      testEnv
    );
    mockExistingDbKey = userADbKey;
    assert(
      fsMismatchResp.status === 409 && capturedPatchBody === null,
      "PUT /api/databases/data rejects mismatched existing dbKey (409) without PATCH"
    );

    // Full payload omitting overheadTetap preserves existing overheadTetap & sends updateMask.fieldPaths
    capturedPatchBody = null;
    capturedPatchUrl = "";
    const fsPutResp = await edgeWorker.fetch(
      new Request(`${origin}/api/databases/data`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${userAToken}`,
          "X-Firebase-Id-Token": fbIdToken,
          "X-CSRF-Token": userACsrf,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          databaseId: userADbKey,
          data: {
            ownerId: "attacker_override",
            companyName: "Company A Updated",
            config: { passwordHash: "drop-me", kataLaluanLogMasuk: "drop-me" },
            templates: [{ id: "mee-celup", nama: "Mee Celup" }],
          },
        }),
      }),
      testEnv
    );
    const fsPutJson: any = await fsPutResp.json();
    const patchedDecoded = fromFirestoreDocument(capturedPatchBody);
    assert(
      fsPutResp.status === 200 &&
        fsPutJson.syncProvider === "firestore" &&
        fsPutJson.persisted === true &&
        capturedPatchUrl.includes("updateMask.fieldPaths=") &&
        patchedDecoded.ownerId === "user_a" &&
        !("passwordHash" in patchedDecoded.config) &&
        patchedDecoded.config.kataLaluanLogMasuk === "" &&
        Array.isArray(patchedDecoded.overheadTetap) &&
        patchedDecoded.overheadTetap.length === 1 &&
        patchedDecoded.overheadTetap[0].id === "sewa",
      "PUT /api/databases/data uses updateMask, preserves ownerId & omitted arrays, and strips secrets"
    );

    capturedPatchBody = null;
    simulatePreRead429 = true;
    const fs429Resp = await edgeWorker.fetch(
      new Request(`${origin}/api/databases/data`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${userAToken}`,
          "X-Firebase-Id-Token": fbIdToken,
          "X-CSRF-Token": userACsrf,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          databaseId: userADbKey,
          data: {
            companyName: "Company A",
            config: {},
            templates: [{ id: "mee-celup", nama: "Mee Celup" }],
          },
        }),
      }),
      testEnv
    );
    assert(
      fs429Resp.status === 429 && capturedPatchBody === null,
      "PUT /api/databases/data aborts cleanly on pre-read 429 without issuing blind PATCH"
    );
  } finally {
    globalThis.fetch = origFetch;
  }
}

await runEdgeWorkerIntegrationTests();

// I. Cross-Device Real-Time Cloud Auth & Sync Architecture Tests
console.log("\n[Test I] Cloud Auth Helpers, Tombstones, Comparison & Worker Firebase REST Auth...");
async function runCloudSyncArchitectureTests() {
  const {
    normalizeUsernameKey,
    usernameToAuthEmail,
    resolveFirebaseAuthEmail,
    isSyntheticAuthEmail,
  } = await import("../src/utils/cloudAuth");
  const {
    collectDeletedIds,
    applyTombstonesToCompanyDb,
    compareLocalAndCloudDb,
  } = await import("../src/utils/firestoreSync");

  assert(
    normalizeUsernameKey("Sabaidee Siah") === "sabaidee_siah" &&
      normalizeUsernameKey("  Ali.Maju-01 ") === "ali_maju-01",
    "normalizeUsernameKey normalizes spaces, dots, and casing deterministically"
  );
  assert(
    usernameToAuthEmail("Sabaidee Siah") === "sabaidee_siah@users.smartcost.app" &&
      isSyntheticAuthEmail("sabaidee_siah@users.smartcost.app") === true &&
      isSyntheticAuthEmail("owner@company.com") === false,
    "usernameToAuthEmail creates deterministic synthetic email flagged as synthetic"
  );
  assert(
    resolveFirebaseAuthEmail({ username: "Sabaidee Siah", email: "" }) ===
      "sabaidee_siah@users.smartcost.app" &&
      resolveFirebaseAuthEmail({ username: "Sabaidee Siah", email: "Boss@Shop.my" }) ===
        "boss@shop.my",
    "resolveFirebaseAuthEmail prefers explicit real email and falls back to username mapping"
  );

  // Tombstones: collect deletions, apply across devices, clear when restored
  const prevDb = {
    updatedAt: "2026-12-31T01:00:00.000Z",
    templates: [{ id: "t1" }, { id: "t2" }],
    bahanMentah: [{ id: "b1", nama: "Tepung" }, { id: "b2", nama: "Gula" }],
    buruhLangsung: [{ id: "l1" }],
    overheadBerubah: [],
    overheadTetap: [],
  };
  const nextDb = {
    updatedAt: "2026-12-31T02:00:00.000Z",
    templates: [{ id: "t1" }],
    bahanMentah: [{ id: "b1", nama: "Tepung" }],
    buruhLangsung: [{ id: "l1" }],
    overheadBerubah: [],
    overheadTetap: [],
  };
  const tombstones = collectDeletedIds(prevDb, nextDb, {});
  assert(
    Boolean(tombstones["tpl:t2"]) && Boolean(tombstones["bm:b2"]) && !tombstones["bm:b1"],
    "collectDeletedIds records deletion tombstones for removed templates & items"
  );
  const reconciled = applyTombstonesToCompanyDb({
    ...prevDb,
    deletedIds: tombstones,
  });
  assert(
    reconciled.templates.length === 1 &&
      reconciled.templates[0].id === "t1" &&
      reconciled.bahanMentah.length === 1 &&
      reconciled.bahanMentah[0].id === "b1",
    "applyTombstonesToCompanyDb strips deleted templates/items so they never resurrect"
  );
  const restored = collectDeletedIds(nextDb, { ...nextDb, bahanMentah: [{ id: "b1" }, { id: "b2" }] }, tombstones);
  assert(
    !restored["bm:b2"] && Boolean(restored["tpl:t2"]),
    "collectDeletedIds clears tombstone when an item is intentionally restored/re-created"
  );

  // Local vs Cloud comparison
  const cmpMissing = compareLocalAndCloudDb(nextDb, null);
  assert(
    cmpMissing.cloudMissing === true && cmpMissing.localIsNewer === true && cmpMissing.localProductCount === 1,
    "compareLocalAndCloudDb detects missing Cloud document and flags manual migration candidate"
  );
  const cmpNewerCloud = compareLocalAndCloudDb(prevDb, nextDb);
  assert(
    cmpNewerCloud.cloudMissing === false && cmpNewerCloud.localIsNewer === false,
    "compareLocalAndCloudDb avoids migration prompt when Cloud is already newer"
  );

  // Worker Firebase Auth REST login-manual & register-manual integration tests
  const edgeWorkerMod = await import("../workers/smartcost-edge-worker");
  const edgeWorker = edgeWorkerMod.default;
  const { toFirestoreValue, fromFirestoreDocument } = edgeWorkerMod;
  const testSecret = "unit-test-secret-0123456789abcdef0123456789abcdef";
  const testEnv: any = {
    SESSION_SECRET: testSecret,
    FIREBASE_WEB_API_KEY: "test-public-web-key",
    FIRESTORE_PROJECT_ID: "reflecting-booth-740ks",
    FIRESTORE_DATABASE_ID: "ai-studio-remixsmartcostpr-940297e1-af61-42e5-8469-9bca8d60c481",
  };
  const origin = "https://smartcost-pro.smartcost.workers.dev";
  const origFetch = globalThis.fetch;
  let simulateOpNotAllowed = false;
  let simulateEmailExists = false;
  let capturedUserPatch: any = null;
  let capturedUsernamePatch: any = null;
  let capturedCompanyPatch: any = null;
  let capturedAuthEmail = "";

  const mockJwt = "mock-firebase-id-token";
  // Helper to verify JWKS only for PUT /api/databases/data
  const jwkKeyPair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"]
  );
  const pubJwk: any = await crypto.subtle.exportKey("jwk", jwkKeyPair.publicKey);
  pubJwk.kid = "test-kid-sync";
  pubJwk.alg = "RS256";
  pubJwk.use = "sig";
  const b64u = (str: string) => Buffer.from(str).toString("base64url");
  const nowSec = Math.floor(Date.now() / 1000);
  const jwtUnsigned = `${b64u(JSON.stringify({ alg: "RS256", kid: "test-kid-sync", typ: "JWT" }))}.${b64u(
    JSON.stringify({
      iss: "https://securetoken.google.com/reflecting-booth-740ks",
      aud: "reflecting-booth-740ks",
      sub: "uid_cloud_1",
      user_id: "uid_cloud_1",
      email: "sabaidee_siah@users.smartcost.app",
      email_verified: false,
      iat: nowSec - 10,
      exp: nowSec + 3600,
    })
  )}`;
  const jwtSigBuf = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    jwkKeyPair.privateKey,
    new TextEncoder().encode(jwtUnsigned)
  );
  const signedJwt = `${jwtUnsigned}.${Buffer.from(jwtSigBuf).toString("base64url")}`;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const reqUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (reqUrl.includes("identitytoolkit.googleapis.com/v1/accounts:signInWithPassword")) {
      const body = JSON.parse(String(init?.body || "{}"));
      capturedAuthEmail = body.email;
      if (simulateOpNotAllowed) {
        return new Response(JSON.stringify({ error: { message: "OPERATION_NOT_ALLOWED" } }), { status: 400 });
      }
      return new Response(
        JSON.stringify({ localId: "uid_cloud_1", idToken: mockJwt, email: body.email }),
        { status: 200 }
      );
    }
    if (reqUrl.includes("identitytoolkit.googleapis.com/v1/accounts:signUp")) {
      const body = JSON.parse(String(init?.body || "{}"));
      capturedAuthEmail = body.email;
      if (simulateEmailExists) {
        return new Response(JSON.stringify({ error: { message: "EMAIL_EXISTS" } }), { status: 400 });
      }
      return new Response(
        JSON.stringify({ localId: "uid_new_1", idToken: mockJwt, email: body.email }),
        { status: 200 }
      );
    }
    if (reqUrl.includes("googleapis.com/service_accounts/v1/jwk/")) {
      return new Response(JSON.stringify({ keys: [pubJwk] }), { status: 200 });
    }
    if (reqUrl.includes("/documents/users/uid_cloud_1")) {
      return new Response(
        JSON.stringify({
          fields: toFirestoreValue({
            id: "uid_cloud_1",
            username: "Sabaidee Siah",
            fullName: "Sabaidee Owner",
            companyName: "Sabaidee Enterprise",
            role: "admin",
            email: "",
            dbKey: "pengekosan_userdb_uid_cloud_1",
            createdAt: "2026-01-01T00:00:00.000Z",
          }).mapValue.fields,
        }),
        { status: 200 }
      );
    }
    if (reqUrl.includes("/documents/users/uid_new_1")) {
      capturedUserPatch = JSON.parse(String(init?.body || "{}"));
      return new Response(JSON.stringify({ name: reqUrl }), { status: 200 });
    }
    if (reqUrl.includes("/documents/usernames/")) {
      capturedUsernamePatch = JSON.parse(String(init?.body || "{}"));
      return new Response(JSON.stringify({ name: reqUrl }), { status: 200 });
    }
    if (reqUrl.includes("/documents/companies/pengekosan_userdb_uid_cloud_1")) {
      if ((init?.method || "GET").toUpperCase() === "GET") {
        return new Response(
          JSON.stringify({
            fields: toFirestoreValue({
              id: "pengekosan_userdb_uid_cloud_1",
              dbKey: "pengekosan_userdb_uid_cloud_1",
              ownerId: "uid_cloud_1",
              companyName: "Sabaidee Enterprise",
              updatedAt: "2026-12-30T00:00:00.000Z",
              templates: [{ id: "t1" }],
              deletedIds: { "bm:old1": "2026-12-29T00:00:00.000Z" },
            }).mapValue.fields,
          }),
          { status: 200 }
        );
      }
      capturedCompanyPatch = JSON.parse(String(init?.body || "{}"));
      return new Response(JSON.stringify({ name: reqUrl }), { status: 200 });
    }
    throw new Error(`Unexpected fetch in Test I: ${reqUrl}`);
  }) as typeof fetch;

  try {
    // 1. Login manual with username only -> maps to synthetic email, reads Cloud /users/{uid}, returns sessionToken
    const loginResp = await edgeWorker.fetch(
      new Request(`${origin}/api/auth/login-manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "Sabaidee Siah", password: "StrongPassword123!" }),
      }),
      testEnv
    );
    const loginJson: any = await loginResp.json();
    assert(
      loginResp.status === 200 &&
        loginJson.success === true &&
        loginJson.authProvider === "firebase" &&
        capturedAuthEmail === "sabaidee_siah@users.smartcost.app" &&
        loginJson.user?.dbKey === "pengekosan_userdb_uid_cloud_1" &&
        Boolean(loginJson.sessionToken),
      "Worker POST /api/auth/login-manual authenticates username via Firebase REST & reads Firestore profile"
    );

    // 2. OPERATION_NOT_ALLOWED returns explicit 503 error (no silent localStorage fallback)
    simulateOpNotAllowed = true;
    const disabledResp = await edgeWorker.fetch(
      new Request(`${origin}/api/auth/login-manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "Sabaidee Siah", password: "StrongPassword123!" }),
      }),
      testEnv
    );
    const disabledJson: any = await disabledResp.json();
    simulateOpNotAllowed = false;
    assert(
      disabledResp.status === 503 && disabledJson.code === "OPERATION_NOT_ALLOWED",
      "Worker returns explicit 503 OPERATION_NOT_ALLOWED when Email/Password provider is disabled"
    );

    // 3. Register manual creates /users/{uid} (role 'staf') and /usernames/{key} lock doc
    const regResp = await edgeWorker.fetch(
      new Request(`${origin}/api/auth/register-manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "Kedai Baru",
          fullName: "Ahmad Ali",
          companyName: "Kedai Baru Enterprise",
          password: "StrongPassword123!",
        }),
      }),
      testEnv
    );
    const regJson: any = await regResp.json();
    const userCreated = fromFirestoreDocument(capturedUserPatch);
    const lockCreated = fromFirestoreDocument(capturedUsernamePatch);
    assert(
      regResp.status === 201 &&
        regJson.success === true &&
        userCreated.role === "staf" &&
        userCreated.email === "" &&
        lockCreated.uid === "uid_new_1",
      "Worker POST /api/auth/register-manual writes /users/{uid} (role 'staf', no synthetic email leaked) & /usernames lock"
    );

    // 4. Duplicate registration returns 409 EMAIL_EXISTS
    simulateEmailExists = true;
    const dupResp = await edgeWorker.fetch(
      new Request(`${origin}/api/auth/register-manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "Kedai Baru",
          fullName: "Ahmad Ali",
          companyName: "Kedai Baru Enterprise",
          password: "StrongPassword123!",
        }),
      }),
      testEnv
    );
    simulateEmailExists = false;
    assert(dupResp.status === 409, "Worker POST /api/auth/register-manual rejects duplicate username with 409");

    // 5. PUT /api/databases/data preserves existing deletedIds and merges incoming tombstones + sync metadata
    const putResp = await edgeWorker.fetch(
      new Request(`${origin}/api/databases/data`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${loginJson.sessionToken}`,
          "X-Firebase-Id-Token": signedJwt,
          "X-CSRF-Token": loginJson.csrfToken,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          databaseId: "pengekosan_userdb_uid_cloud_1",
          data: {
            companyName: "Sabaidee Enterprise",
            config: {},
            templates: [{ id: "t1" }],
            clientUpdatedAt: "2026-12-31T05:00:00.000Z",
            updatedBy: "Sabaidee Siah",
            syncRevision: 7,
            deletedIds: { "bm:new2": "2026-12-31T05:00:00.000Z" },
          },
        }),
      }),
      testEnv
    );
    const patchedDoc = fromFirestoreDocument(capturedCompanyPatch);
    assert(
      putResp.status === 200 &&
        putResp.headers.get("Cache-Control")?.includes("no-store") &&
        putResp.headers.get("Pragma") === "no-cache" &&
        putResp.headers.get("Expires") === "0" &&
        patchedDoc.clientUpdatedAt === "2026-12-31T05:00:00.000Z" &&
        patchedDoc.updatedBy === "Sabaidee Siah" &&
        patchedDoc.syncRevision === 7 &&
        patchedDoc.deletedIds?.["bm:old1"] === "2026-12-29T00:00:00.000Z" &&
        patchedDoc.deletedIds?.["bm:new2"] === "2026-12-31T05:00:00.000Z",
      "Worker PUT /api/databases/data enforces no-store headers, accepts sync metadata, and merges deletedIds tombstones"
    );

    // 6. Missing FIREBASE_WEB_API_KEY must fail loudly with 503 AUTH_CONFIG_MISSING (no silent fallback)
    const noKeyResp = await edgeWorker.fetch(
      new Request(`${origin}/api/auth/login-manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "Sabaidee Siah", password: "StrongPassword123!" }),
      }),
      { ...testEnv, FIREBASE_WEB_API_KEY: "" }
    );
    const noKeyJson: any = await noKeyResp.json();
    assert(
      noKeyResp.status === 503 && noKeyJson.code === "AUTH_CONFIG_MISSING",
      "Worker returns explicit 503 AUTH_CONFIG_MISSING when FIREBASE_WEB_API_KEY is unset"
    );

    // 7. HTML entry served via ASSETS (200) must enforce no-cache/no-store headers
    const htmlEnv: any = {
      ...testEnv,
      ASSETS: {
        fetch: async () =>
          new Response("<!doctype html><html></html>", {
            status: 200,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          }),
      },
    };
    const htmlResp = await edgeWorker.fetch(new Request(`${origin}/`), htmlEnv);
    assert(
      htmlResp.status === 200 &&
        htmlResp.headers.get("Cache-Control")?.includes("no-store") &&
        htmlResp.headers.get("Pragma") === "no-cache" &&
        htmlResp.headers.get("Expires") === "0",
      "Worker enforces no-cache/no-store headers on / and index.html responses"
    );
  } finally {
    globalThis.fetch = origFetch;
  }

  // 8. Offline sync queue isolation by uid + companyId (no cross-company bleed on shared devices)
  const {
    enqueueOfflineSyncChange,
    getFlushableOfflineEntries,
    clearOfflineSyncQueueEntry,
    MAX_DELETED_IDS,
  } = await import("../src/utils/firestoreSync");
  const mockStore = new Map<string, string>();
  const origWindow = (globalThis as any).window;
  const origLocalStorage = (globalThis as any).localStorage;
  (globalThis as any).window = {};
  (globalThis as any).localStorage = {
    getItem: (k: string) => mockStore.get(k) ?? null,
    setItem: (k: string, v: string) => mockStore.set(k, v),
    removeItem: (k: string) => mockStore.delete(k),
  };
  try {
    enqueueOfflineSyncChange({
      uid: "uid_company_a",
      companyId: "db_company_a",
      dbKey: "db_company_a",
      clientUpdatedAt: "2026-12-31T06:00:00.000Z",
      updatedBy: "ownerA",
      payload: { companyName: "Syarikat A" },
    });
    enqueueOfflineSyncChange({
      uid: "uid_company_b",
      companyId: "db_company_b",
      dbKey: "db_company_b",
      clientUpdatedAt: "2026-12-31T06:05:00.000Z",
      updatedBy: "ownerB",
      payload: { companyName: "Syarikat B" },
    });
    const forA = getFlushableOfflineEntries("uid_company_a", "db_company_a");
    const wrongUserSameDb = getFlushableOfflineEntries("uid_company_b", "db_company_a");
    assert(
      forA.length === 1 &&
        forA[0].payload.companyName === "Syarikat A" &&
        wrongUserSameDb.length === 0,
      "Offline queue strictly isolates entries by BOTH uid AND companyId/dbKey"
    );
    clearOfflineSyncQueueEntry("db_company_a", "uid_company_a");
    assert(
      getFlushableOfflineEntries("uid_company_a", "db_company_a").length === 0 &&
        getFlushableOfflineEntries("uid_company_b", "db_company_b").length === 1,
      "Clearing Company A offline queue entry leaves Company B offline entry untouched"
    );
  } finally {
    (globalThis as any).window = origWindow;
    (globalThis as any).localStorage = origLocalStorage;
  }

  // 9. Tombstone pruning: drop entries older than 90 days and cap at MAX_DELETED_IDS (500)
  const staleIso = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000).toISOString();
  const bloatedTombstones: Record<string, string> = { "bm:very_old": staleIso };
  for (let i = 0; i < MAX_DELETED_IDS + 75; i++) {
    bloatedTombstones[`bm:item_${i}`] = new Date(Date.now() - (MAX_DELETED_IDS + 80 - i) * 1000).toISOString();
  }
  const pruned = collectDeletedIds(null, { deletedIds: bloatedTombstones }, bloatedTombstones);
  assert(
    Object.keys(pruned).length === MAX_DELETED_IDS &&
      !("bm:very_old" in pruned) &&
      `bm:item_${MAX_DELETED_IDS + 74}` in pruned,
    `collectDeletedIds prunes >90-day tombstones and caps size at ${MAX_DELETED_IDS} newest entries`
  );
}

await runCloudSyncArchitectureTests();

console.log("\n=======================================================");
console.log(`VALIDATION SUMMARY: ${passed} PASSED, ${failed} FAILED`);
console.log("=======================================================\n");

if (failed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}

