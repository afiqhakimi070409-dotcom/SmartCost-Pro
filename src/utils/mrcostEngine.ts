/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { BahanMentah, BuruhLangsung, OverheadBerubah, OverheadTetap, KonfigurasiSistem } from "../types.ts";
import { tr, getLocale, type Language } from "./i18n.ts";
import { roundToPrecision } from "./financialColors.ts";

function fmtAmt(val: number): string {
  const clean = roundToPrecision(val, 6);
  const abs = Math.abs(clean);
  if (abs > 0.00005 && abs < 0.01) {
    return roundToPrecision(clean, 4).toLocaleString("en-US", {
      minimumFractionDigits: 3,
      maximumFractionDigits: 4,
    });
  }
  return roundToPrecision(clean, 2).toFixed(2);
}

// ============================================================================
// 1. KECERDASAN UNIT DAN PENUKARAN (UNIT INTELLIGENCE & CONVERSION ENGINE)
// ============================================================================

export type UnitCategory = "mass" | "volume" | "length" | "time" | "count" | "unknown";

export interface UnitDefinition {
  canonical: string;
  category: UnitCategory;
  factorToBase: number; // Factor to convert this unit into the base unit of the category
  aliases: string[];
}

// Base units:
// mass: gram (g)
// volume: mililiter (ml)
// length: milimeter (mm)
// time: minit (min)
// count: unit (unit)
export const UNIT_DEFINITIONS: Record<string, UnitDefinition> = {
  // --- Jisim / Berat (Base: gram) ---
  mg: { canonical: "mg", category: "mass", factorToBase: 0.001, aliases: ["mg", "miligram", "milligram", "milligrams"] },
  g: { canonical: "g", category: "mass", factorToBase: 1, aliases: ["g", "gram", "grams", "gm"] },
  kg: { canonical: "kg", category: "mass", factorToBase: 1000, aliases: ["kg", "kilogram", "kilograms", "kilo", "kilos"] },
  tan: { canonical: "tan", category: "mass", factorToBase: 1000000, aliases: ["tan", "ton", "tonne", "tonnes", "metric ton", "metric tonnes"] },
  lbs: { canonical: "lbs", category: "mass", factorToBase: 453.59237, aliases: ["lb", "lbs", "pound", "pounds"] },
  oz: { canonical: "oz", category: "mass", factorToBase: 28.3495, aliases: ["oz", "ounce", "ounces"] },

  // --- Isipadu / Cecair (Base: mililiter) ---
  ml: { canonical: "ml", category: "volume", factorToBase: 1, aliases: ["ml", "mililiter", "milliliter", "milliliters", "cc"] },
  l: { canonical: "L", category: "volume", factorToBase: 1000, aliases: ["l", "liter", "liters", "ltr", "litre", "litres"] },

  // --- Ukuran Panjang (Base: milimeter) ---
  mm: { canonical: "mm", category: "length", factorToBase: 1, aliases: ["mm", "milimeter", "millimeter", "millimeters"] },
  cm: { canonical: "cm", category: "length", factorToBase: 10, aliases: ["cm", "sentimeter", "centimeter", "centimeters"] },
  m: { canonical: "m", category: "length", factorToBase: 1000, aliases: ["m", "meter", "metre", "meters", "metres"] },

  // --- Masa (Base: minit) ---
  s: { canonical: "saat", category: "time", factorToBase: 1 / 60, aliases: ["s", "sec", "saat", "second", "seconds"] },
  min: { canonical: "minit", category: "time", factorToBase: 1, aliases: ["min", "minit", "minute", "minutes"] },
  jam: { canonical: "jam", category: "time", factorToBase: 60, aliases: ["jam", "hr", "hour", "hours", "hrs"] },
  hari: { canonical: "hari", category: "time", factorToBase: 1440, aliases: ["hari", "day", "days"] },

  // --- Kuantiti / Bilangan (Base: unit) ---
  unit: { canonical: "unit", category: "count", factorToBase: 1, aliases: ["unit", "units", "pcs", "piece", "pieces"] },
  keping: { canonical: "keping", category: "count", factorToBase: 1, aliases: ["keping", "kpg", "sheet", "sheets", "slice", "slices"] },
  batang: { canonical: "batang", category: "count", factorToBase: 1, aliases: ["batang", "roll", "rolls", "stick", "sticks"] },
  cucuk: { canonical: "cucuk", category: "count", factorToBase: 1, aliases: ["cucuk", "skewer", "skewers"] },
  pinggan: { canonical: "pinggan", category: "count", factorToBase: 1, aliases: ["pinggan", "plate", "plates", "servings", "serving"] },
  cawan: { canonical: "cawan", category: "count", factorToBase: 1, aliases: ["cawan", "cup", "cups"] },
  bungkus: { canonical: "bungkus", category: "count", factorToBase: 1, aliases: ["bungkus", "pack", "packs", "packet", "packets"] },
  pek: { canonical: "pek", category: "count", factorToBase: 1, aliases: ["pek", "peket"] },
  biji: { canonical: "biji", category: "count", factorToBase: 1, aliases: ["biji", "bj", "buah"] },
  bekas: { canonical: "bekas", category: "count", factorToBase: 1, aliases: ["bekas", "container", "containers", "tub", "bks"] },
  botol: { canonical: "botol", category: "count", factorToBase: 1, aliases: ["botol", "bottle", "bottles", "btl"] },
  set: { canonical: "set", category: "count", factorToBase: 1, aliases: ["set", "sets"] },
  dozen: { canonical: "dozen", category: "count", factorToBase: 12, aliases: ["dozen", "doz", "selusin"] },
  kotak: { canonical: "kotak", category: "count", factorToBase: 1, aliases: ["kotak", "box", "boxes"] },
  karton: { canonical: "karton", category: "count", factorToBase: 1, aliases: ["karton", "carton", "ctn"] },
};

/**
 * Normalizes a unit string into its canonical representation.
 */
export function normalizeUnit(rawUnit: string): { canonical: string; category: UnitCategory } {
  if (!rawUnit) return { canonical: "unit", category: "count" };
  const clean = rawUnit.trim().toLowerCase();

  for (const [, def] of Object.entries(UNIT_DEFINITIONS)) {
    if (def.aliases.includes(clean)) {
      return { canonical: def.canonical, category: def.category };
    }
  }

  return { canonical: rawUnit.trim(), category: "unknown" };
}

/**
 * Checks if two units are compatible for direct mathematical conversion.
 */
export function areUnitsCompatible(unitA: string, unitB: string): boolean {
  const normA = normalizeUnit(unitA);
  const normB = normalizeUnit(unitB);

  if (normA.category === "unknown" || normB.category === "unknown") {
    return normA.canonical.toLowerCase() === normB.canonical.toLowerCase();
  }

  return normA.category === normB.category;
}

export interface UnitConversionResult {
  success: boolean;
  ratio?: number; // Multiply quantity in fromUnit by ratio to get quantity in toUnit
  convertedValue?: number;
  explanation: string;
}

/**
 * Converts a quantity from one unit to another within the same category.
 * E.g., 500 g to kg => 0.5 kg.
 * 1 kg to g => 1,000 g.
 */
export function convertUnit(
  value: number,
  fromUnit: string,
  toUnit: string,
  lang: Language = "en"
): UnitConversionResult {
  const normFrom = normalizeUnit(fromUnit);
  const normTo = normalizeUnit(toUnit);

  if (normFrom.canonical.toLowerCase() === normTo.canonical.toLowerCase()) {
    return {
      success: true,
      ratio: 1,
      convertedValue: value,
      explanation: tr(lang, "utils.unitSame", {
        value,
        from: normFrom.canonical,
        to: normTo.canonical,
      }),
    };
  }

  if (normFrom.category !== normTo.category || normFrom.category === "unknown") {
    return {
      success: false,
      explanation: tr(lang, "utils.unitIncompatible", {
        from: fromUnit,
        fromCat: normFrom.category,
        to: toUnit,
        toCat: normTo.category,
      }),
    };
  }

  // Find definitions
  const defFrom = Object.values(UNIT_DEFINITIONS).find((d) => d.aliases.includes(fromUnit.trim().toLowerCase()));
  const defTo = Object.values(UNIT_DEFINITIONS).find((d) => d.aliases.includes(toUnit.trim().toLowerCase()));

  if (!defFrom || !defTo) {
    return {
      success: false,
      explanation: tr(lang, "utils.unitNotFound", { from: fromUnit, to: toUnit }),
    };
  }

  // Convert to base, then base to target
  const valueInBase = value * defFrom.factorToBase;
  const convertedValue = valueInBase / defTo.factorToBase;
  const ratio = defFrom.factorToBase / defTo.factorToBase;

  return {
    success: true,
    ratio,
    convertedValue,
    explanation: tr(lang, "utils.unitConverted", {
      value,
      from: defFrom.canonical,
      converted: convertedValue.toLocaleString(getLocale(lang), { maximumFractionDigits: 4 }),
      to: defTo.canonical,
      ratio,
    }),
  };
}

/**
 * Solves standard material costing when purchase unit differs from recipe/usage unit.
 */
export function calculateUsageCostFromPurchase({
  purchasePrice,
  purchaseQty = 1,
  purchaseUnit,
  usageQty,
  usageUnit,
  lang = "en",
}: {
  purchasePrice: number;
  purchaseQty?: number;
  purchaseUnit: string;
  usageQty: number;
  usageUnit: string;
  lang?: Language;
}): {
  success: boolean;
  cost: number;
  pricePerUsageUnit: number;
  explanation: string;
} {
  if (purchaseQty <= 0) {
    return {
      success: false,
      cost: 0,
      pricePerUsageUnit: 0,
      explanation: tr(lang, "utils.purchaseQtyZero"),
    };
  }

  const conversion = convertUnit(usageQty, usageUnit, purchaseUnit, lang);

  if (!conversion.success || conversion.convertedValue === undefined) {
    return {
      success: false,
      cost: 0,
      pricePerUsageUnit: 0,
      explanation: conversion.explanation,
    };
  }

  const effectivePurchaseRate = roundToPrecision(purchasePrice / purchaseQty, 6);
  const cost = roundToPrecision(conversion.convertedValue * effectivePurchaseRate, 6);
  const pricePerUsageUnit = usageQty > 0 ? roundToPrecision(cost / usageQty, 6) : 0;

  return {
    success: true,
    cost: roundToPrecision(cost, 4),
    pricePerUsageUnit: roundToPrecision(pricePerUsageUnit, 4),
    explanation: tr(lang, "utils.usageCostExplanation", {
      rate: fmtAmt(effectivePurchaseRate),
      pUnit: purchaseUnit,
      uQty: usageQty,
      uUnit: usageUnit,
      converted: conversion.convertedValue,
      cost: fmtAmt(cost),
    }),
  };
}

// ============================================================================
// 2. PENGESANAN KESILAPAN DAN ANOMALI (ANOMALY & ERROR DETECTION ENGINE)
// ============================================================================

export interface AnomaliData {
  id: string;
  tahap: "kritikal" | "amaran" | "maklumat";
  kategori: string;
  item: string;
  sebab: string;
  cadangan: string;
  suggestedFixValue?: {
    hargaJualanStandard?: number;
    sasaranKuantitiStandard?: number;
  };
}

export function auditDataPerniagaan({
  config,
  bahanMentah = [],
  buruhLangsung = [],
  overheadBerubah = [],
  overheadTetap = [],
  language = "en",
}: {
  config: KonfigurasiSistem;
  bahanMentah?: BahanMentah[];
  buruhLangsung?: BuruhLangsung[];
  overheadBerubah?: OverheadBerubah[];
  overheadTetap?: OverheadTetap[];
  language?: "en" | "ms";
}): AnomaliData[] {
  const anomali: AnomaliData[] = [];
  const isEn = language === "en";
  const currency = config.currency || "RM";

  const Q_std = Number(config.sasaranKuantitiStandard || 0);
  const Q_act = Number(config.kuantitiSebenarDijual || 0);
  const P_std = Number(config.hargaJualanStandard || 0);
  const P_act = Number(config.hargaJualanSebenar || 0);

  // 1. Kuantiti kosong atau tidak munasabah
  if (Q_std <= 0) {
    anomali.push({
      id: "qty-std-zero",
      tahap: "kritikal",
      kategori: isEn ? "Target Volume" : "Kuantiti Sasaran",
      item: isEn ? "Standard Target Volume" : "Sasaran Kuantiti Piawai",
      sebab: isEn 
        ? "Standard target volume is 0 or negative, preventing unit cost and break-even calculations." 
        : "Sasaran kuantiti piawai bernilai 0 atau negatif, menyebabkan pengiraan kos seunit dan Titik Pulang Modal tidak dapat dijana.",
      cadangan: isEn
        ? "Enter a realistic weekly production target (e.g., 500 or 1,000 units)."
        : "Masukkan sasaran kuantiti pengeluaran mingguan yang realistik (cth: 500 atau 1,000 unit).",
      suggestedFixValue: { sasaranKuantitiStandard: 1000 },
    });
  }

  if (Q_act < 0) {
    anomali.push({
      id: "qty-act-negative",
      tahap: "kritikal",
      kategori: isEn ? "Actual Volume" : "Kuantiti Sebenar",
      item: isEn ? "Actual Quantity Sold" : "Kuantiti Sebenar Dijual",
      sebab: isEn ? "Actual quantity sold cannot be negative." : "Kuantiti jualan sebenar bernilai negatif.",
      cadangan: isEn ? "Correct actual quantity to a positive number or 0." : "Betulkan nilai kuantiti sebenar kepada angka positif atau 0 jika tiada jualan.",
    });
  }

  // 2. Harga jualan tidak sah
  if (P_std <= 0) {
    anomali.push({
      id: "price-std-zero",
      tahap: "kritikal",
      kategori: isEn ? "Selling Price" : "Harga Jualan",
      item: isEn ? "Standard Selling Price" : "Harga Jualan Piawai",
      sebab: isEn ? "Standard selling price is 0 or negative." : "Harga jualan piawai ialah RM 0.00 atau negatif.",
      cadangan: isEn
        ? "Set a profitable selling price that recovers raw materials, labour, overhead, and provides target margin."
        : "Tetapkan harga jualan yang menampung kos bahan, buruh, dan margin keuntungan yang disasarkan.",
      suggestedFixValue: { hargaJualanStandard: 4.49 },
    });
  }

  // 3. Kira kos berubah seunit standard
  const kosBahanSeunitStd = roundToPrecision(bahanMentah.reduce((acc, b) => acc + (b.stdKuantitiPerUnit * b.stdHargaPerUnit), 0), 6);
  const kosBuruhSeunitStd = roundToPrecision(buruhLangsung.reduce((acc, l) => acc + (l.stdJamPerUnit * l.stdKadarPerJam), 0), 6);
  const kosOverheadBerubahSeunitStd = roundToPrecision(overheadBerubah.reduce((acc, o) => acc + o.stdKosPerUnit, 0), 6);
  const jumlahKosBerubahSeunitStd = roundToPrecision(kosBahanSeunitStd + kosBuruhSeunitStd + kosOverheadBerubahSeunitStd, 6);

  const kosTetapStdMingguan = roundToPrecision(overheadTetap.reduce((acc, t) => acc + t.stdKosMingguan, 0), 6);
  const kosTetapSeunitStd = Q_std > 0 ? roundToPrecision(kosTetapStdMingguan / Q_std, 6) : 0;
  const jumlahKosPenuhSeunitStd = roundToPrecision(jumlahKosBerubahSeunitStd + kosTetapSeunitStd, 6);

  // 4. Harga jualan lebih rendah daripada kos (Selling price below cost)
  if (P_std > 0 && P_std < jumlahKosBerubahSeunitStd) {
    const targetHealthyRaw = jumlahKosPenuhSeunitStd / (1 - 0.35);
    const priceDecimals = targetHealthyRaw > 0 && targetHealthyRaw < 0.01 ? 4 : 2;
    const targetHealthyPrice = roundToPrecision(targetHealthyRaw, priceDecimals) || 4.49;
    const roundedRecommended = jumlahKosPenuhSeunitStd < 1 ? Math.max(0.01, targetHealthyPrice) : Math.max(4.49, targetHealthyPrice);

    anomali.push({
      id: "price-below-variable-cost",
      tahap: "kritikal",
      kategori: isEn ? "Margin Deficit" : "Ketirisan Margin",
      item: isEn ? "Standard Selling Price" : "Harga Jualan Piawai",
      sebab: isEn
        ? `Selling price (${currency}${fmtAmt(P_std)}) is LOWER than variable cost per unit (${currency}${fmtAmt(jumlahKosBerubahSeunitStd)}). This yields a negative contribution margin (-${currency}${fmtAmt(jumlahKosBerubahSeunitStd - P_std)}/unit). Every unit sold incurs a direct loss.`
        : `Harga jualan (${currency}${fmtAmt(P_std)}) adalah LEBIH RENDAH daripada kos berubah seunit (${currency}${fmtAmt(jumlahKosBerubahSeunitStd)}). Ini menghasilkan margin sumbangan negatif (-${currency}${fmtAmt(jumlahKosBerubahSeunitStd - P_std)}/unit). Setiap unit yang dijual mengalami kerugian langsung.`,
      cadangan: isEn
        ? `Increase selling price to at least ${currency}${fmtAmt(jumlahKosBerubahSeunitStd)}, or recommended ${currency}${fmtAmt(roundedRecommended)} for a healthy ~35% margin.`
        : `Naikkan harga jualan sekurang-kurangnya ke atas ${currency}${fmtAmt(jumlahKosBerubahSeunitStd)}, atau disyorkan ${currency}${fmtAmt(roundedRecommended)} untuk sasaran margin ~35%.`,
      suggestedFixValue: { hargaJualanStandard: roundedRecommended },
    });
  } else if (P_std > 0 && P_std < jumlahKosPenuhSeunitStd) {
    const targetHealthyRaw = jumlahKosPenuhSeunitStd / (1 - 0.30);
    const priceDecimals = targetHealthyRaw > 0 && targetHealthyRaw < 0.01 ? 4 : 2;
    const targetHealthyPrice = roundToPrecision(targetHealthyRaw, priceDecimals) || 4.00;
    anomali.push({
      id: "price-below-full-cost",
      tahap: "amaran",
      kategori: isEn ? "Net Operating Loss" : "Kerugian Bersih",
      item: isEn ? "Standard Selling Price" : "Harga Jualan Piawai",
      sebab: isEn
        ? `Selling price (${currency}${fmtAmt(P_std)}) covers variable costs but fails to absorb fixed overhead (total full cost per unit is ${currency}${fmtAmt(jumlahKosPenuhSeunitStd)}).`
        : `Harga jualan (${currency}${fmtAmt(P_std)}) menampung kos berubah tetapi tidak mencukupi untuk menampung kos tetap (jumlah kos penuh seunit ${currency}${fmtAmt(jumlahKosPenuhSeunitStd)}).`,
      cadangan: isEn
        ? `Consider adjusting selling price to at least ${currency}${fmtAmt(targetHealthyPrice)} or expanding sales volume beyond break-even.`
        : `Pertimbangkan menaikkan harga jualan kepada sekurang-kurangnya ${currency}${fmtAmt(targetHealthyPrice)} atau meningkatkan kuantiti jualan melepasi Titik Pulang Modal.`,
      suggestedFixValue: { hargaJualanStandard: targetHealthyPrice },
    });
  }

  // 5. Margin keuntungan luar biasa
  if (P_std > 0 && jumlahKosBerubahSeunitStd > 0) {
    const marginStdPercent = ((P_std - jumlahKosBerubahSeunitStd) / P_std) * 100;
    if (marginStdPercent > 92) {
      anomali.push({
        id: "margin-unusually-high",
        tahap: "maklumat",
        kategori: isEn ? "Unusual Margin" : "Margin Luar Biasa",
        item: isEn ? "Contribution Margin" : "Margin Sumbangan Piawai",
        sebab: isEn
          ? `Contribution margin is unusually high (${marginStdPercent.toFixed(1)}%). Please check whether any raw materials or labour expenses were omitted.`
          : `Margin sumbangan adalah sangat tinggi (${marginStdPercent.toFixed(1)}%). Sila sahkan sama ada terdapat kos bahan langsung atau buruh yang tertinggal dalam helaian.`,
        cadangan: isEn
          ? "Verify that all packaging, direct labour, and utility costs are registered."
          : "Semak semula senarai bahan dan overhed untuk memastikan tiada komponen kos yang tercicir.",
      });
    }
  }

  // 6. Kos negatif atau tidak munasabah dalam item
  bahanMentah.forEach((b, idx) => {
    if (b.stdHargaPerUnit < 0 || b.sebenarHargaPerUnit < 0 || b.stdKuantitiPerUnit < 0 || b.sebenarKuantitiJumlah < 0) {
      anomali.push({
        id: `bm-negative-${b.id || idx}`,
        tahap: "kritikal",
        kategori: isEn ? "Negative Cost" : "Kos Negatif",
        item: `${isEn ? "Material: " : "Bahan: "}${b.nama}`,
        sebab: isEn ? "Raw material quantity or unit price contains negative numbers." : "Nilai kuantiti atau harga bahan mentah mengandungi angka negatif.",
        cadangan: isEn ? "Update to valid positive figures." : "Kemas kini nilai kepada nombor positif yang sah.",
      });
    }

    // Peningkatan kos bahan yang ketara (> 20%)
    if (b.stdHargaPerUnit > 0 && b.sebenarHargaPerUnit > 0) {
      const lonjakan = ((b.sebenarHargaPerUnit - b.stdHargaPerUnit) / b.stdHargaPerUnit) * 100;
      if (lonjakan >= 20) {
        anomali.push({
          id: `bm-surge-${b.id || idx}`,
          tahap: "amaran",
          kategori: isEn ? "Material Price Surge" : "Lonjakan Harga Bahan",
          item: `${isEn ? "Material: " : "Bahan: "}${b.nama}`,
          sebab: isEn
            ? `Actual price (${currency}${fmtAmt(b.sebenarHargaPerUnit)}) surged by ${lonjakan.toFixed(1)}% compared to standard (${currency}${fmtAmt(b.stdHargaPerUnit)}).`
            : `Harga sebenar (${currency}${fmtAmt(b.sebenarHargaPerUnit)}) melonjak sebanyak ${lonjakan.toFixed(1)}% berbanding harga piawai (${currency}${fmtAmt(b.stdHargaPerUnit)}).`,
          cadangan: isEn
            ? "Renegotiate volume discounts with vendor or evaluate alternative suppliers."
            : "Runding semula harga pukal dengan pembekal atau teroka pembekal alternatif bagi membendung varians harga tidak menguntungkan.",
        });
      }
    }

    // Unit semakan
    if (!b.unit || b.unit.trim() === "") {
      anomali.push({
        id: `bm-empty-unit-${b.id || idx}`,
        tahap: "maklumat",
        kategori: isEn ? "Missing Unit" : "Unit Bahan Tidak Lengkap",
        item: `${isEn ? "Material: " : "Bahan: "}${b.nama}`,
        sebab: isEn ? "No measurement unit specified for this raw material." : "Tiada unit pengukuran (cth: kg, g, liter, unit) dinyatakan untuk bahan ini.",
        cadangan: isEn ? "Specify exact unit of measurement (e.g. kg, sheets, lbs)." : "Nyatakan unit bahan yang tepat untuk memastikan ketepatan penukaran sukatan.",
      });
    }
  });

  buruhLangsung.forEach((bl, idx) => {
    if (bl.stdKadarPerJam < 0 || bl.sebenarKadarPerJam < 0 || bl.stdJamPerUnit < 0 || bl.sebenarJamJumlah < 0) {
      anomali.push({
        id: `bl-negative-${bl.id || idx}`,
        tahap: "kritikal",
        kategori: isEn ? "Negative Rate" : "Kos Negatif",
        item: `${isEn ? "Labour: " : "Buruh: "}${bl.nama}`,
        sebab: isEn ? "Labour rate or hours contain negative values." : "Kadar jam atau bilangan jam buruh mengandungi nilai negatif.",
        cadangan: isEn ? "Correct values to positive numbers." : "Betulkan nilai kepada angka positif.",
      });
    }
  });

  // 7. Maklumat produk belum lengkap
  if (bahanMentah.length === 0) {
    anomali.push({
      id: "empty-raw-materials",
      tahap: "amaran",
      kategori: isEn ? "Incomplete Data" : "Data Tidak Lengkap",
      item: isEn ? "Direct Materials List" : "Senarai Bahan Langsung",
      sebab: isEn ? "No direct raw materials entered in worksheet." : "Tiada sebarang bahan langsung didaftarkan dalam helaian produk.",
      cadangan: isEn ? "Add key ingredients or materials to calculate production cost." : "Tambah sekurang-kurangnya satu bahan utama untuk mengira kos pengeluaran yang tepat.",
    });
  }

  return anomali;
}

// ============================================================================
// 3. PENGIRAAN DETERMINISTIK KEWANGAN (DETERMINISTIC FINANCIAL ENGINE)
// ============================================================================

export interface TestResultDetails {
  ujian: string;
  input: Record<string, any>;
  hasil: any;
  status: "PASS" | "FAIL" | "LULUS" | "GAGAL";
  catatan: string;
}

/**
 * Ujian A: Kos Seunit
 * Jumlah kos / Kuantiti unit.
 * RM100 untuk 10 unit => RM10.00 seunit.
 * Melindungi dari pembahagian dengan sifar!
 */
export function kiraKosSeunit(
  totalCost: number,
  totalUnits: number,
  lang: Language = "en"
): {
  kosSeunit: number;
  bolehDikira: boolean;
  penjelasan: string;
} {
  const isEn = lang === "en";
  if (totalUnits <= 0) {
    return {
      kosSeunit: 0,
      bolehDikira: false,
      penjelasan: isEn
        ? "Production quantity is zero or invalid. Unit cost cannot be calculated (prevents division by zero)."
        : "Kuantiti pengeluaran ialah sifar atau tidak sah. Kos seunit tidak boleh dikira (mengelakkan pembahagian dengan sifar).",
    };
  }

  const kosSeunit = roundToPrecision(totalCost / totalUnits, 6);
  return {
    kosSeunit: roundToPrecision(kosSeunit, 4),
    bolehDikira: true,
    penjelasan: isEn
      ? `Total cost RM${fmtAmt(totalCost)} divided by ${totalUnits} units = RM${fmtAmt(kosSeunit)} per unit.`
      : `Jumlah kos RM${fmtAmt(totalCost)} dibahagi dengan ${totalUnits} unit = RM${fmtAmt(kosSeunit)} seunit.`,
  };
}

/**
 * Ujian B: Margin Keuntungan & Penetapan Harga Jualan
 * Formula Perakaunan Pengurusan Rasmi:
 * Margin Keuntungan % = (Harga Jualan - Kos Seunit) / Harga Jualan * 100%
 * Harga Jualan = Kos Seunit / (1 - Margin%)
 * Contoh: Kos RM10.00, Margin 30% => RM10 / (1 - 0.30) = RM10 / 0.70 = RM14.2857... ≈ RM14.29.
 */
export function kiraHargaDariSasaranMargin(
  unitCost: number,
  targetMarginPercent: number,
  lang: Language = "en"
): {
  hargaJualan: number;
  keuntunganSeunit: number;
  marginSebenarPercent: number;
  penjelasan: string;
} {
  const isEn = lang === "en";
  if (targetMarginPercent >= 100) {
    return {
      hargaJualan: 0,
      keuntunganSeunit: 0,
      marginSebenarPercent: 0,
      penjelasan: isEn
        ? "Target profit margin cannot reach 100% or above because Price = Cost / (1 - Margin) requires a positive divisor."
        : "Sasaran margin keuntungan tidak boleh mencecah 100% ke atas kerana formula Harga = Kos / (1 - Margin) memerlukan pembahagi melebihi sifar.",
    };
  }

  const marginDecimal = targetMarginPercent / 100;
  const hargaJualanExact = unitCost / (1 - marginDecimal);
  const priceDecimals = hargaJualanExact > 0 && hargaJualanExact < 0.01 ? 4 : 2;
  const profitDecimals = priceDecimals === 4 || (unitCost > 0 && unitCost < 0.01) ? 4 : 2;
  const hargaJualanRounded = roundToPrecision(hargaJualanExact, priceDecimals);
  const keuntunganSeunit = roundToPrecision(hargaJualanRounded - unitCost, profitDecimals);
  const marginSebenarPercent = hargaJualanRounded > 0 ? (keuntunganSeunit / hargaJualanRounded) * 100 : 0;

  return {
    hargaJualan: hargaJualanRounded,
    keuntunganSeunit,
    marginSebenarPercent: roundToPrecision(marginSebenarPercent, 2),
    penjelasan: isEn
      ? `Formula: Selling Price = Cost / (1 - Margin%). Calculation: RM${fmtAmt(unitCost)} / (1 - ${marginDecimal.toFixed(2)}) = RM${fmtAmt(unitCost)} / ${(1 - marginDecimal).toFixed(2)} = RM${hargaJualanExact.toFixed(4)}... rounded to RM${fmtAmt(hargaJualanRounded)}. Unit profit: RM${fmtAmt(keuntunganSeunit)} (Margin: ${marginSebenarPercent.toFixed(1)}%).`
      : `Formula: Harga Jualan = Kos / (1 - Margin%). Pengiraan: RM${fmtAmt(unitCost)} / (1 - ${marginDecimal.toFixed(2)}) = RM${fmtAmt(unitCost)} / ${(1 - marginDecimal).toFixed(2)} = RM${hargaJualanExact.toFixed(4)}... dibundarkan kepada RM${fmtAmt(hargaJualanRounded)}. Untung seunit: RM${fmtAmt(keuntunganSeunit)} (Margin: ${marginSebenarPercent.toFixed(1)}%).`,
  };
}

/**
 * Ujian D: Kenaikan Kos (Inflation / Cost Surge)
 * Kos asal RM100 meningkat 15% => RM115.00.
 */
export function kiraKenaikanKos(
  kosAsal: number,
  peratusKenaikan: number,
  lang: Language = "en"
): {
  kosBaharu: number;
  nilaiKenaikan: number;
  penjelasan: string;
} {
  const isEn = lang === "en";
  const kenaikanDecimal = peratusKenaikan / 100;
  const nilaiKenaikan = kosAsal * kenaikanDecimal;
  const kosBaharu = kosAsal + nilaiKenaikan;

  return {
    kosBaharu: Number(kosBaharu.toFixed(2)),
    nilaiKenaikan: Number(nilaiKenaikan.toFixed(2)),
    penjelasan: isEn
      ? `Original cost RM${kosAsal.toFixed(2)} + ${peratusKenaikan}% increase (RM${nilaiKenaikan.toFixed(2)}) = New cost RM${kosBaharu.toFixed(2)}.`
      : `Kos asal RM${kosAsal.toFixed(2)} + kenaikan ${peratusKenaikan}% (RM${nilaiKenaikan.toFixed(2)}) = Kos baharu RM${kosBaharu.toFixed(2)}.`,
  };
}

/**
 * Menjalankan siri Ujian Ketepatan (A, B, C, D, E) untuk pengesahan automatik.
 */
export function jalankanUjianPengesahanMatematik(lang: Language = "en"): TestResultDetails[] {
  const ujian: TestResultDetails[] = [];
  const passLabel = tr(lang, "mrcostAi.statusPass") as "PASS" | "LULUS";
  const failLabel = tr(lang, "mrcostAi.statusFail") as "FAIL" | "GAGAL";

  const resA = kiraKosSeunit(100, 10, lang);
  ujian.push({
    ujian: tr(lang, "utils.testA"),
    input: { totalCost: 100, totalUnits: 10 },
    hasil: resA.kosSeunit,
    status: Math.abs(resA.kosSeunit - 10.00) < 0.001 ? passLabel : failLabel,
    catatan: tr(lang, "utils.testResultNote", { actual: resA.kosSeunit.toFixed(2), expected: "10.00" }),
  });

  const resB = kiraHargaDariSasaranMargin(10, 30, lang);
  ujian.push({
    ujian: tr(lang, "utils.testB"),
    input: { unitCost: 10, targetMarginPercent: 30 },
    hasil: resB.hargaJualan,
    status: Math.abs(resB.hargaJualan - 14.29) < 0.01 ? passLabel : failLabel,
    catatan: tr(lang, "utils.testBNote", { actual: resB.hargaJualan.toFixed(2) }),
  });

  const resC = calculateUsageCostFromPurchase({
    purchasePrice: 20,
    purchaseQty: 1,
    purchaseUnit: "kg",
    usageQty: 500,
    usageUnit: "g",
    lang,
  });
  ujian.push({
    ujian: tr(lang, "utils.testC"),
    input: { purchase: "1 kg @ RM20.00", usage: "500 g" },
    hasil: resC.cost,
    status: Math.abs(resC.cost - 10.00) < 0.001 ? passLabel : failLabel,
    catatan: tr(lang, "utils.testResultNote", { actual: resC.cost.toFixed(2), expected: "10.00" }),
  });

  const resD = kiraKenaikanKos(100, 15, lang);
  ujian.push({
    ujian: tr(lang, "utils.testD"),
    input: { kosAsal: 100, peratusKenaikan: 15 },
    hasil: resD.kosBaharu,
    status: Math.abs(resD.kosBaharu - 115.00) < 0.001 ? passLabel : failLabel,
    catatan: tr(lang, "utils.testResultNote", { actual: resD.kosBaharu.toFixed(2), expected: "115.00" }),
  });

  const resE = kiraKosSeunit(100, 0, lang);
  ujian.push({
    ujian: tr(lang, "utils.testE"),
    input: { totalCost: 100, totalUnits: 0 },
    hasil: resE.bolehDikira ? resE.kosSeunit : tr(lang, "utils.testEResultSafe"),
    status: !resE.bolehDikira && !isNaN(resE.kosSeunit) ? passLabel : failLabel,
    catatan: tr(lang, "utils.testENote"),
  });

  return ujian;
}

// ============================================================================
// 4. CADANGAN SIMULASI BERASINGAN (SEPARATE SIMULATION PROPOSAL ENGINE)
// ============================================================================

export interface CadanganSimulasi {
  id: string;
  tajuk: string;
  tarikhDibuat: Date;
  status: "cadangan_berasingan";
  ringkasanPerubahan: string;
  dataAsal: {
    hargaJualan: number;
    kosBerubahSeunit: number;
    kosTetapMingguan: number;
    untungMingguan: number;
    marginPercent: number;
    bepUnit: number;
    bepAttainable?: boolean;
  };
  dataSimulasi: {
    hargaJualan: number;
    kosBerubahSeunit: number;
    kosTetapMingguan: number;
    untungMingguan: number;
    marginPercent: number;
    bepUnit: number;
    bepAttainable?: boolean;
  };
  perbezaan: {
    bezaUntungMingguan: number;
    bezaMarginPercent: number;
    bezaBepUnit: number;
  };
  cadanganTindakan: string[];
  andaian: string[];
}

/**
 * Menghasilkan cadangan simulasi berasingan tanpa mengubah rekod asal pengguna.
 */
export function janaSimulasiBerasingan({
  tajuk,
  config,
  bahanMentah,
  buruhLangsung,
  overheadBerubah,
  overheadTetap,
  perubahanHargaJualan,
  perubahanKuantitiJualan,
  peratusPerubahanBahan,
  language = "en",
}: {
  tajuk: string;
  config: KonfigurasiSistem;
  bahanMentah: BahanMentah[];
  buruhLangsung: BuruhLangsung[];
  overheadBerubah: OverheadBerubah[];
  overheadTetap: OverheadTetap[];
  perubahanHargaJualan?: number;
  perubahanKuantitiJualan?: number;
  peratusPerubahanBahan?: number;
  language?: Language;
}): CadanganSimulasi {
  const currency = config.currency || "RM";
  const Q_std = config.sasaranKuantitiStandard || 1;
  const P_std = config.hargaJualanStandard || 0;

  const kosBahanStd = bahanMentah.reduce((acc, b) => acc + (b.stdKuantitiPerUnit * b.stdHargaPerUnit), 0);
  const kosBuruhStd = buruhLangsung.reduce((acc, l) => acc + (l.stdJamPerUnit * l.stdKadarPerJam), 0);
  const kosOHBStd = overheadBerubah.reduce((acc, o) => acc + o.stdKosPerUnit, 0);
  const kosBerubahStd = kosBahanStd + kosBuruhStd + kosOHBStd;
  const kosTetapStd = overheadTetap.reduce((acc, t) => acc + t.stdKosMingguan, 0);

  const hasilAsal = P_std * Q_std;
  const kosJumlahAsal = (kosBerubahStd * Q_std) + kosTetapStd;
  const untungAsal = hasilAsal - kosJumlahAsal;
  const marginAsal = P_std > 0 ? ((P_std - kosBerubahStd) / P_std) * 100 : 0;
  const cmAsal = P_std - kosBerubahStd;
  const bepAttainableAsal = cmAsal > 0.00001;
  const bepUnitAsal = bepAttainableAsal ? (kosTetapStd > 0 ? kosTetapStd / cmAsal : 0) : 0;

  const P_sim = perubahanHargaJualan !== undefined ? perubahanHargaJualan : P_std;
  const Q_sim = perubahanKuantitiJualan !== undefined ? perubahanKuantitiJualan : Q_std;
  const faktorBahan = peratusPerubahanBahan !== undefined ? 1 + (peratusPerubahanBahan / 100) : 1;

  const kosBahanSim = kosBahanStd * faktorBahan;
  const kosBerubahSim = kosBahanSim + kosBuruhStd + kosOHBStd;

  const hasilSim = P_sim * Q_sim;
  const kosJumlahSim = (kosBerubahSim * Q_sim) + kosTetapStd;
  const untungSim = hasilSim - kosJumlahSim;
  const marginSim = P_sim > 0 ? ((P_sim - kosBerubahSim) / P_sim) * 100 : 0;
  const cmSim = P_sim - kosBerubahSim;
  const bepAttainableSim = cmSim > 0.00001;
  const bepUnitSim = bepAttainableSim ? (kosTetapStd > 0 ? kosTetapStd / cmSim : 0) : 0;

  return {
    id: `sim-${Date.now()}`,
    tajuk,
    tarikhDibuat: new Date(),
    status: "cadangan_berasingan",
    ringkasanPerubahan: tr(language, "utils.simSummary", {
      currency,
      price: P_sim.toFixed(2),
      qty: Q_sim,
      pct: peratusPerubahanBahan !== undefined ? `${peratusPerubahanBahan}%` : "0%",
    }),
    dataAsal: {
      hargaJualan: P_std,
      kosBerubahSeunit: Number(kosBerubahStd.toFixed(2)),
      kosTetapMingguan: Number(kosTetapStd.toFixed(2)),
      untungMingguan: Number(untungAsal.toFixed(2)),
      marginPercent: Number(marginAsal.toFixed(1)),
      bepUnit: bepAttainableAsal ? Math.ceil(bepUnitAsal) : 0,
      bepAttainable: bepAttainableAsal,
    },
    dataSimulasi: {
      hargaJualan: P_sim,
      kosBerubahSeunit: Number(kosBerubahSim.toFixed(2)),
      kosTetapMingguan: Number(kosTetapStd.toFixed(2)),
      untungMingguan: Number(untungSim.toFixed(2)),
      marginPercent: Number(marginSim.toFixed(1)),
      bepUnit: bepAttainableSim ? Math.ceil(bepUnitSim) : 0,
      bepAttainable: bepAttainableSim,
    },
    perbezaan: {
      bezaUntungMingguan: Number((untungSim - untungAsal).toFixed(2)),
      bezaMarginPercent: Number((marginSim - marginAsal).toFixed(1)),
      bezaBepUnit:
        bepAttainableSim && bepAttainableAsal ? Math.ceil(bepUnitSim) - Math.ceil(bepUnitAsal) : 0,
    },
    cadanganTindakan: [
      untungSim >= untungAsal
        ? tr(language, "utils.simActionIncrease", { currency, diff: (untungSim - untungAsal).toFixed(2) })
        : tr(language, "utils.simActionDecrease", { currency, diff: Math.abs(untungSim - untungAsal).toFixed(2) }),
      tr(language, "utils.simActionVolume", { qty: Q_sim }),
    ],
    andaian: [
      tr(language, "utils.simAssumption1"),
      tr(language, "utils.simAssumption2"),
      tr(language, "utils.simAssumption3"),
    ],
  };
}

// ============================================================================
// 5. PENGENALPASTIAN PELUANG PENJIMATAN KOS (COST SAVING OPPORTUNITY ENGINE)
// ============================================================================

export interface PeluangPenjimatanKos {
  kategori: string;
  masalah: string;
  buktiNilai: string;
  tindakan: string;
  anggaranPenjimatan: string;
  andaian: string;
}

export function kenalPastiPeluangPenjimatan({
  bahanMentah = [],
  buruhLangsung = [],
  overheadBerubah = [],
  kuantitiSebenar = 0,
  language = "en",
  currency = "RM",
}: {
  bahanMentah: BahanMentah[];
  buruhLangsung: BuruhLangsung[];
  overheadBerubah: OverheadBerubah[];
  kuantitiSebenar: number;
  language?: Language;
  currency?: string;
}): PeluangPenjimatanKos[] {
  const peluang: PeluangPenjimatanKos[] = [];
  const isEn = language === "en";

  bahanMentah.forEach((b) => {
    const stdBenar = b.stdKuantitiPerUnit * kuantitiSebenar;
    const lebihanKuantiti = b.sebenarKuantitiJumlah - stdBenar;
    if (lebihanKuantiti > 0.01 && b.stdHargaPerUnit > 0) {
      const kosLebihan = lebihanKuantiti * b.stdHargaPerUnit;
      if (kosLebihan >= 5) {
        peluang.push({
          kategori: tr(language, "utils.savingCatUsage"),
          masalah: isEn
            ? `Usage of '${b.nama}' exceeded standard recipe by ${lebihanKuantiti.toFixed(2)} ${b.unit}.`
            : `Penggunaan bahan '${b.nama}' melebihi formula piawai sebanyak ${lebihanKuantiti.toFixed(2)} ${b.unit}.`,
          buktiNilai: isEn
            ? `Standard allowed: ${stdBenar.toFixed(2)} ${b.unit} vs Actual used: ${b.sebenarKuantitiJumlah.toFixed(2)} ${b.unit} (Unfavourable variance: ${currency}${kosLebihan.toFixed(2)}).`
            : `Kuantiti dibenarkan piawai: ${stdBenar.toFixed(2)} ${b.unit} lwn. Kuantiti sebenar: ${b.sebenarKuantitiJumlah.toFixed(2)} ${b.unit} (Varians tidak menguntungkan: ${currency}${kosLebihan.toFixed(2)}).`,
          tindakan: isEn
            ? "Enforce strict portion control (measuring scoops/scales) and audit workstation waste."
            : "Laksanakan kawalan porsi yang ketat (sudu penyukat/penimbang) dan periksa kadar sisa buangan di stesen kerja.",
          anggaranPenjimatan: isEn
            ? `Potential savings up to ${currency}${kosLebihan.toFixed(2)}/week by following standard recipe.`
            : `Penjimatan berpotensi sehingga ${currency}${kosLebihan.toFixed(2)}/minggu jika mematuhi resipi piawai.`,
          andaian: isEn
            ? "Product quality and taste remain unaffected under standard portioning."
            : "Kualiti dan rasa produk tidak terjejas dengan porsi piawai.",
        });
      }
    }
  });

  bahanMentah.forEach((b) => {
    const bezaHarga = roundToPrecision(b.sebenarHargaPerUnit - b.stdHargaPerUnit, 6);
    if (bezaHarga > 0.0001 && b.sebenarKuantitiJumlah > 0) {
      const jumlahKerugianHarga = roundToPrecision(bezaHarga * b.sebenarKuantitiJumlah, 6);
      if (jumlahKerugianHarga >= 10) {
        peluang.push({
          kategori: tr(language, "utils.savingCatPrice"),
          masalah: isEn
            ? `Purchase price per unit for '${b.nama}' rose by ${currency}${fmtAmt(bezaHarga)}/${b.unit}.`
            : `Harga belian seunit '${b.nama}' meningkat sebanyak ${currency}${fmtAmt(bezaHarga)}/${b.unit}.`,
          buktiNilai: isEn
            ? `Standard price ${currency}${fmtAmt(b.stdHargaPerUnit)} vs Actual price ${currency}${fmtAmt(b.sebenarHargaPerUnit)} (Extra cost impact: ${currency}${fmtAmt(jumlahKerugianHarga)}).`
            : `Harga piawai ${currency}${fmtAmt(b.stdHargaPerUnit)} lwn. Harga belian sebenar ${currency}${fmtAmt(b.sebenarHargaPerUnit)} (Kesan kos tambahan: ${currency}${fmtAmt(jumlahKerugianHarga)}).`,
          tindakan: isEn
            ? "Negotiate bulk purchasing discounts, request quotes from 2 alternative suppliers, or establish fixed-price contracts."
            : "Runding diskaun pembelian pukal, dapatkan sebut harga daripada 2 pembekal alternatif, atau buat kontrak harga tetap.",
          anggaranPenjimatan: isEn
            ? `Estimated savings of ${currency}${fmtAmt(jumlahKerugianHarga * 0.5)} to ${currency}${fmtAmt(jumlahKerugianHarga)}/week once pricing is stabilized.`
            : `Penjimatan anggaran ${currency}${fmtAmt(jumlahKerugianHarga * 0.5)} hingga ${currency}${fmtAmt(jumlahKerugianHarga)}/minggu jika harga dapat distabilkan.`,
          andaian: isEn
            ? "Alternative suppliers offer equivalent ingredient grade and quality."
            : "Pembekal alternatif menawarkan kualiti gred bahan yang setara.",
        });
      }
    }
  });

  buruhLangsung.forEach((bl) => {
    const stdJamDibenarkan = bl.stdJamPerUnit * kuantitiSebenar;
    const lebihanJam = bl.sebenarJamJumlah - stdJamDibenarkan;
    if (lebihanJam > 0.5 && bl.stdKadarPerJam > 0) {
      const kosLebihanJam = lebihanJam * bl.stdKadarPerJam;
      peluang.push({
        kategori: tr(language, "utils.savingCatLabor"),
        masalah: isEn
          ? `Operating time for '${bl.nama}' took ${lebihanJam.toFixed(1)} hours longer than standard.`
          : `Masa operasi untuk '${bl.nama}' mengambil ${lebihanJam.toFixed(1)} jam lebih daripada piawaian.`,
        buktiNilai: isEn
          ? `Standard allowed: ${stdJamDibenarkan.toFixed(1)} hrs vs Actual time: ${bl.sebenarJamJumlah.toFixed(1)} hrs (Excess time cost: ${currency}${fmtAmt(kosLebihanJam)}).`
          : `Piawai dibenarkan: ${stdJamDibenarkan.toFixed(1)} jam lwn. Masa sebenar: ${bl.sebenarJamJumlah.toFixed(1)} jam (Kos masa tambahan: ${currency}${fmtAmt(kosLebihanJam)}).`,
        tindakan: isEn
          ? "Rebalance task schedules (line balancing), set up early prep stations, and train staff on standardized workflows."
          : "Susun semula jadual giliran tugas, sediakan stesen persediaan awal, dan latih staf mengikut teknik kerja pantas.",
        anggaranPenjimatan: isEn
          ? `Estimated savings of ${currency}${fmtAmt(kosLebihanJam)}/week by eliminating excess labour hours.`
          : `Penjimatan anggaran ${currency}${fmtAmt(kosLebihanJam)}/minggu daripada pengurangan jam kerja berlebihan.`,
        andaian: isEn
          ? "Hourly rates are not inflated by overtime charges."
          : "Kadar jam kerja tidak terjejas oleh bayaran lebih masa.",
      });
    }
  });

  overheadBerubah.forEach((ob: any) => {
    const namaItem = String(ob?.nama || ob?.jenis || "").toLowerCase();
    if (namaItem.includes("bungkus") || namaItem.includes("kotak") || namaItem.includes("pack") || namaItem.includes("box")) {
      const kosPerUnit = Number(ob.stdKosPerUnit || 0);
      if (kosPerUnit > 0.40) {
        const defaultPack = isEn ? "Packaging" : "Pembungkusan";
        peluang.push({
          kategori: tr(language, "utils.savingCatPackaging"),
          masalah: isEn
            ? `Packaging cost for '${ob?.nama || ob?.jenis || defaultPack}' is relatively high at ${currency}${fmtAmt(kosPerUnit)} per unit.`
            : `Kos pembungkusan '${ob?.nama || ob?.jenis || defaultPack}' agak tinggi iaitu ${currency}${fmtAmt(kosPerUnit)} seunit produk.`,
          buktiNilai: isEn
            ? `Packaging cost per unit: ${currency}${fmtAmt(kosPerUnit)}. For ${kuantitiSebenar || 1000} units, total packaging spend is ${currency}${fmtAmt(kosPerUnit * (kuantitiSebenar || 1000))}.`
            : `Kos per unit pembungkusan: ${currency}${fmtAmt(kosPerUnit)}. Bagi ${kuantitiSebenar || 1000} unit, jumlah perbelanjaan pembungkusan ialah ${currency}${fmtAmt(kosPerUnit * (kuantitiSebenar || 1000))}.`,
          tindakan: isEn
            ? "Consider buying boxes/containers directly from manufacturers in master cartons (1,000–5,000 pcs) to reduce middleman markups."
            : "Pertimbangkan pembelian kotak atau bekas terus daripada kilang pembuat dalam kuantiti karton besar (1,000–5,000 keping) untuk mengurangkan kos perantara.",
          anggaranPenjimatan: isEn
            ? `Potential savings of 15–25% (around ${currency}${fmtAmt((kosPerUnit * 0.20) * (kuantitiSebenar || 1000))}/week).`
            : `Penjimatan berpotensi 15–25% (sekitar ${currency}${fmtAmt((kosPerUnit * 0.20) * (kuantitiSebenar || 1000))}/minggu).`,
          andaian: isEn
            ? "Adequate storage space is available for bulk packaging stock."
            : "Mempunyai ruang stor yang mencukupi untuk menyimpan stok pembungkusan pukal.",
        });
      }
    }
  });

  return peluang;
}
