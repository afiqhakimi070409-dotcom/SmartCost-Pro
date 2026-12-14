/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  BahanMentah,
  BuruhLangsung,
  OverheadBerubah,
  OverheadTetap,
  KonfigurasiSistem,
  VarianceStatusCode,
} from "../types";
import { convertUnit, normalizeUnit, areUnitsCompatible } from "./mrcostEngine";
import { tr, getStoredLanguage, type Language } from "./i18n";
import { roundToPrecision, formatCurrencyRM, getVarianceByAmountStatus } from "./financialColors";

// Re-export unit intelligence and precision utilities
export { convertUnit, normalizeUnit, areUnitsCompatible, roundToPrecision, formatCurrencyRM, getVarianceByAmountStatus };

const INTERNAL_PRECISION = 10;
const VARIANCE_EPSILON = 0.00001;

/**
 * Safely sanitizes numeric values to prevent NaN, Infinity, and undefined.
 */
export function safeNum(val: any, fallback = 0): number {
  if (typeof val === "number") {
    return isNaN(val) || !isFinite(val) ? fallback : val;
  }
  const parsed = parseFloat(String(val));
  return isNaN(parsed) || !isFinite(parsed) ? fallback : parsed;
}

/**
 * Decimal-safe arithmetic helpers that preserve high internal precision
 * while eliminating binary floating-point drift (e.g., 0.1 + 0.2 -> 0.3).
 */
export function decAdd(...values: number[]): number {
  let sum = 0;
  for (const v of values) {
    sum = roundToPrecision(sum + safeNum(v), INTERNAL_PRECISION);
  }
  return sum;
}

export function decSub(a: number, b: number): number {
  return roundToPrecision(safeNum(a) - safeNum(b), INTERNAL_PRECISION);
}

export function decMul(a: number, b: number): number {
  return roundToPrecision(safeNum(a) * safeNum(b), INTERNAL_PRECISION);
}

export function decDiv(numerator: number, denominator: number, fallback = 0): number {
  const num = safeNum(numerator);
  const den = safeNum(denominator);
  if (den === 0 || !Number.isFinite(den)) return fallback;
  return roundToPrecision(num / den, INTERNAL_PRECISION);
}

/**
 * Rounds break-even units UP to the next whole unit for operational planning,
 * snapping sub-microscopic IEEE-754 dust (< 1e-6) so exact integer ratios
 * like 100 / 2 = 50 or 400 / 4 = 100 never inflate by 1.
 */
export function ceilWholeUnits(val: number): number {
  const safe = safeNum(val);
  if (safe <= 0) return 0;
  const nearest = Math.round(safe);
  const snapped = Math.abs(safe - nearest) < 1e-6 ? nearest : safe;
  return Math.ceil(snapped);
}

/**
 * Evaluates variance direction using strict management accounting rule:
 * Cost Variance = Standard Cost - Actual Cost
 * - Positive (> 0): Favourable ("F")
 * - Negative (< 0): Unfavourable ("U")
 * - Zero (= 0): No variance ("Z")
 */
export function getVarianceCode(varianceAmount: number): VarianceStatusCode {
  if (varianceAmount > VARIANCE_EPSILON) return "F";
  if (varianceAmount < -VARIANCE_EPSILON) return "U";
  return "Z";
}

/**
 * Batch-Based Raw Material Cost Calculator.
 * Users enter purchase quantity, total purchase price, and expected batch output.
 * Automatically returns unit price per purchase unit, total batch cost, and cost per product unit.
 * E.g. 2 kg Kangkung @ RM 10.00 for 100 bowls => RM 5.00/kg & RM 0.10/bowl.
 */
export interface BatchMaterialBreakdown {
  purchaseQty: number;
  totalPurchasePrice: number;
  expectedOutput: number;
  costPerPurchaseUnit: number;
  costPerProductUnit: number;
}

export function calculateBatchMaterialUnitCost(
  purchaseQty: number,
  totalPurchasePrice: number,
  expectedBatchOutput: number
): BatchMaterialBreakdown {
  const safeQty = Math.max(0, safeNum(purchaseQty));
  const safeTotal = Math.max(0, safeNum(totalPurchasePrice));
  const safeOutput = Math.max(0, safeNum(expectedBatchOutput));

  const costPerPurchaseUnit = safeQty > 0 ? decDiv(safeTotal, safeQty) : 0;
  const costPerProductUnit = safeOutput > 0 ? decDiv(safeTotal, safeOutput) : 0;

  return {
    purchaseQty: safeQty,
    totalPurchasePrice: safeTotal,
    expectedOutput: safeOutput,
    costPerPurchaseUnit,
    costPerProductUnit,
  };
}

/**
 * Calculates raw material cost with unit conversion support.
 * Preserves full internal precision (10 decimals) without premature rounding.
 */
export function calculateMaterialCost(
  qty: number,
  qtyUnit: string = "unit",
  price: number,
  priceUnit?: string
): number {
  const safeQ = Math.max(0, safeNum(qty));
  const safeP = Math.max(0, safeNum(price));
  if (safeQ === 0 || safeP === 0) return 0;

  const qUnit = (qtyUnit || "unit").trim();
  const pUnit = (priceUnit || qUnit).trim();

  if (!priceUnit || qUnit.toLowerCase() === pUnit.toLowerCase()) {
    return decMul(safeQ, safeP);
  }

  if (areUnitsCompatible(qUnit, pUnit)) {
    const conv = convertUnit(safeQ, qUnit, pUnit);
    if (conv.success && typeof conv.convertedValue === "number") {
      return decMul(conv.convertedValue, safeP);
    }
  }

  return decMul(safeQ, safeP);
}

/**
 * Resolves standard cost of a single raw material item for 1 standard production batch.
 * Supports both batch-purchase entryMode ("batch_total") and legacy per-unit/batch rate mode.
 */
export function resolveStandardMaterialBatchCost(item: BahanMentah): {
  batchQtyUsed: number;
  unitPrice: number;
  batchCost: number;
} {
  if (item.entryMode === "batch_total") {
    const purchaseQty = Math.max(0, safeNum(item.stdBelianKuantiti ?? item.stdKuantitiPerUnit));
    const totalPrice = Math.max(
      0,
      item.stdJumlahHarga !== undefined
        ? safeNum(item.stdJumlahHarga)
        : calculateMaterialCost(purchaseQty, item.unit, item.stdHargaPerUnit, item.hargaUnit)
    );
    const unitPrice = purchaseQty > 0 ? decDiv(totalPrice, purchaseQty) : Math.max(0, safeNum(item.stdHargaPerUnit));
    return {
      batchQtyUsed: purchaseQty,
      unitPrice,
      batchCost: totalPrice,
    };
  }

  const batchQtyUsed = Math.max(0, safeNum(item.stdKuantitiPerUnit));
  const unitPrice = Math.max(0, safeNum(item.stdHargaPerUnit));
  const batchCost = calculateMaterialCost(batchQtyUsed, item.unit, unitPrice, item.hargaUnit);
  return { batchQtyUsed, unitPrice, batchCost };
}

/**
 * Normalizes working time input into standard hours (jam).
 */
export function resolveLaborHours(timeValue: number, unitMasa: string = "jam"): number {
  const safeVal = Math.max(0, safeNum(timeValue));
  if (safeVal === 0) return 0;

  const unit = (unitMasa || "jam").trim().toLowerCase();
  if (unit === "minit" || unit === "min" || unit === "minute" || unit === "minutes" || unit === "m") {
    return decDiv(safeVal, 60);
  }
  if (unit === "saat" || unit === "sec" || unit === "second" || unit === "seconds" || unit === "s") {
    return decDiv(safeVal, 3600);
  }
  if (unit === "hari" || unit === "day" || unit === "days") {
    return decMul(safeVal, 24);
  }
  return roundToPrecision(safeVal, INTERNAL_PRECISION);
}

/**
 * Calculates labour cost based on working hours and hourly rate.
 */
export function calculateLaborCost(
  timeValue: number,
  unitMasa: string = "jam",
  hourlyRate: number
): number {
  const hours = resolveLaborHours(timeValue, unitMasa);
  const rate = Math.max(0, safeNum(hourlyRate));
  return decMul(hours, rate);
}

/**
 * Crew / Daily-Wage Labour Cost Calculator.
 * Formula:
 * - Total Labour Hours = Number of Workers × Hours Per Day × Working Days
 * - Total Labour Cost  = Number of Workers × Daily Wage × Working Days
 * - Effective Hourly Rate = Total Labour Cost / Total Labour Hours
 * Never double-multiplies daily wage by hours!
 */
export function calculateCrewLaborCost(
  workers: number,
  dailyWage: number,
  hoursPerDay: number,
  workingDays: number
): {
  workers: number;
  dailyWage: number;
  hoursPerDay: number;
  workingDays: number;
  totalHours: number;
  totalCost: number;
  effectiveHourlyRate: number;
} {
  const w = Math.max(0, safeNum(workers));
  const wage = Math.max(0, safeNum(dailyWage));
  const hrsDay = Math.max(0, safeNum(hoursPerDay));
  const days = Math.max(0, safeNum(workingDays));

  const totalHours = decMul(decMul(w, hrsDay), days);
  const totalCost = decMul(decMul(w, wage), days);
  const effectiveHourlyRate = totalHours > 0 ? decDiv(totalCost, totalHours) : 0;

  return {
    workers: w,
    dailyWage: wage,
    hoursPerDay: hrsDay,
    workingDays: days,
    totalHours,
    totalCost,
    effectiveHourlyRate,
  };
}

/**
 * Resolves standard labour hours and cost for 1 standard batch, supporting both hourly and crew modes.
 */
export function resolveStandardLaborEntry(item: BuruhLangsung): {
  totalHours: number;
  hourlyRate: number;
  totalCost: number;
} {
  if (item.modKira === "pekerja_harian") {
    const crew = calculateCrewLaborCost(
      item.stdBilanganPekerja ?? 1,
      item.stdUpahHarian ?? 0,
      item.stdJamSehari ?? 8,
      item.stdBilanganHari ?? 1
    );
    return {
      totalHours: crew.totalHours,
      hourlyRate: crew.effectiveHourlyRate,
      totalCost: crew.totalCost,
    };
  }

  const totalHours = resolveLaborHours(item.stdJamPerUnit, item.unitMasa || "jam");
  const hourlyRate = Math.max(0, safeNum(item.stdKadarPerJam));
  return {
    totalHours,
    hourlyRate,
    totalCost: decMul(totalHours, hourlyRate),
  };
}

/**
 * Converts a quantity or duration to the target standard unit.
 */
export function convertToStdUnit(val: number, fromUnit?: string, toStdUnit?: string): number {
  const safeVal = safeNum(val);
  if (!fromUnit || !toStdUnit) return roundToPrecision(safeVal, INTERNAL_PRECISION);
  const fUnit = fromUnit.trim();
  const tUnit = toStdUnit.trim();
  if (fUnit.toLowerCase() === tUnit.toLowerCase()) return roundToPrecision(safeVal, INTERNAL_PRECISION);

  if (areUnitsCompatible(fUnit, tUnit)) {
    const conv = convertUnit(safeVal, fUnit, tUnit);
    if (conv.success && typeof conv.convertedValue === "number") {
      return roundToPrecision(conv.convertedValue, INTERNAL_PRECISION);
    }
  }
  return roundToPrecision(safeVal, INTERNAL_PRECISION);
}

export interface RingkasanKos {
  // Asas Kelompok Pengeluaran (Production Batch)
  kuantitiKelompok: number;
  unitKelompok: string;
  kosBahanKelompok: number;
  kosBuruhKelompok: number;
  kosOverheadBerubahKelompok: number;
  kosOverheadTetapKelompok: number;
  jumlahKosPengeluaranKelompok: number;
  kosPenuhSeunit: number;

  // Kos Seunit (Unit basis for sales/product)
  bahanMentahSemangkuk: number;
  buruhLangsungSemangkuk: number;
  overheadBerubahSemangkuk: number;
  jumlahKosBerubahSemangkuk: number;

  // Mingguan / Period Jumlah
  jumlahKosBerubahMingguan: number;
  jumlahKosTetapMingguan: number;
  jumlahKosKeseluruhanMingguan: number;

  // Hasil & Untung
  jumlahHasilMingguan: number;
  untungBersihMingguan: number;
}

/**
 * Resolves variable overhead cost for a batch according to allocation basis.
 */
export function resolveStandardOverheadBatchCost(
  item: OverheadBerubah,
  batchQtyStd: number,
  totalStdLaborHoursBatch: number,
  Q_std: number
): number {
  const amt = Math.max(0, safeNum(item.stdKosPerUnit));
  const basis = item.asasAgihan || "per_batch";
  switch (basis) {
    case "per_unit":
      return decMul(amt, batchQtyStd);
    case "per_hour":
      return decMul(amt, totalStdLaborHoursBatch);
    case "fixed_weekly":
      return Q_std > 0 ? decMul(decDiv(amt, Q_std), batchQtyStd) : amt;
    case "per_batch":
    default:
      return amt;
  }
}

// Kira ringkasan kos bagi standard berasaskan kelompok pengeluaran yang ditetapkan
export function kiraRingkasanKosStandard(
  config: KonfigurasiSistem,
  bahanMentah: BahanMentah[],
  buruhLangsung: BuruhLangsung[],
  overheadBerubah: OverheadBerubah[],
  overheadTetap: OverheadTetap[]
): RingkasanKos {
  const rawBatchStd = safeNum(config.kuantitiPengeluaranPiawai ?? 1);
  const batchQty = rawBatchStd > 0 ? rawBatchStd : 0;
  const batchUnit = config.unitPengeluaran || config.unitProduk || "units";
  const Q = Math.max(0, safeNum(config.sasaranKuantitiStandard));

  // 1. Kos Bahan Mentah Kelompok Piawai
  const kosBahanKelompok = bahanMentah.reduce(
    (sum, item) => decAdd(sum, resolveStandardMaterialBatchCost(item).batchCost),
    0
  );

  // 2. Kos Buruh Langsung Kelompok Piawai
  let totalStdHoursBatch = 0;
  const kosBuruhKelompok = buruhLangsung.reduce((sum, item) => {
    const resolved = resolveStandardLaborEntry(item);
    totalStdHoursBatch = decAdd(totalStdHoursBatch, resolved.totalHours);
    return decAdd(sum, resolved.totalCost);
  }, 0);

  // 3. Kos Overhead Berubah Kelompok Piawai
  const kosOverheadBerubahKelompok = overheadBerubah.reduce(
    (sum, item) =>
      decAdd(sum, resolveStandardOverheadBatchCost(item, batchQty, totalStdHoursBatch, Q)),
    0
  );

  // 4. Kos Tetap Mingguan = sum(stdKosMingguan)
  const jumlahKosTetapMingguan = overheadTetap.reduce(
    (sum, item) => decAdd(sum, Math.max(0, safeNum(item.stdKosMingguan))),
    0
  );

  // Kos Tetap dialokasikan kepada satu kelompok pengeluaran
  const kosOverheadTetapKelompok =
    Q > 0 && batchQty > 0 ? decMul(decDiv(jumlahKosTetapMingguan, Q), batchQty) : 0;

  // Jumlah Kos Pengeluaran Piawai Kelompok = Bahan + Buruh + Overhed
  const jumlahKosPengeluaranKelompok = decAdd(
    kosBahanKelompok,
    kosBuruhKelompok,
    kosOverheadBerubahKelompok,
    kosOverheadTetapKelompok
  );

  // Kos Seunit Piawai (Unit Cost = Jumlah Kos Kelompok / Kuantiti Kelompok)
  const kosPenuhSeunit = batchQty > 0 ? decDiv(jumlahKosPengeluaranKelompok, batchQty) : 0;
  const bahanMentahSemangkuk = batchQty > 0 ? decDiv(kosBahanKelompok, batchQty) : 0;
  const buruhLangsungSemangkuk = batchQty > 0 ? decDiv(kosBuruhKelompok, batchQty) : 0;
  const overheadBerubahSemangkuk = batchQty > 0 ? decDiv(kosOverheadBerubahKelompok, batchQty) : 0;
  const jumlahKosBerubahSemangkuk = decAdd(
    bahanMentahSemangkuk,
    buruhLangsungSemangkuk,
    overheadBerubahSemangkuk
  );

  const effectiveWeeklyQty = Q > 0 ? Q : 0;
  const jumlahKosBerubahMingguan = decMul(jumlahKosBerubahSemangkuk, effectiveWeeklyQty);
  const jumlahKosKeseluruhanMingguan = decAdd(jumlahKosBerubahMingguan, jumlahKosTetapMingguan);
  const jumlahHasilMingguan = decMul(Math.max(0, safeNum(config.hargaJualanStandard)), effectiveWeeklyQty);
  const untungBersihMingguan = decSub(jumlahHasilMingguan, jumlahKosKeseluruhanMingguan);

  return {
    kuantitiKelompok: batchQty,
    unitKelompok: batchUnit,
    kosBahanKelompok,
    kosBuruhKelompok,
    kosOverheadBerubahKelompok,
    kosOverheadTetapKelompok,
    jumlahKosPengeluaranKelompok,
    kosPenuhSeunit,
    bahanMentahSemangkuk,
    buruhLangsungSemangkuk,
    overheadBerubahSemangkuk,
    jumlahKosBerubahSemangkuk,
    jumlahKosBerubahMingguan,
    jumlahKosTetapMingguan,
    jumlahKosKeseluruhanMingguan,
    jumlahHasilMingguan,
    untungBersihMingguan,
  };
}

/**
 * Resolves whether an actual quantity was entered as a per-unit amount (e.g. 1, 2, 10, 1.5, 0.5)
 * or as a total batch/weekly amount (e.g. 980 for 950 units in legacy templates).
 */
export function resolveActualQty(sebenarQty: number, stdQtyPerUnit: number, Q: number): { perUnit: number; total: number } {
  const safeAct = Math.max(0, safeNum(sebenarQty));
  const safeStd = Math.max(0, safeNum(stdQtyPerUnit));
  const safeQ = Math.max(0, safeNum(Q));

  if (safeQ <= 1) {
    return { perUnit: safeAct, total: safeAct };
  }

  const isBatchTotal = safeStd > 0 && safeAct >= safeStd * (safeQ * 0.5);
  if (isBatchTotal) {
    return { perUnit: decDiv(safeAct, safeQ), total: safeAct };
  }

  return { perUnit: safeAct, total: decMul(safeAct, safeQ) };
}

export function resolveActualHours(sebenarJam: number, stdJamPerUnit: number, Q: number): { perUnit: number; total: number } {
  const safeAct = Math.max(0, safeNum(sebenarJam));
  const safeStd = Math.max(0, safeNum(stdJamPerUnit));
  const safeQ = Math.max(0, safeNum(Q));

  if (safeQ <= 1) {
    return { perUnit: safeAct, total: safeAct };
  }

  const isBatchTotal = safeStd > 0 && safeAct >= safeStd * (safeQ * 0.5);
  if (isBatchTotal) {
    return { perUnit: decDiv(safeAct, safeQ), total: safeAct };
  }

  return { perUnit: safeAct, total: decMul(safeAct, safeQ) };
}

export function resolveActualOverhead(sebenarKos: number, stdKosPerUnit: number, Q: number): { perUnit: number; total: number } {
  const safeAct = Math.max(0, safeNum(sebenarKos));
  const safeStd = Math.max(0, safeNum(stdKosPerUnit));
  const safeQ = Math.max(0, safeNum(Q));

  if (safeQ <= 1) {
    return { perUnit: safeAct, total: safeAct };
  }

  const isBatchTotal = safeStd > 0 && safeAct >= safeStd * (safeQ * 0.5);
  if (isBatchTotal) {
    return { perUnit: decDiv(safeAct, safeQ), total: safeAct };
  }

  return { perUnit: safeAct, total: decMul(safeAct, safeQ) };
}

/**
 * Resolves the effective Actual Batch Output without silently hiding an explicit difference
 * between standard batch output and actual batch output.
 */
export function resolveActualBatchOutput(config: KonfigurasiSistem): {
  batchQtyAct: number;
  hasExplicitActualBatch: boolean;
} {
  if (config.kuantitiPengeluaranSebenar !== undefined && config.kuantitiPengeluaranSebenar !== null) {
    const val = Math.max(0, safeNum(config.kuantitiPengeluaranSebenar));
    return { batchQtyAct: val, hasExplicitActualBatch: true };
  }
  const stdFallback = Math.max(0, safeNum(config.kuantitiPengeluaranPiawai ?? 1));
  return { batchQtyAct: stdFallback, hasExplicitActualBatch: false };
}

/**
 * Unified Actual Material Resolver shared across ActualSheet, VarianceSheet, StatementSheet,
 * and kiraRingkasanKosSebenar so row totals, section totals, and variance totals always match 100%.
 */
export function resolveActualMaterialItem(
  item: BahanMentah,
  batchQtyStd: number,
  batchQtyAct: number,
  Q_act: number,
  hasExplicitActualBatch: boolean
): {
  batchQtyRaw: number;
  batchQtyInStdUnit: number;
  unitPriceActual: number;
  batchCost: number;
  perUnitCost: number;
  totalQtyForQ: number;
  totalQtyInStdUnitForQ: number;
  totalCostForQ: number;
} {
  const stdUnit = item.unit || "unit";
  const actUnit = item.sebenarUnit || stdUnit;
  const actPriceUnit = item.sebenarHargaUnit || item.hargaUnit || actUnit;

  if (item.entryMode === "batch_total") {
    const qtyBatch = Math.max(0, safeNum(item.sebenarBelianKuantiti ?? item.sebenarKuantitiJumlah));
    const batchCost = Math.max(
      0,
      item.sebenarJumlahHarga !== undefined
        ? safeNum(item.sebenarJumlahHarga)
        : calculateMaterialCost(qtyBatch, actUnit, item.sebenarHargaPerUnit, actPriceUnit)
    );
    const unitPriceActual = qtyBatch > 0 ? decDiv(batchCost, qtyBatch) : Math.max(0, safeNum(item.sebenarHargaPerUnit));
    const perUnitCost = batchQtyAct > 0 ? decDiv(batchCost, batchQtyAct) : 0;
    const scaleFactor = batchQtyAct > 0 && Q_act > 0 ? decDiv(Q_act, batchQtyAct) : 0;
    const totalQtyForQ = Q_act > 0 ? (Q_act === batchQtyAct ? qtyBatch : decMul(qtyBatch, scaleFactor)) : 0;
    const totalCostForQ = Q_act > 0 ? (Q_act === batchQtyAct ? batchCost : decMul(perUnitCost, Q_act)) : 0;
    return {
      batchQtyRaw: qtyBatch,
      batchQtyInStdUnit: convertToStdUnit(qtyBatch, actUnit, stdUnit),
      unitPriceActual,
      batchCost,
      perUnitCost,
      totalQtyForQ,
      totalQtyInStdUnitForQ: convertToStdUnit(totalQtyForQ, actUnit, stdUnit),
      totalCostForQ,
    };
  }

  const isBatchMode = batchQtyStd > 1 || batchQtyAct > 1 || hasExplicitActualBatch;
  const ap = Math.max(0, safeNum(item.sebenarHargaPerUnit));

  if (isBatchMode) {
    const qtyBatch = Math.max(0, safeNum(item.sebenarKuantitiJumlah));
    const batchCost = calculateMaterialCost(qtyBatch, actUnit, ap, actPriceUnit);
    const perUnitCost = batchQtyAct > 0 ? decDiv(batchCost, batchQtyAct) : 0;
    const scaleFactor = batchQtyAct > 0 && Q_act > 0 ? decDiv(Q_act, batchQtyAct) : 0;
    const totalQtyForQ = Q_act > 0 ? (Q_act === batchQtyAct ? qtyBatch : decMul(qtyBatch, scaleFactor)) : 0;
    const totalCostForQ = Q_act > 0 ? (Q_act === batchQtyAct ? batchCost : decMul(perUnitCost, Q_act)) : 0;
    return {
      batchQtyRaw: qtyBatch,
      batchQtyInStdUnit: convertToStdUnit(qtyBatch, actUnit, stdUnit),
      unitPriceActual: ap,
      batchCost,
      perUnitCost,
      totalQtyForQ,
      totalQtyInStdUnitForQ: convertToStdUnit(totalQtyForQ, actUnit, stdUnit),
      totalCostForQ,
    };
  }

  // Legacy per-unit / weekly-total fallback (batchQtyStd=1 & kuantitiPengeluaranSebenar unset)
  const { perUnit: perUnitQty, total: totalQtyForQ } = resolveActualQty(
    item.sebenarKuantitiJumlah,
    item.stdKuantitiPerUnit,
    Q_act
  );
  const perUnitCost = calculateMaterialCost(perUnitQty, actUnit, ap, actPriceUnit);
  const totalCostForQ = Q_act > 0 ? calculateMaterialCost(totalQtyForQ, actUnit, ap, actPriceUnit) : 0;
  return {
    batchQtyRaw: perUnitQty,
    batchQtyInStdUnit: convertToStdUnit(perUnitQty, actUnit, stdUnit),
    unitPriceActual: ap,
    batchCost: perUnitCost,
    perUnitCost,
    totalQtyForQ,
    totalQtyInStdUnitForQ: convertToStdUnit(totalQtyForQ, actUnit, stdUnit),
    totalCostForQ,
  };
}

/**
 * Unified Actual Labour Resolver supporting both Hourly and Crew/Daily-Wage modes.
 */
export function resolveActualLaborItem(
  item: BuruhLangsung,
  batchQtyStd: number,
  batchQtyAct: number,
  Q_act: number,
  hasExplicitActualBatch: boolean
): {
  batchHours: number;
  hourlyRateActual: number;
  batchCost: number;
  perUnitCost: number;
  totalHoursForQ: number;
  totalCostForQ: number;
} {
  if (item.modKira === "pekerja_harian") {
    const crew = calculateCrewLaborCost(
      item.sebenarBilanganPekerja ?? item.stdBilanganPekerja ?? 1,
      item.sebenarUpahHarian ?? item.stdUpahHarian ?? 0,
      item.sebenarJamSehari ?? item.stdJamSehari ?? 8,
      item.sebenarBilanganHari ?? item.stdBilanganHari ?? 1
    );
    const perUnitCost = batchQtyAct > 0 ? decDiv(crew.totalCost, batchQtyAct) : 0;
    const scaleFactor = batchQtyAct > 0 && Q_act > 0 ? decDiv(Q_act, batchQtyAct) : 0;
    const totalHoursForQ = Q_act > 0 ? (Q_act === batchQtyAct ? crew.totalHours : decMul(crew.totalHours, scaleFactor)) : 0;
    const totalCostForQ = Q_act > 0 ? (Q_act === batchQtyAct ? crew.totalCost : decMul(perUnitCost, Q_act)) : 0;
    return {
      batchHours: crew.totalHours,
      hourlyRateActual: crew.effectiveHourlyRate,
      batchCost: crew.totalCost,
      perUnitCost,
      totalHoursForQ,
      totalCostForQ,
    };
  }

  const unitMasa = item.sebenarUnitMasa || item.unitMasa || "jam";
  const ar = Math.max(0, safeNum(item.sebenarKadarPerJam));
  const isBatchMode = batchQtyStd > 1 || batchQtyAct > 1 || hasExplicitActualBatch;

  if (isBatchMode) {
    const batchHours = resolveLaborHours(item.sebenarJamJumlah, unitMasa);
    const batchCost = decMul(batchHours, ar);
    const perUnitCost = batchQtyAct > 0 ? decDiv(batchCost, batchQtyAct) : 0;
    const scaleFactor = batchQtyAct > 0 && Q_act > 0 ? decDiv(Q_act, batchQtyAct) : 0;
    const totalHoursForQ = Q_act > 0 ? (Q_act === batchQtyAct ? batchHours : decMul(batchHours, scaleFactor)) : 0;
    const totalCostForQ = Q_act > 0 ? (Q_act === batchQtyAct ? batchCost : decMul(perUnitCost, Q_act)) : 0;
    return {
      batchHours,
      hourlyRateActual: ar,
      batchCost,
      perUnitCost,
      totalHoursForQ,
      totalCostForQ,
    };
  }

  const { perUnit: perUnitRaw, total: totalRaw } = resolveActualHours(
    item.sebenarJamJumlah,
    item.stdJamPerUnit,
    Q_act
  );
  const perUnitHours = resolveLaborHours(perUnitRaw, unitMasa);
  const totalHoursForQ = Q_act > 0 ? resolveLaborHours(totalRaw, unitMasa) : 0;
  const perUnitCost = decMul(perUnitHours, ar);
  const totalCostForQ = decMul(totalHoursForQ, ar);
  return {
    batchHours: perUnitHours,
    hourlyRateActual: ar,
    batchCost: perUnitCost,
    perUnitCost,
    totalHoursForQ,
    totalCostForQ,
  };
}

/**
 * Unified Actual Variable Manufacturing Overhead Resolver.
 */
export function resolveActualOverheadItem(
  item: OverheadBerubah,
  batchQtyStd: number,
  batchQtyAct: number,
  Q_act: number,
  totalActLaborHoursBatch: number,
  hasExplicitActualBatch: boolean
): {
  batchCost: number;
  perUnitCost: number;
  totalCostForQ: number;
} {
  const basis = item.asasAgihan || "per_batch";
  const amt = Math.max(0, safeNum(item.sebenarKosJumlah));
  const isBatchMode = batchQtyStd > 1 || batchQtyAct > 1 || hasExplicitActualBatch;

  if (basis === "per_unit") {
    const perUnitCost = amt;
    const batchCost = decMul(perUnitCost, batchQtyAct);
    const totalCostForQ = decMul(perUnitCost, Q_act);
    return { batchCost, perUnitCost, totalCostForQ };
  }
  if (basis === "per_hour") {
    const batchCost = decMul(amt, totalActLaborHoursBatch);
    const perUnitCost = batchQtyAct > 0 ? decDiv(batchCost, batchQtyAct) : 0;
    const totalCostForQ = Q_act > 0 ? (Q_act === batchQtyAct ? batchCost : decMul(perUnitCost, Q_act)) : 0;
    return { batchCost, perUnitCost, totalCostForQ };
  }
  if (basis === "fixed_weekly") {
    const perUnitCost = Q_act > 0 ? decDiv(amt, Q_act) : 0;
    const batchCost = Q_act > 0 ? decMul(perUnitCost, batchQtyAct) : amt;
    return { batchCost, perUnitCost, totalCostForQ: Q_act > 0 ? amt : 0 };
  }

  if (isBatchMode) {
    const batchCost = amt;
    const perUnitCost = batchQtyAct > 0 ? decDiv(batchCost, batchQtyAct) : 0;
    const totalCostForQ = Q_act > 0 ? (Q_act === batchQtyAct ? batchCost : decMul(perUnitCost, Q_act)) : 0;
    return { batchCost, perUnitCost, totalCostForQ };
  }

  const { perUnit, total } = resolveActualOverhead(amt, item.stdKosPerUnit, Q_act);
  return {
    batchCost: perUnit,
    perUnitCost: perUnit,
    totalCostForQ: Q_act > 0 ? total : 0,
  };
}

// Kira ringkasan kos bagi sebenar menggunakan asas kelompok sebenar
export function kiraRingkasanKosSebenar(
  config: KonfigurasiSistem,
  bahanMentah: BahanMentah[],
  buruhLangsung: BuruhLangsung[],
  overheadBerubah: OverheadBerubah[],
  overheadTetap: OverheadTetap[]
): RingkasanKos {
  const batchQtyStd = Math.max(0, safeNum(config.kuantitiPengeluaranPiawai ?? 1));
  const { batchQtyAct, hasExplicitActualBatch } = resolveActualBatchOutput(config);
  const batchUnit = config.unitPengeluaran || config.unitProduk || "units";
  const Q = Math.max(0, safeNum(config.kuantitiSebenarDijual));

  // 1. Kos Bahan Mentah Sebenar
  const kosBahanKelompok = bahanMentah.reduce(
    (sum, item) =>
      decAdd(sum, resolveActualMaterialItem(item, batchQtyStd, batchQtyAct, Q, hasExplicitActualBatch).batchCost),
    0
  );

  // 2. Kos Buruh Langsung Sebenar
  let totalActHoursBatch = 0;
  const kosBuruhKelompok = buruhLangsung.reduce((sum, item) => {
    const resolved = resolveActualLaborItem(item, batchQtyStd, batchQtyAct, Q, hasExplicitActualBatch);
    totalActHoursBatch = decAdd(totalActHoursBatch, resolved.batchHours);
    return decAdd(sum, resolved.batchCost);
  }, 0);

  // 3. Kos Overhead Berubah Sebenar
  const kosOverheadBerubahKelompok = overheadBerubah.reduce(
    (sum, item) =>
      decAdd(
        sum,
        resolveActualOverheadItem(item, batchQtyStd, batchQtyAct, Q, totalActHoursBatch, hasExplicitActualBatch).batchCost
      ),
    0
  );

  // 4. Kos Tetap Sebenar Mingguan
  const jumlahKosTetapMingguan = overheadTetap.reduce(
    (sum, item) => decAdd(sum, Math.max(0, safeNum(item.sebenarKosJumlah))),
    0
  );
  const kosOverheadTetapKelompok =
    Q > 0 && batchQtyAct > 0 ? decMul(decDiv(jumlahKosTetapMingguan, Q), batchQtyAct) : 0;

  // Jumlah kos pengeluaran sebenar kelompok
  const jumlahKosPengeluaranKelompok = decAdd(
    kosBahanKelompok,
    kosBuruhKelompok,
    kosOverheadBerubahKelompok,
    kosOverheadTetapKelompok
  );

  // Kos Seunit Sebenar (guard division by 0 safely)
  const kosPenuhSeunit = batchQtyAct > 0 ? decDiv(jumlahKosPengeluaranKelompok, batchQtyAct) : 0;
  const bahanMentahSemangkuk = batchQtyAct > 0 ? decDiv(kosBahanKelompok, batchQtyAct) : 0;
  const buruhLangsungSemangkuk = batchQtyAct > 0 ? decDiv(kosBuruhKelompok, batchQtyAct) : 0;
  const overheadBerubahSemangkuk = batchQtyAct > 0 ? decDiv(kosOverheadBerubahKelompok, batchQtyAct) : 0;
  const jumlahKosBerubahSemangkuk = decAdd(
    bahanMentahSemangkuk,
    buruhLangsungSemangkuk,
    overheadBerubahSemangkuk
  );

  const effectiveWeeklyQty = Q > 0 ? Q : 0;
  const jumlahKosBerubahMingguan =
    effectiveWeeklyQty > 0
      ? effectiveWeeklyQty === batchQtyAct
        ? decAdd(kosBahanKelompok, kosBuruhKelompok, kosOverheadBerubahKelompok)
        : decMul(jumlahKosBerubahSemangkuk, effectiveWeeklyQty)
      : 0;

  const jumlahKosKeseluruhanMingguan = decAdd(jumlahKosBerubahMingguan, jumlahKosTetapMingguan);
  const jumlahHasilMingguan = decMul(Math.max(0, safeNum(config.hargaJualanSebenar)), effectiveWeeklyQty);
  const untungBersihMingguan = decSub(jumlahHasilMingguan, jumlahKosKeseluruhanMingguan);

  return {
    kuantitiKelompok: batchQtyAct,
    unitKelompok: batchUnit,
    kosBahanKelompok,
    kosBuruhKelompok,
    kosOverheadBerubahKelompok,
    kosOverheadTetapKelompok,
    jumlahKosPengeluaranKelompok,
    kosPenuhSeunit,
    bahanMentahSemangkuk,
    buruhLangsungSemangkuk,
    overheadBerubahSemangkuk,
    jumlahKosBerubahSemangkuk,
    jumlahKosBerubahMingguan,
    jumlahKosTetapMingguan,
    jumlahKosKeseluruhanMingguan,
    jumlahHasilMingguan,
    untungBersihMingguan,
  };
}

// Analisis Varians Bahan Mentah
// Convention: Variance = Standard Cost Allowed - Actual Cost Incurred
// Positive (+) = Favourable ("F"), Negative (-) = Unfavourable ("U"), Zero (0) = No Variance ("Z")
export interface VariansBahanMentahDetail {
  id: string;
  nama: string;
  unit: string;
  stdKuantitiPerUnit: number;
  stdHargaPerUnit: number;
  sebenarKuantitiJumlah: number;
  sebenarHargaPerUnit: number;

  stdKuantitiDibenarkan: number; // SQ allowed for Q_act
  kosStandardDibenarkan: number;  // SQ_allowed * SP
  kosSebenar: number;             // AQ * AP

  variansHarga: number;       // (SP - AP) * AQ (positive is F, negative is U)
  variansPenggunaan: number;  // (SQ_dibenarkan - AQ) * SP (positive is F, negative is U)
  variansJumlah: number;      // Kos Standard Dibenarkan - Kos Sebenar

  keadaanHarga: VarianceStatusCode;
  keadaanPenggunaan: VarianceStatusCode;
  keadaanJumlah: VarianceStatusCode;
}

export function analisisVariansBahan(
  Q_act: number,
  bahanMentah: BahanMentah[],
  batchQtyStdInput = 1,
  batchQtyActInput?: number
): VariansBahanMentahDetail[] {
  const Q = Math.max(0, safeNum(Q_act));
  const batchQtyStd = Math.max(0, safeNum(batchQtyStdInput || 1));
  const hasExplicitActualBatch = batchQtyActInput !== undefined && batchQtyActInput !== null;
  const batchQtyAct = hasExplicitActualBatch ? Math.max(0, safeNum(batchQtyActInput)) : batchQtyStd;

  return bahanMentah.map(item => {
    const stdUnit = item.unit || "unit";
    const stdPriceUnit = item.hargaUnit || stdUnit;
    const { batchQtyUsed: stdBatchQty, unitPrice: sp, batchCost: stdBatchCost } =
      resolveStandardMaterialBatchCost(item);

    const sqPerUnit = batchQtyStd > 0 ? decDiv(stdBatchQty, batchQtyStd) : 0;
    const stdCostPerUnit = batchQtyStd > 0 ? decDiv(stdBatchCost, batchQtyStd) : 0;

    // Standard allowed quantity & cost for Q units
    const stdKuantitiDibenarkan = decMul(sqPerUnit, Q);
    const kosStandardDibenarkan = decMul(stdCostPerUnit, Q);

    // Effective standard price per 1 standard usage unit
    const effectiveSpPerStdUnit =
      stdBatchQty > 0 ? decDiv(stdBatchCost, stdBatchQty) : calculateMaterialCost(1, stdUnit, sp, stdPriceUnit);

    // Actual incurred using unified resolver
    const actualResolved = resolveActualMaterialItem(item, batchQtyStd, batchQtyAct, Q, hasExplicitActualBatch);
    const kosSebenar = actualResolved.totalCostForQ;
    const totalAqInStdUnit = actualResolved.totalQtyInStdUnitForQ;

    // Usage Variance = (SQ_allowed - AQ_in_std) * SP_effective
    const variansPenggunaan = decMul(decSub(stdKuantitiDibenarkan, totalAqInStdUnit), effectiveSpPerStdUnit);

    // Price Variance = (AQ_in_std * SP_effective) - Kos Sebenar
    const variansHarga = decSub(decMul(totalAqInStdUnit, effectiveSpPerStdUnit), kosSebenar);

    // Total Variance = Kos Standard Dibenarkan - Kos Sebenar (equals Price + Usage)
    const variansJumlah = decSub(kosStandardDibenarkan, kosSebenar);

    return {
      id: item.id,
      nama: item.nama,
      unit: stdUnit,
      stdKuantitiPerUnit: sqPerUnit,
      stdHargaPerUnit: sp,
      sebenarKuantitiJumlah: actualResolved.batchQtyRaw,
      sebenarHargaPerUnit: actualResolved.unitPriceActual,
      stdKuantitiDibenarkan,
      kosStandardDibenarkan,
      kosSebenar,
      variansHarga,
      variansPenggunaan,
      variansJumlah,
      keadaanHarga: getVarianceCode(variansHarga),
      keadaanPenggunaan: getVarianceCode(variansPenggunaan),
      keadaanJumlah: getVarianceCode(variansJumlah),
    };
  });
}

// Analisis Varians Buruh Langsung
export interface VariansBuruhLangsungDetail {
  id: string;
  nama: string;
  stdJamPerUnit: number;
  stdKadarPerJam: number;
  sebenarJamJumlah: number;
  sebenarKadarPerJam: number;

  stdJamDibenarkan: number;       // SH per unit * Q_act
  kosStandardDibenarkan: number;  // SH_allowed * SR
  kosSebenar: number;             // AH * AR

  variansKadar: number;       // (SR - AR) * AH (positive is F, negative is U)
  variansKecekapan: number;   // (SH_dibenarkan - AH) * SR (positive is F, negative is U)
  variansJumlah: number;      // Kos Standard Dibenarkan - Kos Sebenar

  keadaanKadar: VarianceStatusCode;
  keadaanKecekapan: VarianceStatusCode;
  keadaanJumlah: VarianceStatusCode;
}

export function analisisVariansBuruh(
  Q_act: number,
  buruhLangsung: BuruhLangsung[],
  batchQtyStdInput = 1,
  batchQtyActInput?: number
): VariansBuruhLangsungDetail[] {
  const Q = Math.max(0, safeNum(Q_act));
  const batchQtyStd = Math.max(0, safeNum(batchQtyStdInput || 1));
  const hasExplicitActualBatch = batchQtyActInput !== undefined && batchQtyActInput !== null;
  const batchQtyAct = hasExplicitActualBatch ? Math.max(0, safeNum(batchQtyActInput)) : batchQtyStd;

  return buruhLangsung.map(item => {
    const stdResolved = resolveStandardLaborEntry(item);
    const shPerUnit = batchQtyStd > 0 ? decDiv(stdResolved.totalHours, batchQtyStd) : 0;
    const sr = stdResolved.hourlyRate;
    const stdCostPerUnit = batchQtyStd > 0 ? decDiv(stdResolved.totalCost, batchQtyStd) : 0;

    const stdJamDibenarkan = decMul(shPerUnit, Q);
    const kosStandardDibenarkan = decMul(stdCostPerUnit, Q);

    const actualResolved = resolveActualLaborItem(item, batchQtyStd, batchQtyAct, Q, hasExplicitActualBatch);
    const totalAhInHours = actualResolved.totalHoursForQ;
    const ar = actualResolved.hourlyRateActual;
    const kosSebenar = actualResolved.totalCostForQ;

    // Rate Variance = (SR - AR) * AH_hours
    const variansKadar = decMul(decSub(sr, ar), totalAhInHours);

    // Efficiency Variance = (SH_dibenarkan - AH_hours) * SR
    const variansKecekapan = decMul(decSub(stdJamDibenarkan, totalAhInHours), sr);

    // Total Variance = Kos Standard Dibenarkan - Kos Sebenar
    const variansJumlah = decSub(kosStandardDibenarkan, kosSebenar);

    return {
      id: item.id,
      nama: item.nama,
      stdJamPerUnit: shPerUnit,
      stdKadarPerJam: sr,
      sebenarJamJumlah: actualResolved.batchHours,
      sebenarKadarPerJam: ar,
      stdJamDibenarkan,
      kosStandardDibenarkan,
      kosSebenar,
      variansKadar,
      variansKecekapan,
      variansJumlah,
      keadaanKadar: getVarianceCode(variansKadar),
      keadaanKecekapan: getVarianceCode(variansKecekapan),
      keadaanJumlah: getVarianceCode(variansJumlah),
    };
  });
}

// Analisis Varians Overhead Berubah
export interface VariansOverheadBerubahDetail {
  id: string;
  nama: string;
  stdKosPerUnit: number;
  sebenarKosJumlah: number;
  kosStandardDibenarkan: number; // stdKosPerUnit * Q_act
  kosSebenar: number;
  variansSimbahan: number;       // Standard Dibenarkan - Sebenar
  keadaan: VarianceStatusCode;
}

export function analisisVariansOverheadBerubah(
  Q_act: number,
  overheadBerubah: OverheadBerubah[],
  batchQtyStdInput = 1,
  batchQtyActInput?: number,
  totalStdHoursBatch = 0,
  totalActHoursBatch = 0
): VariansOverheadBerubahDetail[] {
  const Q = Math.max(0, safeNum(Q_act));
  const batchQtyStd = Math.max(0, safeNum(batchQtyStdInput || 1));
  const hasExplicitActualBatch = batchQtyActInput !== undefined && batchQtyActInput !== null;
  const batchQtyAct = hasExplicitActualBatch ? Math.max(0, safeNum(batchQtyActInput)) : batchQtyStd;

  return overheadBerubah.map(item => {
    const stdBatchCost = resolveStandardOverheadBatchCost(item, batchQtyStd, totalStdHoursBatch, Q);
    const stdPerUnit = batchQtyStd > 0 ? decDiv(stdBatchCost, batchQtyStd) : 0;
    const kosStandardDibenarkan = decMul(stdPerUnit, Q);

    const actualResolved = resolveActualOverheadItem(
      item,
      batchQtyStd,
      batchQtyAct,
      Q,
      totalActHoursBatch,
      hasExplicitActualBatch
    );
    const kosSebenar = actualResolved.totalCostForQ;
    const variansSimbahan = decSub(kosStandardDibenarkan, kosSebenar);

    return {
      id: item.id,
      nama: item.nama,
      stdKosPerUnit: stdPerUnit,
      sebenarKosJumlah: kosSebenar,
      kosStandardDibenarkan,
      kosSebenar,
      variansSimbahan,
      keadaan: getVarianceCode(variansSimbahan),
    };
  });
}

// Analisis Varians Overhead Tetap
export interface VariansOverheadTetapDetail {
  id: string;
  nama: string;
  stdKosMingguan: number;
  sebenarKosJumlah: number;
  variansPerbelanjaan: number; // Standard Budget - Sebenar
  keadaan: VarianceStatusCode;
}

export function analisisVariansOverheadTetap(
  overheadTetap: OverheadTetap[]
): VariansOverheadTetapDetail[] {
  return overheadTetap.map(item => {
    const budget = Math.max(0, safeNum(item.stdKosMingguan));
    const actual = Math.max(0, safeNum(item.sebenarKosJumlah));
    const variansPerbelanjaan = decSub(budget, actual);

    return {
      id: item.id,
      nama: item.nama,
      stdKosMingguan: budget,
      sebenarKosJumlah: actual,
      variansPerbelanjaan,
      keadaan: getVarianceCode(variansPerbelanjaan),
    };
  });
}

// Titik Pulang Modal (BEP) Results
export interface AnalisisBEP {
  kosTetap: number;
  hargaJualanMangkuk: number;
  kosBerubahMangkuk: number;
  marginCarumanMangkuk: number; // Harga Jualan - Kos Berubah
  nisbahMarginCaruman: number;  // Margin Caruman / Harga Jualan
  bepMangkuk: number;           // Math.ceil(Kos Tetap / Margin Caruman Seunit) (0 if FC=0 or unattainable)
  bepRM: number;                // bepMangkuk * Harga Jualan
  marginKeselamatanUnit: number;// Kuantiti Jualan - bepMangkuk
  marginKeselamatanPeratus: number; // (Margin Keselamatan Unit / Kuantiti Jualan) * 100
  kuantitiJualan: number;
  isAttainable: boolean;        // True strictly when contribution margin > 0 (or FC == 0 & price >= varCost)
  status: "attainable" | "zero_margin" | "negative_margin";
  statusMessage: string;
}

/**
 * Calculates Break-Even Point (BEP) and Margin of Safety.
 * - Rounds Break-Even Units UP to the next whole unit (Math.ceil after tiny dust snap).
 * - Break-Even Sales (RM) = Break-Even Units × Selling Price.
 * - Strictly checks zero/negative contribution margin and zero fixed costs.
 */
export function kiraAnalisisBEP(
  fixedCosts: number,
  sellingPrice: number,
  variableCostPerUnit: number,
  salesQuantity: number,
  lang?: Language
): AnalisisBEP {
  const effectiveLang: Language = lang || getStoredLanguage();
  const safeFixed = Math.max(0, safeNum(fixedCosts));
  const safePrice = Math.max(0, safeNum(sellingPrice));
  const safeVarCost = Math.max(0, safeNum(variableCostPerUnit));
  const safeSalesQty = Math.max(0, safeNum(salesQuantity));

  const marginCarumanMangkuk = decSub(safePrice, safeVarCost);
  const nisbahMarginCaruman = safePrice > 0 ? decDiv(marginCarumanMangkuk, safePrice) : 0;

  const isAttainable = marginCarumanMangkuk > VARIANCE_EPSILON;

  let bepMangkuk = 0;
  let bepRM = 0;
  let marginKeselamatanUnit = 0;
  let marginKeselamatanPeratus = 0;
  let status: "attainable" | "zero_margin" | "negative_margin" = "attainable";
  let statusMessage = tr(effectiveLang, "bep.attainable");

  if (isAttainable) {
    if (safeFixed <= 0) {
      bepMangkuk = 0;
      bepRM = 0;
    } else {
      bepMangkuk = ceilWholeUnits(decDiv(safeFixed, marginCarumanMangkuk));
      bepRM = decMul(bepMangkuk, safePrice);
    }
    marginKeselamatanUnit = decSub(safeSalesQty, bepMangkuk);
    marginKeselamatanPeratus = safeSalesQty > 0 ? decMul(decDiv(marginKeselamatanUnit, safeSalesQty), 100) : 0;
  } else if (Math.abs(marginCarumanMangkuk) <= VARIANCE_EPSILON) {
    status = "zero_margin";
    statusMessage = tr(effectiveLang, "bep.zeroMargin");
  } else {
    status = "negative_margin";
    statusMessage = tr(effectiveLang, "bep.negativeMargin");
  }

  return {
    kosTetap: safeFixed,
    hargaJualanMangkuk: safePrice,
    kosBerubahMangkuk: safeVarCost,
    marginCarumanMangkuk,
    nisbahMarginCaruman,
    bepMangkuk,
    bepRM,
    marginKeselamatanUnit,
    marginKeselamatanPeratus,
    kuantitiJualan: safeSalesQty,
    isAttainable,
    status,
    statusMessage,
  };
}

/**
 * Unified Financial Statement Engine (Single Source of Truth).
 * Guarantees strict reconciliation:
 * - Revenue - Cost of Goods Sold (COGS) = Gross Profit
 * - Gross Profit - Operating Expenses = Net Profit
 * - Revenue - Total Variable Costs = Contribution Margin
 * - Contribution Margin - Total Fixed Costs = Net Profit
 */
export interface PenyataKewanganSisi {
  unitsSold: number;
  sellingPrice: number;
  revenue: number;
  directMaterials: number;
  directLabour: number;
  variableMoh: number;
  fixedMoh: number;
  totalMoh: number;
  totalProductionCost: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
  operatingExpenses: number;
  variableOpEx: number;
  fixedOpEx: number;
  totalVariableCosts: number;
  totalFixedCosts: number;
  contributionMargin: number;
  contributionMarginPct: number;
  netProfit: number;
  netMarginPct: number;
}

export interface PenyataKewanganLengkap {
  standard: PenyataKewanganSisi;
  actual: PenyataKewanganSisi;
  stdSummary: RingkasanKos;
  actSummary: RingkasanKos;
}

export function kiraPenyataKewangan(
  config: KonfigurasiSistem,
  bahanMentah: BahanMentah[],
  buruhLangsung: BuruhLangsung[],
  overheadBerubah: OverheadBerubah[],
  overheadTetap: OverheadTetap[]
): PenyataKewanganLengkap {
  const stdSummary = kiraRingkasanKosStandard(config, bahanMentah, buruhLangsung, overheadBerubah, overheadTetap);
  const actSummary = kiraRingkasanKosSebenar(config, bahanMentah, buruhLangsung, overheadBerubah, overheadTetap);

  const qStd = Math.max(0, safeNum(config.sasaranKuantitiStandard));
  const qAct = Math.max(0, safeNum(config.kuantitiSebenarDijual));
  const batchStd = stdSummary.kuantitiKelompok;
  const { batchQtyAct, hasExplicitActualBatch } = resolveActualBatchOutput(config);

  const stdHoursBatch = buruhLangsung.reduce((s, item) => decAdd(s, resolveStandardLaborEntry(item).totalHours), 0);
  const actHoursBatch = buruhLangsung.reduce(
    (s, item) => decAdd(s, resolveActualLaborItem(item, batchStd, batchQtyAct, qAct, hasExplicitActualBatch).batchHours),
    0
  );

  let stdVarMoh = 0;
  let stdVarOpEx = 0;
  let actVarMoh = 0;
  let actVarOpEx = 0;

  overheadBerubah.forEach((item) => {
    const isOpEx = item.pengelasan === "operating";
    const stdBatch = resolveStandardOverheadBatchCost(item, batchStd, stdHoursBatch, qStd);
    const stdWeekly = batchStd > 0 ? decMul(decDiv(stdBatch, batchStd), qStd) : 0;
    const actWeekly = resolveActualOverheadItem(item, batchStd, batchQtyAct, qAct, actHoursBatch, hasExplicitActualBatch).totalCostForQ;

    if (isOpEx) {
      stdVarOpEx = decAdd(stdVarOpEx, stdWeekly);
      actVarOpEx = decAdd(actVarOpEx, actWeekly);
    } else {
      stdVarMoh = decAdd(stdVarMoh, stdWeekly);
      actVarMoh = decAdd(actVarMoh, actWeekly);
    }
  });

  let stdFixedMoh = 0;
  let stdFixedOpEx = 0;
  let actFixedMoh = 0;
  let actFixedOpEx = 0;

  overheadTetap.forEach((item) => {
    const isMoh = item.pengelasan === "manufacturing";
    const sAmt = Math.max(0, safeNum(item.stdKosMingguan));
    const aAmt = Math.max(0, safeNum(item.sebenarKosJumlah));
    if (isMoh) {
      stdFixedMoh = decAdd(stdFixedMoh, sAmt);
      actFixedMoh = decAdd(actFixedMoh, aAmt);
    } else {
      stdFixedOpEx = decAdd(stdFixedOpEx, sAmt);
      actFixedOpEx = decAdd(actFixedOpEx, aAmt);
    }
  });

  const buildSide = (
    unitsSold: number,
    sellingPrice: number,
    summary: RingkasanKos,
    varMoh: number,
    fixedMoh: number,
    varOpEx: number,
    fixedOpEx: number
  ): PenyataKewanganSisi => {
    const dm = decMul(summary.bahanMentahSemangkuk, unitsSold);
    const dl = decMul(summary.buruhLangsungSemangkuk, unitsSold);
    const totalMoh = decAdd(varMoh, fixedMoh);
    const totalProductionCost = decAdd(dm, dl, totalMoh);
    const cogs = totalProductionCost;
    const revenue = summary.jumlahHasilMingguan;
    const grossProfit = decSub(revenue, cogs);
    const grossMarginPct = revenue > 0 ? decMul(decDiv(grossProfit, revenue), 100) : 0;
    const operatingExpenses = decAdd(varOpEx, fixedOpEx);
    const totalVariableCosts = summary.jumlahKosBerubahMingguan;
    const totalFixedCosts = summary.jumlahKosTetapMingguan;
    const contributionMargin = decSub(revenue, totalVariableCosts);
    const contributionMarginPct = revenue > 0 ? decMul(decDiv(contributionMargin, revenue), 100) : 0;
    const netProfit = decSub(grossProfit, operatingExpenses);
    const netMarginPct = revenue > 0 ? decMul(decDiv(netProfit, revenue), 100) : 0;

    return {
      unitsSold,
      sellingPrice: Math.max(0, safeNum(sellingPrice)),
      revenue,
      directMaterials: dm,
      directLabour: dl,
      variableMoh: varMoh,
      fixedMoh,
      totalMoh,
      totalProductionCost,
      cogs,
      grossProfit,
      grossMarginPct,
      operatingExpenses,
      variableOpEx: varOpEx,
      fixedOpEx,
      totalVariableCosts,
      totalFixedCosts,
      contributionMargin,
      contributionMarginPct,
      netProfit,
      netMarginPct,
    };
  };

  return {
    standard: buildSide(
      qStd,
      config.hargaJualanStandard,
      stdSummary,
      stdVarMoh,
      stdFixedMoh,
      stdVarOpEx,
      stdFixedOpEx
    ),
    actual: buildSide(
      qAct,
      config.hargaJualanSebenar,
      actSummary,
      actVarMoh,
      actFixedMoh,
      actVarOpEx,
      actFixedOpEx
    ),
    stdSummary,
    actSummary,
  };
}

/**
 * Distinguishes profit margin from markup:
 * - Profit Margin = ((Selling Price - Total Cost) / Selling Price) * 100
 * - Markup = ((Selling Price - Total Cost) / Total Cost) * 100
 */
export function kiraProfitMargin(sellingPrice: number, totalCost: number): number {
  const sp = safeNum(sellingPrice);
  const cost = safeNum(totalCost);
  if (sp <= 0) return 0;
  return decMul(decDiv(decSub(sp, cost), sp), 100);
}

export function kiraMarkup(sellingPrice: number, totalCost: number): number {
  const sp = safeNum(sellingPrice);
  const cost = safeNum(totalCost);
  if (cost <= 0) return 0;
  return decMul(decDiv(decSub(sp, cost), cost), 100);
}

export {
  FINANCIAL_COLORS,
  getProfitStatus,
  getVarianceStatus,
  getMarginStatus,
  getFinancialColor,
  formatPercentage,
  formatQuantity,
} from "./financialColors";
