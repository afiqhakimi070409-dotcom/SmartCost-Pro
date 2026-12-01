/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from "react";
import {
  BahanMentah,
  KonfigurasiSistem,
  Language,
  PurchaseComparisonItem,
  StoreComparisonConfig,
  StoreLocation,
} from "../types";
import { getTranslation, formatLocalizedNumber, formatUnitLabel } from "../utils/i18n";
import { formatCurrencyRM, roundToPrecision } from "../utils/financialColors";
import DecimalNumberInput from "./DecimalNumberInput";
import {
  calculateStoreComparisonAnalysis,
  createComparisonFromMaterials,
  createEmptyStoreComparison,
  createSampleStoreComparison,
} from "../utils/storeComparisonCalculations";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Award,
  Boxes,
  Check,
  CheckCircle2,
  Download,
  PackagePlus,
  Plus,
  Printer,
  RotateCcw,
  Scale,
  Search,
  Store,
  Trash2,
  TrendingDown,
  Truck,
} from "lucide-react";

interface ProcurementSheetProps {
  config: KonfigurasiSistem;
  bahanMentah: BahanMentah[];
  onUpdateBahanMentah?: (updatedList: BahanMentah[]) => void;
  onUpdateStoreComparison?: (updated: StoreComparisonConfig) => void;
  readOnly?: boolean;
  systemLang?: Language;
}

interface SupplierQuote {
  supplierName: string;
  pricePerUnit: number;
  moq: number;
  deliveryFee: number;
  leadTimeDays: number;
  paymentTerm: string;
  bulkDiscountPercent: number;
  bulkMinQty: number;
  notes: string;
}

type ItemFilterMode = "all" | "diff" | "big_savings" | "tie";

export const ProcurementSheet: React.FC<ProcurementSheetProps> = ({
  config,
  bahanMentah,
  onUpdateBahanMentah,
  onUpdateStoreComparison,
  readOnly = false,
  systemLang = "en",
}) => {
  const isEn = systemLang === "en";
  const t = getTranslation(systemLang);
  const currency = config.currency || "RM";
  const f = (val: number) => formatCurrencyRM(val, currency);

  // Top-level sub-mode: Multi-Store Shopping Comparison (Primary) vs Single-Material B2B Quote Benchmark
  const [subMode, setSubMode] = useState<"store_comparison" | "supplier_benchmark">(
    "store_comparison"
  );

  // =========================================================================
  // PART 1: MULTI-STORE PURCHASE LOCATION COMPARISON STATE & HANDLERS
  // =========================================================================
  const [comparisonData, setComparisonData] = useState<StoreComparisonConfig>(() => {
    if (
      config.storeComparison &&
      Array.isArray(config.storeComparison.stores) &&
      config.storeComparison.stores.length > 0
    ) {
      return config.storeComparison;
    }
    return createEmptyStoreComparison();
  });

  // Sync from config when switching company/database
  useEffect(() => {
    if (
      config.storeComparison &&
      Array.isArray(config.storeComparison.stores) &&
      config.storeComparison.stores.length > 0
    ) {
      setComparisonData(config.storeComparison);
    } else {
      setComparisonData(createEmptyStoreComparison());
    }
  }, [config.storeComparison]);

  const commitComparison = (next: StoreComparisonConfig) => {
    const stamped: StoreComparisonConfig = {
      ...next,
      updatedAt: new Date().toISOString(),
    };
    setComparisonData(stamped);
    onUpdateStoreComparison?.(stamped);
  };

  const [searchTerm, setSearchTerm] = useState<string>("");
  const [filterMode, setFilterMode] = useState<ItemFilterMode>("all");
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const analysis = useMemo(
    () => calculateStoreComparisonAnalysis(comparisonData),
    [comparisonData]
  );

  const filteredAnalyzedItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return analysis.items.filter((row) => {
      if (q) {
        const matchName = row.item.name.toLowerCase().includes(q);
        const matchQty = row.item.quantityLabel.toLowerCase().includes(q);
        if (!matchName && !matchQty) return false;
      }
      if (filterMode === "diff") return row.spreadRM > 0.00001;
      if (filterMode === "big_savings") return row.spreadRM >= 1.0;
      if (filterMode === "tie") return row.status === "tie";
      return true;
    });
  }, [analysis.items, searchTerm, filterMode]);

  const handleUpdateStoreField = (
    storeId: string,
    field: keyof StoreLocation,
    value: string | number
  ) => {
    if (readOnly) return;
    const nextStores = comparisonData.stores.map((s) =>
      s.id === storeId
        ? {
            ...s,
            [field]:
              field === "transportOrDeliveryCost"
                ? Math.max(0, roundToPrecision(Number(value) || 0, 6))
                : String(value),
          }
        : s
    );
    commitComparison({ ...comparisonData, stores: nextStores });
  };

  const handleAddStore = () => {
    if (readOnly) return;
    if (comparisonData.stores.length >= 6) {
      showNotice(
        isEn
          ? "Maximum 6 purchase locations allowed side by side."
          : "Maksimum 6 tempat pembelian dibenarkan serentak."
      );
      return;
    }
    const idx = comparisonData.stores.length + 1;
    const newId = `store-${Date.now()}`;
    const newStore: StoreLocation = {
      id: newId,
      name: isEn ? `Store ${idx}` : `Kedai ${idx}`,
      transportOrDeliveryCost: 0,
    };
    const nextItems = comparisonData.items.map((item) => ({
      ...item,
      prices: { ...item.prices, [newId]: null },
    }));
    commitComparison({
      ...comparisonData,
      stores: [...comparisonData.stores, newStore],
      items: nextItems,
    });
  };

  const handleRemoveStore = (storeId: string) => {
    if (readOnly || comparisonData.stores.length <= 2) return;
    const nextStores = comparisonData.stores.filter((s) => s.id !== storeId);
    const nextItems = comparisonData.items.map((item) => {
      const nextPrices = { ...item.prices };
      delete nextPrices[storeId];
      return { ...item, prices: nextPrices };
    });
    commitComparison({ ...comparisonData, stores: nextStores, items: nextItems });
  };

  const handleAddItem = () => {
    if (readOnly) return;
    const prices: Record<string, number | null> = {};
    comparisonData.stores.forEach((s) => {
      prices[s.id] = null;
    });
    const newItem: PurchaseComparisonItem = {
      id: `sci-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: "",
      quantityLabel: "1 unit",
      multiplier: 1,
      prices,
    };
    commitComparison({
      ...comparisonData,
      items: [...comparisonData.items, newItem],
    });
  };

  const handleUpdateItemField = (
    itemId: string,
    field: "name" | "quantityLabel" | "multiplier",
    value: string | number
  ) => {
    if (readOnly) return;
    const nextItems = comparisonData.items.map((item) => {
      if (item.id !== itemId) return item;
      if (field === "multiplier") {
        return { ...item, multiplier: Math.max(0.01, roundToPrecision(Number(value) || 1, 6)) };
      }
      return { ...item, [field]: String(value) };
    });
    commitComparison({ ...comparisonData, items: nextItems });
  };

  const handleUpdateItemPrice = (itemId: string, storeId: string, val: number | null) => {
    if (readOnly) return;
    const safeVal =
      val === null || Number.isNaN(val) ? null : Math.max(0, roundToPrecision(val, 6));
    const nextItems = comparisonData.items.map((item) => {
      if (item.id !== itemId) return item;
      return {
        ...item,
        prices: {
          ...item.prices,
          [storeId]: safeVal,
        },
      };
    });
    commitComparison({ ...comparisonData, items: nextItems });
  };

  const handleDeleteItem = (itemId: string) => {
    if (readOnly) return;
    commitComparison({
      ...comparisonData,
      items: comparisonData.items.filter((i) => i.id !== itemId),
    });
  };

  const handleLoadSample = () => {
    if (readOnly) return;
    commitComparison(createSampleStoreComparison());
    showNotice(
      isEn
        ? "Loaded 15-item sample comparison (TF Value Mart vs Fresh Mart)."
        : "Contoh jadual 15 barangan (TF Value Mart vs Fresh Mart) berjaya dimuatkan."
    );
  };

  const handleClearAllItems = () => {
    if (readOnly) return;
    const cleanedStores = comparisonData.stores.map((s, idx) => {
      const upper = s.name.trim().toUpperCase();
      const defaultName =
        upper === "TF VALUE MART" || upper === "FRESH MART"
          ? isEn
            ? `Store ${String.fromCharCode(65 + idx)}`
            : `Kedai ${String.fromCharCode(65 + idx)}`
          : s.name;
      return {
        ...s,
        name: defaultName,
        transportOrDeliveryCost: 0,
      };
    });
    commitComparison({
      ...comparisonData,
      stores: cleanedStores,
      items: [],
      splitTripExtraTransport: 0,
    });
    showNotice(
      isEn ? "Comparison table cleared." : "Data perbandingan telah dikosongkan."
    );
  };

  const handleImportFromProductMaterials = () => {
    if (readOnly || bahanMentah.length === 0) return;
    const imported = createComparisonFromMaterials(bahanMentah, comparisonData.stores);
    commitComparison(imported);
    showNotice(
      isEn
        ? `Imported ${bahanMentah.length} raw materials from ${config.namaProduk || "active product"}.`
        : `Berjaya import ${bahanMentah.length} bahan mentah daripada produk ${config.namaProduk || "semasa"}.`
    );
  };

  const handleExportCsv = () => {
    const headers = [
      "#",
      isEn ? "Item Description" : "Butiran",
      isEn ? "Quantity" : "Kuantiti",
      ...comparisonData.stores.map((s) => `${s.name} (${currency})`),
      isEn ? "Difference" : "Beza",
      isEn ? "Cheapest Location" : "Tempat Termurah",
    ];

    const escapeCsv = (val: string | number) => {
      const str = String(val ?? "");
      if (str.includes(",") || str.includes('"') || str.includes("\n")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const fmtCsvNum = (val: number) => {
      const cleaned = roundToPrecision(val, 6);
      const absVal = Math.abs(cleaned);
      if (absVal > 0.00005 && absVal < 0.01) {
        return String(roundToPrecision(cleaned, 4));
      }
      return roundToPrecision(cleaned, 2).toFixed(2);
    };

    const rows = analysis.items.map((row, idx) => {
      const winnerLabel =
        row.status === "tie"
          ? isEn
            ? "Same Price"
            : "Harga Sama"
          : row.cheapestStoreIds.length > 0
          ? row.cheapestStoreIds
              .map((id) => comparisonData.stores.find((s) => s.id === id)?.name || "")
              .join(" / ")
          : "-";
      return [
        idx + 1,
        row.item.name || "-",
        row.item.quantityLabel || "-",
        ...comparisonData.stores.map((s) => {
          const c = row.lineCosts[s.id];
          return c === null ? "" : fmtCsvNum(c);
        }),
        fmtCsvNum(row.spreadRM),
        winnerLabel,
      ];
    });

    rows.push([
      "",
      isEn ? "Items Subtotal" : "Subjumlah Barangan",
      "",
      ...analysis.storeSummaries.map((s) => fmtCsvNum(s.itemsSubtotal)),
      "",
      "",
    ]);
    rows.push([
      "",
      isEn ? "Transport / Delivery" : "Kos Pengangkutan / Hantar",
      "",
      ...analysis.storeSummaries.map((s) => fmtCsvNum(s.transportCost)),
      "",
      "",
    ]);
    rows.push([
      "",
      isEn ? "GRAND TOTAL" : "JUMLAH KESELURUHAN",
      "",
      ...analysis.storeSummaries.map((s) => fmtCsvNum(s.totalWithTransport)),
      fmtCsvNum(analysis.singleStoreSavingsVsRunnerUpRM),
      analysis.bestSingleStore?.store.name || "-",
    ]);
    rows.push([
      "",
      isEn ? "Optimal Mix & Match Total" : "Jumlah Strategi Campuran Optimum",
      "",
      fmtCsvNum(analysis.optimalGrandTotal),
      ...comparisonData.stores.slice(1).map(() => ""),
      fmtCsvNum(analysis.splitTotalSavingsVsWorstRM),
      isEn ? "Cheapest Per Item" : "Termurah Setiap Item",
    ]);

    const csvString =
      "\uFEFF" +
      [headers, ...rows].map((r) => r.map(escapeCsv).join(",")).join("\r\n");

    const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `SmartCost_Store_Comparison_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Chart Data: Store Totals + Optimal Strategy
  const chartComparisonData = useMemo(() => {
    const storeBars = analysis.storeSummaries.map((s) => ({
      name: s.store.name,
      items: s.itemsSubtotal,
      transport: s.transportCost,
      total: s.totalWithTransport,
      isBest: analysis.bestSingleStore?.store.id === s.store.id,
      isOptimal: false,
    }));
    if (analysis.splitStoresCount > 1 && analysis.optimalGrandTotal > 0) {
      storeBars.push({
        name: isEn ? "Mix & Match" : "Campuran Optimum",
        items: analysis.optimalItemsTotal,
        transport: analysis.optimalTransportTotal,
        total: analysis.optimalGrandTotal,
        isBest: false,
        isOptimal: true,
      });
    }
    return storeBars;
  }, [analysis, isEn]);

  // =========================================================================
  // PART 2: EXISTING 3-TIER B2B SUPPLIER BENCHMARK (PRESERVED)
  // =========================================================================
  const [selectedMaterialId, setSelectedMaterialId] = useState<string>(
    bahanMentah[0]?.id || ""
  );
  const selectedMaterial =
    bahanMentah.find((m) => m.id === selectedMaterialId) || bahanMentah[0];

  const [suppliers, setSuppliers] = useState<Record<string, SupplierQuote>>({
    current: {
      supplierName: isEn ? "Current Primary Supplier" : "Pembekal Utama Semasa",
      pricePerUnit: selectedMaterial?.stdHargaPerUnit || 1.0,
      moq: 10,
      deliveryFee: 15,
      leadTimeDays: 2,
      paymentTerm: isEn ? "COD / 7 Days" : "Tunai / 7 Hari",
      bulkDiscountPercent: 0,
      bulkMinQty: 0,
      notes: isEn ? "Reliable delivery, standard retail pricing" : "Penghantaran pantas, harga runcit biasa",
    },
    supplierB: {
      supplierName: isEn ? "Regional Wholesaler (Supplier B)" : "Pemborong Negeri (Pembekal B)",
      pricePerUnit: Math.max(0.0001, roundToPrecision((selectedMaterial?.stdHargaPerUnit || 1.0) * 0.88, 4)),
      moq: 100,
      deliveryFee: 30,
      leadTimeDays: 4,
      paymentTerm: isEn ? "Net 14 Days" : "Kredit 14 Hari",
      bulkDiscountPercent: 5,
      bulkMinQty: 250,
      notes: isEn ? "Requires larger storage space, bulk savings" : "Perlukan ruang simpanan lebih besar",
    },
    supplierC: {
      supplierName: isEn ? "Direct Manufacturer / Mill (Supplier C)" : "Pengilang / Kilang Terus (Pembekal C)",
      pricePerUnit: Math.max(0.0001, roundToPrecision((selectedMaterial?.stdHargaPerUnit || 1.0) * 0.75, 4)),
      moq: 500,
      deliveryFee: 80,
      leadTimeDays: 7,
      paymentTerm: isEn ? "Net 30 Days" : "Kredit 30 Hari",
      bulkDiscountPercent: 8,
      bulkMinQty: 1000,
      notes: isEn ? "Direct factory contract, lowest unit cost" : "Kontrak terus kilang, kos paling rendah",
    },
  });

  const [appliedSuccess, setAppliedSuccess] = useState<boolean>(false);

  const handleSelectMaterial = (id: string) => {
    setSelectedMaterialId(id);
    const mat = bahanMentah.find((m) => m.id === id);
    if (!mat) return;
    setSuppliers({
      current: { ...suppliers.current, pricePerUnit: mat.stdHargaPerUnit },
      supplierB: {
        ...suppliers.supplierB,
        pricePerUnit: Math.max(0.0001, roundToPrecision(mat.stdHargaPerUnit * 0.88, 4)),
      },
      supplierC: {
        ...suppliers.supplierC,
        pricePerUnit: Math.max(0.0001, roundToPrecision(mat.stdHargaPerUnit * 0.75, 4)),
      },
    });
  };

  const handleUpdateSupplier = (
    key: "current" | "supplierB" | "supplierC",
    field: keyof SupplierQuote,
    value: string | number
  ) => {
    if (readOnly) return;
    setSuppliers((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [field]: value,
      },
    }));
  };

  const targetBatch = config.sasaranKuantitiStandard || 1000;
  const unitRequiredPerOutput = selectedMaterial?.stdKuantitiPerUnit || 1;
  const totalWeeklyMaterialNeeded = roundToPrecision(targetBatch * unitRequiredPerOutput, 6);

  const calculateEffectiveUnitCost = (quote: SupplierQuote) => {
    const basePrice = quote.pricePerUnit;
    const deliveryPerUnit =
      totalWeeklyMaterialNeeded > 0 ? quote.deliveryFee / totalWeeklyMaterialNeeded : 0;
    return roundToPrecision(basePrice + deliveryPerUnit, 6);
  };

  const currentLanded = calculateEffectiveUnitCost(suppliers.current);
  const supplierBLanded = calculateEffectiveUnitCost(suppliers.supplierB);
  const supplierCLanded = calculateEffectiveUnitCost(suppliers.supplierC);

  const weeklyCostCurrent = roundToPrecision(currentLanded * totalWeeklyMaterialNeeded, 6);
  const weeklyCostB = roundToPrecision(supplierBLanded * totalWeeklyMaterialNeeded, 6);
  const weeklyCostC = roundToPrecision(supplierCLanded * totalWeeklyMaterialNeeded, 6);

  const weeklySavingsB = roundToPrecision(Math.max(0, weeklyCostCurrent - weeklyCostB), 6);
  const annualSavingsB = roundToPrecision(weeklySavingsB * 52, 6);
  const weeklySavingsC = roundToPrecision(Math.max(0, weeklyCostCurrent - weeklyCostC), 6);
  const annualSavingsC = roundToPrecision(weeklySavingsC * 52, 6);

  const handleApplyRate = (quote: SupplierQuote) => {
    if (readOnly || !onUpdateBahanMentah || !selectedMaterial) return;
    const updated = bahanMentah.map((m) =>
      m.id === selectedMaterial.id
        ? { ...m, stdHargaPerUnit: roundToPrecision(quote.pricePerUnit, 6) }
        : m
    );
    onUpdateBahanMentah(updated);
    setAppliedSuccess(true);
    setTimeout(() => setAppliedSuccess(false), 3500);
  };

  // =========================================================================
  // RENDER
  // =========================================================================
  const bestStore = analysis.bestSingleStore;
  const secondStore = analysis.runnerUpStore;
  const topGap = analysis.topPriceGaps[0] || null;

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* 1. Header & Mode Switcher */}
      <section className="bg-white dark:bg-[#132238] rounded-[10px] p-5 sm:p-6 border border-slate-200 dark:border-[#243a5e]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <h2 className="screen-title text-slate-900 dark:text-white tracking-tight">
              {t.procurement.title}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {subMode === "store_comparison"
                ? isEn
                  ? `Compare itemized prices across multiple stores or suppliers in ${currency}. Instantly see which store offers the lowest total bill and whether mixing purchases yields extra net savings.`
                  : `Bandingkan senarai harga barangan antara beberapa kedai atau pembekal dalam ${currency}. Ketahui tempat pembelian paling berbaloi secara menyeluruh atau strategi belian campuran paling jimat.`
                : isEn
                ? `Benchmark 3 competing vendor quotations for a single raw material in ${currency}, including delivery fees and annual savings.`
                : `Bandingkan 3 sebut harga pembekal bagi satu bahan mentah dalam ${currency}, termasuk kos penghantaran dan penjimatan tahunan.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
            <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-[#182a44] rounded-[10px] border border-slate-200 dark:border-[#243a5e]">
              <button
                type="button"
                onClick={() => setSubMode("store_comparison")}
                className={`px-3.5 py-2 rounded-[8px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 min-h-[38px] ${
                  subMode === "store_comparison"
                    ? "bg-[#061830] text-white shadow-2xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <Store className="w-3.5 h-3.5" />
                <span>{isEn ? "Store Comparison" : "Banding Tempat Beli"}</span>
              </button>
              <button
                type="button"
                onClick={() => setSubMode("supplier_benchmark")}
                className={`px-3.5 py-2 rounded-[8px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 min-h-[38px] ${
                  subMode === "supplier_benchmark"
                    ? "bg-[#061830] text-white shadow-2xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <Truck className="w-3.5 h-3.5" />
                <span>{isEn ? "Vendor Quote (1 Item)" : "Sebut Harga (1 Bahan)"}</span>
              </button>
            </div>
          </div>
        </div>

        {(statusNotice || appliedSuccess) && (
          <div className="mt-4 flex items-center gap-2 px-3.5 py-2.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-[8px] text-xs font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              {statusNotice ||
                (isEn
                  ? "Rate Applied to Standard Cost"
                  : "Harga Dikemas Kini ke Kos Standard")}
            </span>
          </div>
        )}
      </section>

      {subMode === "store_comparison" ? (
        <>
          {/* 2. Executive Value Verdict Banner */}
          <section className="rounded-[10px] bg-gradient-to-r from-[#061830] via-[#0b2853] to-[#0e3b79] p-5 sm:p-6 text-white border border-white/10">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="space-y-2 max-w-3xl">
                <div className="flex items-center gap-2 text-xs font-semibold text-sky-300">
                  <Award className="w-4 h-4 shrink-0" />
                  <span>
                    {isEn
                      ? "Purchasing Value Decision Analysis"
                      : "Keputusan Analisis: Tempat Pembelian Paling Berbaloi"}
                  </span>
                </div>

                {analysis.recommendedStrategy === "insufficient" || !bestStore ? (
                  <h3 className="text-lg sm:text-xl font-bold text-white leading-snug">
                    {isEn
                      ? "Enter prices in at least two stores to identify the best value location."
                      : "Masukkan harga di sekurang-kurangnya dua kedai untuk mengenal pasti tempat pembelian paling berbaloi."}
                  </h3>
                ) : analysis.recommendedStrategy === "tie" ? (
                  <h3 className="text-lg sm:text-xl font-bold text-white leading-snug">
                    {isEn
                      ? `Both top locations cost the same (${f(bestStore.totalWithTransport)}). Pick whichever is closer or more convenient.`
                      : `Jumlah kos di kedai terbaik adalah sama (${f(bestStore.totalWithTransport)}). Pilih kedai yang paling dekat atau mudah diakses.`}
                  </h3>
                ) : (
                  <div className="space-y-2">
                    <h3 className="text-lg sm:text-xl font-bold text-white leading-snug">
                      {isEn ? (
                        <>
                          Single-Stop Winner:{" "}
                          <span className="text-emerald-300">{bestStore.store.name}</span>{" "}
                          ({f(bestStore.totalWithTransport)})
                          {secondStore && analysis.singleStoreSavingsVsRunnerUpRM > 0
                            ? ` — Saves ${f(analysis.singleStoreSavingsVsRunnerUpRM)} (${analysis.singleStoreSavingsVsRunnerUpPct.toFixed(2)}%) vs ${secondStore.store.name}`
                            : ""}
                        </>
                      ) : (
                        <>
                          Pilihan Satu Kedai Terbaik:{" "}
                          <span className="text-emerald-300">{bestStore.store.name}</span>{" "}
                          ({f(bestStore.totalWithTransport)})
                          {secondStore && analysis.singleStoreSavingsVsRunnerUpRM > 0
                            ? ` — Jimat ${f(analysis.singleStoreSavingsVsRunnerUpRM)} (${analysis.singleStoreSavingsVsRunnerUpPct.toFixed(2)}%) berbanding ${secondStore.store.name}`
                            : ""}
                        </>
                      )}
                    </h3>

                    <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed">
                      {analysis.recommendedStrategy === "split_strategy" ? (
                        isEn ? (
                          <>
                            <strong>Maximum Savings Tip:</strong> Buying each item at its cheapest store (Mix &amp; Match across{" "}
                            {analysis.splitStoresCount} stores) lowers your total to{" "}
                            <strong className="text-white">{f(analysis.optimalGrandTotal)}</strong>, saving an extra{" "}
                            <strong className="text-emerald-300">
                              {f(analysis.splitExtraSavingsOverBestSingleRM)}
                            </strong>{" "}
                            beyond {bestStore.store.name} ({f(analysis.splitTotalSavingsVsWorstRM)} cheaper than{" "}
                            {analysis.worstStore?.store.name}). If visiting multiple stores costs less than{" "}
                            {f(analysis.splitExtraSavingsOverBestSingleRM)} in time and fuel, splitting is more worthwhile.
                          </>
                        ) : (
                          <>
                            <strong>Cadangan Penjimatan Maksimum:</strong> Jika membeli secara berasingan mengikut item termurah di{" "}
                            {analysis.splitStoresCount} kedai, jumlah kos turun kepada{" "}
                            <strong className="text-white">{f(analysis.optimalGrandTotal)}</strong> — menjimatkan tambahan{" "}
                            <strong className="text-emerald-300">
                              {f(analysis.splitExtraSavingsOverBestSingleRM)}
                            </strong>{" "}
                            lagi berbanding membeli semua di {bestStore.store.name} (jumlah jimat{" "}
                            {f(analysis.splitTotalSavingsVsWorstRM)} berbanding{" "}
                            {analysis.worstStore?.store.name}). Jika jarak antara kedai dekat dan kos ulang-alik di bawah{" "}
                            {f(analysis.splitExtraSavingsOverBestSingleRM)}, belian campuran adalah paling berbaloi.
                          </>
                        )
                      ) : isEn ? (
                        <>
                          Buying everything at <strong>{bestStore.store.name}</strong> is the most practical and cost-effective choice after factoring in item prices and transport costs.
                        </>
                      ) : (
                        <>
                          Membeli kesemua barangan di <strong>{bestStore.store.name}</strong> adalah pilihan paling berbaloi, menjimatkan masa serta kos pengangkutan keseluruhan.
                        </>
                      )}
                    </p>
                  </div>
                )}
              </div>

              {analysis.incompleteItemCount > 0 && (
                <div className="bg-white/10 border border-white/15 rounded-[10px] px-4 py-3 text-xs text-blue-100 max-w-xs shrink-0">
                  <p className="font-bold text-amber-300">
                    {isEn
                      ? `${analysis.incompleteItemCount} item(s) missing prices`
                      : `${analysis.incompleteItemCount} barangan belum lengkap`}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed">
                    {isEn
                      ? "Fill in missing store prices so totals remain fair across every location."
                      : "Lengkapkan harga di semua kedai supaya perbandingan jumlah adalah adil."}
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* 3. 4 Summary KPI Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* Card 1: Single-Store Winner */}
            <div className="bg-white dark:bg-[#132238] rounded-[10px] p-4 sm:p-5 border border-slate-200 dark:border-[#243a5e] flex flex-col justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {isEn ? "Best Single Store" : "Kedai Terbaik (Satu Tempat)"}
              </span>
              <div>
                <p className="text-lg font-bold text-slate-900 dark:text-white truncate">
                  {bestStore ? bestStore.store.name : "-"}
                </p>
                <p className="text-2xl font-extrabold font-mono tabular-nums text-[#0b3c7a] dark:text-sky-400 mt-0.5">
                  {bestStore ? f(bestStore.totalWithTransport) : f(0)}
                </p>
              </div>
              <p className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                {bestStore && analysis.singleStoreSavingsVsRunnerUpRM > 0
                  ? isEn
                    ? `Saves ${f(analysis.singleStoreSavingsVsRunnerUpRM)} (${analysis.singleStoreSavingsVsRunnerUpPct.toFixed(1)}%)`
                    : `Jimat ${f(analysis.singleStoreSavingsVsRunnerUpRM)} (${analysis.singleStoreSavingsVsRunnerUpPct.toFixed(1)}%)`
                  : isEn
                  ? "Lowest single-stop total"
                  : "Jumlah terendah satu kedai"}
              </p>
            </div>

            {/* Card 2: Optimal Mix & Match */}
            <div className="bg-white dark:bg-[#132238] rounded-[10px] p-4 sm:p-5 border border-slate-200 dark:border-[#243a5e] flex flex-col justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {isEn ? "Optimal Mix & Match" : "Strategi Belian Campuran"}
              </span>
              <div>
                <p className="text-lg font-bold text-slate-900 dark:text-white truncate">
                  {analysis.splitStoresCount > 1
                    ? isEn
                      ? `Split Across ${analysis.splitStoresCount} Stores`
                      : `Agih ke ${analysis.splitStoresCount} Kedai`
                    : bestStore?.store.name || "-"}
                </p>
                <p className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {f(analysis.optimalGrandTotal)}
                </p>
              </div>
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {analysis.splitExtraSavingsOverBestSingleRM > 0
                  ? isEn
                    ? `Extra +${f(analysis.splitExtraSavingsOverBestSingleRM)} saved vs 1 store`
                    : `Jimat tambahan +${f(analysis.splitExtraSavingsOverBestSingleRM)} berbanding 1 kedai`
                  : analysis.splitExtraSavingsOverBestSingleRM < 0
                  ? isEn
                    ? `Transport makes 1 store cheaper by ${f(Math.abs(analysis.splitExtraSavingsOverBestSingleRM))}`
                    : `Kos ulang-alik: beli 1 kedai lebih jimat ${f(Math.abs(analysis.splitExtraSavingsOverBestSingleRM))}`
                  : isEn
                  ? "Matches best single store"
                  : "Sama dengan kedai terbaik"}
              </p>
            </div>

            {/* Card 3: Item Coverage & Ties */}
            <div className="bg-white dark:bg-[#132238] rounded-[10px] p-4 sm:p-5 border border-slate-200 dark:border-[#243a5e] flex flex-col justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {isEn ? "Items Compared" : "Liputan Perbandingan"}
              </span>
              <div>
                <p className="text-lg font-bold text-slate-900 dark:text-white">
                  {analysis.comparableItemCount} / {analysis.itemCount}{" "}
                  {isEn ? "Complete" : "Lengkap"}
                </p>
                <p className="text-2xl font-extrabold font-mono tabular-nums text-slate-800 dark:text-slate-100 mt-0.5">
                  {analysis.tiedItemCount}{" "}
                  <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                    {isEn ? "tied prices" : "item harga sama"}
                  </span>
                </p>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {bestStore
                  ? isEn
                    ? `${bestStore.store.name} cheapest on ${bestStore.soleCheapestCount} items`
                    : `${bestStore.store.name} termurah pada ${bestStore.soleCheapestCount} item`
                  : "-"}
              </p>
            </div>

            {/* Card 4: Biggest Price Gap */}
            <div className="bg-white dark:bg-[#132238] rounded-[10px] p-4 sm:p-5 border border-slate-200 dark:border-[#243a5e] flex flex-col justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {isEn ? "Biggest Item Price Gap" : "Beza Harga Paling Ketara"}
              </span>
              <div>
                <p className="text-lg font-bold text-slate-900 dark:text-white truncate">
                  {topGap ? topGap.item.name || "-" : "-"}
                </p>
                <p className="text-2xl font-extrabold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
                  {topGap ? f(topGap.spreadRM) : f(0)}
                </p>
              </div>
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 truncate">
                {topGap
                  ? isEn
                    ? `${topGap.spreadPct.toFixed(1)}% cheaper at ${
                        comparisonData.stores.find(
                          (s) => s.id === topGap.cheapestStoreIds[0]
                        )?.name || "-"
                      }`
                    : `${topGap.spreadPct.toFixed(1)}% lebih murah di ${
                        comparisonData.stores.find(
                          (s) => s.id === topGap.cheapestStoreIds[0]
                        )?.name || "-"
                      }`
                  : isEn
                  ? "No price variance yet"
                  : "Tiada perbezaan harga"}
              </p>
            </div>
          </section>

          {/* 4. Action Toolbar + Filter & Pricing Controls */}
          <section className="bg-white dark:bg-[#132238] rounded-[10px] p-4 sm:p-5 border border-slate-200 dark:border-[#243a5e] space-y-4 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {!readOnly && (
                  <>
                    <button
                      type="button"
                      onClick={handleAddItem}
                      className="px-3.5 py-2 rounded-[8px] bg-[#0b3c7a] hover:bg-[#082d5c] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isEn ? "Add Item" : "Tambah Barangan"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleAddStore}
                      className="px-3.5 py-2 rounded-[8px] bg-slate-100 dark:bg-[#182a44] hover:bg-slate-200 dark:hover:bg-[#203554] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-[#243a5e] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
                    >
                      <Store className="w-3.5 h-3.5 text-[#0b3c7a] dark:text-sky-400" />
                      <span>{isEn ? "Add Store" : "Tambah Kedai"}</span>
                    </button>
                    {bahanMentah.length > 0 && (
                      <button
                        type="button"
                        onClick={handleImportFromProductMaterials}
                        className="px-3.5 py-2 rounded-[8px] bg-slate-100 dark:bg-[#182a44] hover:bg-slate-200 dark:hover:bg-[#203554] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-[#243a5e] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
                      >
                        <PackagePlus className="w-3.5 h-3.5 text-[#0b3c7a] dark:text-sky-400" />
                        <span>
                          {isEn ? "Import Product Materials" : "Import Bahan Produk"}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleLoadSample}
                      className="px-3 py-2 rounded-[8px] bg-white dark:bg-[#101c30] hover:bg-slate-50 dark:hover:bg-[#182a44] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#243a5e] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                      <span>{isEn ? "Load Sample" : "Muat Contoh"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearAllItems}
                      className="px-3 py-2 rounded-[8px] bg-white dark:bg-[#101c30] hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-700 dark:text-rose-400 border border-slate-200 dark:border-[#243a5e] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{isEn ? "Clear" : "Kosongkan"}</span>
                    </button>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="px-3.5 py-2 rounded-[8px] bg-white dark:bg-[#101c30] hover:bg-slate-50 dark:hover:bg-[#182a44] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#243a5e] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
                >
                  <Download className="w-3.5 h-3.5 text-[#0b3c7a] dark:text-sky-400" />
                  <span>{isEn ? "Download CSV" : "Muat Turun CSV"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3.5 py-2 rounded-[8px] bg-white dark:bg-[#101c30] hover:bg-slate-50 dark:hover:bg-[#182a44] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#243a5e] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
                >
                  <Printer className="w-3.5 h-3.5 text-slate-500" />
                  <span>{isEn ? "Print" : "Cetak"}</span>
                </button>
              </div>
            </div>

            {/* Search, Filter, Pricing Mode & Split-Trip Extra Transport */}
            <div className="pt-3 border-t border-slate-100 dark:border-[#243a5e] grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
              <div className="lg:col-span-4 relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={isEn ? "Search items or quantity..." : "Cari nama barangan atau kuantiti..."}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded-[8px] text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#0b3c7a] dark:focus:border-sky-400 min-h-[40px]"
                />
              </div>

              <div className="lg:col-span-4 flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#182a44] rounded-[8px] border border-slate-200 dark:border-[#243a5e]">
                {(
                  [
                    { id: "all", label: isEn ? "All" : "Semua" },
                    { id: "diff", label: isEn ? "Price Diff" : "Ada Beza" },
                    { id: "big_savings", label: isEn ? `Save ≥ ${currency}1` : `Jimat ≥ ${currency}1` },
                    { id: "tie", label: isEn ? "Same Price" : "Harga Sama" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterMode(tab.id)}
                    className={`flex-1 px-2.5 py-1.5 rounded-[6px] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      filterMode === tab.id
                        ? "bg-white dark:bg-[#061830] text-slate-900 dark:text-white font-semibold shadow-2xs"
                        : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="lg:col-span-4 flex flex-wrap sm:flex-nowrap items-center justify-end gap-2">
                <select
                  value={comparisonData.pricingMode}
                  disabled={readOnly}
                  onChange={(e) =>
                    commitComparison({
                      ...comparisonData,
                      pricingMode: e.target.value as "line_total" | "unit_times_qty",
                    })
                  }
                  aria-label={isEn ? "Pricing calculation mode" : "Mod pengiraan harga"}
                  className="px-3 py-2 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded-[8px] text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[40px] cursor-pointer"
                >
                  <option value="line_total">
                    {isEn ? "Mode: Direct Pack / Total Price" : "Mod: Harga Terus Mengikut Kuantiti"}
                  </option>
                  <option value="unit_times_qty">
                    {isEn ? "Mode: Unit Price × Multiplier" : "Mod: Harga Seunit × Bilangan"}
                  </option>
                </select>

                <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded-[8px] px-2.5 py-1.5 min-h-[40px]">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {isEn ? "Split Trip Cost:" : "Kos Ulang-Alik Asing:"}
                  </span>
                  <span className="text-xs font-mono text-slate-400">{currency}</span>
                  <DecimalNumberInput
                    min={0}
                    step="any"
                    disabled={readOnly}
                    value={comparisonData.splitTripExtraTransport}
                    onChangeValue={(val) =>
                      commitComparison({
                        ...comparisonData,
                        splitTripExtraTransport: Math.max(0, val),
                      })
                    }
                    className="w-16 bg-transparent text-xs font-mono tabular-nums font-bold text-slate-800 dark:text-slate-100 focus:outline-none text-right"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* 5. Main Comparison Spreadsheet Matrix (Desktop Table + Mobile Cards) */}
          <section className="bg-white dark:bg-[#132238] rounded-[10px] border border-slate-200 dark:border-[#243a5e] overflow-hidden">
            {/* Desktop Spreadsheet View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#061830] text-white text-xs font-semibold">
                    <th className="py-3 px-3 w-10 text-center border-r border-white/10">#</th>
                    <th className="py-3 px-3 min-w-[200px] border-r border-white/10">
                      {isEn ? "Item Description" : "Butiran"}
                    </th>
                    <th className="py-3 px-3 w-32 border-r border-white/10">
                      {isEn ? "Quantity" : "Kuantiti"}
                    </th>
                    {comparisonData.pricingMode === "unit_times_qty" && (
                      <th className="py-3 px-2.5 w-20 text-right border-r border-white/10">
                        {isEn ? "Qty (×)" : "Bil (×)"}
                      </th>
                    )}
                    {comparisonData.stores.map((store) => {
                      const summary = analysis.storeSummaries.find(
                        (s) => s.store.id === store.id
                      );
                      const isWinner = bestStore?.store.id === store.id && summary && summary.pricedCount > 0;
                      return (
                        <th
                          key={store.id}
                          className={`py-2.5 px-3 min-w-[148px] text-right border-r border-white/10 ${
                            isWinner ? "bg-[#0b3c7a]" : ""
                          }`}
                        >
                          <div className="flex items-center justify-end gap-1.5">
                            <input
                              type="text"
                              value={store.name}
                              disabled={readOnly}
                              onChange={(e) =>
                                handleUpdateStoreField(store.id, "name", e.target.value)
                              }
                              aria-label={isEn ? "Store Name" : "Nama Kedai"}
                              className="w-full bg-white/10 hover:bg-white/15 focus:bg-white/20 text-white text-xs font-bold px-2 py-1 rounded text-right focus:outline-none border border-transparent focus:border-sky-300"
                            />
                            {!readOnly && comparisonData.stores.length > 2 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveStore(store.id)}
                                className="p-1 text-rose-300 hover:text-white rounded cursor-pointer print:hidden"
                                title={isEn ? "Remove store" : "Buang kedai"}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="flex items-center justify-end gap-1.5 mt-1 text-[10px] font-normal text-sky-200">
                            <span>
                              {comparisonData.pricingMode === "unit_times_qty"
                                ? isEn
                                  ? `Unit (${currency})`
                                  : `Seunit (${currency})`
                                : currency}
                            </span>
                            {isWinner && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-emerald-300 font-bold">
                                  {isEn ? "Best Total" : "Terbaik"}
                                </span>
                              </>
                            )}
                          </div>
                        </th>
                      );
                    })}
                    <th className="py-3 px-3 w-28 text-right border-r border-white/10">
                      {isEn ? "Diff / Save" : "Beza / Jimat"}
                    </th>
                    <th className="py-3 px-3 min-w-[140px] border-r border-white/10">
                      {isEn ? "Cheapest At" : "Lebih Murah Di"}
                    </th>
                    {!readOnly && (
                      <th className="py-3 px-2.5 w-14 text-center print:hidden">
                        {isEn ? "Del" : "Padam"}
                      </th>
                    )}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-200 dark:divide-[#243a5e] text-xs">
                  {filteredAnalyzedItems.length === 0 ? (
                    <tr>
                      <td
                        colSpan={comparisonData.stores.length + 7}
                        className="py-10 text-center text-slate-500 dark:text-slate-400"
                      >
                        {comparisonData.items.length === 0
                          ? isEn
                            ? "No comparison items yet. Click 'Add Item' or 'Import Product Materials' to start."
                            : "Tiada barangan perbandingan lagi. Klik 'Tambah Item' atau 'Import Bahan Produk' untuk mula."
                          : isEn
                            ? "No items match your filter. Add an item or adjust the search."
                            : "Tiada barangan ditemui. Tambah barangan baharu atau ubah tapisan carian."}
                      </td>
                    </tr>
                  ) : (
                    filteredAnalyzedItems.map((row, index) => {
                      const cheapestNames = row.cheapestStoreIds
                        .map(
                          (id) =>
                            comparisonData.stores.find((s) => s.id === id)?.name || ""
                        )
                        .filter(Boolean);

                      return (
                        <tr
                          key={row.item.id}
                          className="hover:bg-slate-50/80 dark:hover:bg-[#182a44] transition-colors"
                        >
                          <td className="py-2 px-3 text-center font-mono tabular-nums text-slate-500 dark:text-slate-400 border-r border-slate-100 dark:border-[#1e3252]">
                            {index + 1}
                          </td>

                          <td className="py-1.5 px-2.5 border-r border-slate-100 dark:border-[#1e3252]">
                            <input
                              type="text"
                              value={row.item.name}
                              disabled={readOnly}
                              placeholder={isEn ? "Item name..." : "Nama barangan..."}
                              onChange={(e) =>
                                handleUpdateItemField(row.item.id, "name", e.target.value)
                              }
                              className="w-full px-2 py-1.5 bg-transparent hover:bg-slate-100/70 dark:hover:bg-[#101c30] focus:bg-white dark:focus:bg-[#101c30] rounded text-xs font-medium text-slate-900 dark:text-slate-100 border border-transparent focus:border-[#0b3c7a] dark:focus:border-sky-400 focus:outline-none"
                            />
                          </td>

                          <td className="py-1.5 px-2.5 border-r border-slate-100 dark:border-[#1e3252]">
                            <input
                              type="text"
                              value={row.item.quantityLabel}
                              disabled={readOnly}
                              placeholder="1kg"
                              onChange={(e) =>
                                handleUpdateItemField(
                                  row.item.id,
                                  "quantityLabel",
                                  e.target.value
                                )
                              }
                              className="w-full px-2 py-1.5 bg-transparent hover:bg-slate-100/70 dark:hover:bg-[#101c30] focus:bg-white dark:focus:bg-[#101c30] rounded text-xs text-slate-700 dark:text-slate-200 border border-transparent focus:border-[#0b3c7a] dark:focus:border-sky-400 focus:outline-none"
                            />
                          </td>

                          {comparisonData.pricingMode === "unit_times_qty" && (
                            <td className="py-1.5 px-2 border-r border-slate-100 dark:border-[#1e3252]">
                              <DecimalNumberInput
                                min={0.01}
                                step="any"
                                disabled={readOnly}
                                value={row.item.multiplier}
                                onChangeValue={(val) =>
                                  handleUpdateItemField(
                                    row.item.id,
                                    "multiplier",
                                    val
                                  )
                                }
                                className="w-full px-2 py-1.5 text-right font-mono tabular-nums bg-slate-50 dark:bg-[#101c30] rounded text-xs font-semibold text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-[#243a5e] focus:outline-none focus:border-[#0b3c7a]"
                              />
                            </td>
                          )}

                          {comparisonData.stores.map((store) => {
                            const rawVal = row.item.prices[store.id];
                            const lineCost = row.lineCosts[store.id];
                            const isCheapest =
                              row.status === "single_winner" &&
                              row.cheapestStoreIds.includes(store.id);
                            const isPriciest =
                              row.status === "single_winner" &&
                              row.priciestStoreIds.includes(store.id);

                            return (
                              <td
                                key={store.id}
                                className={`py-1.5 px-2.5 text-right border-r border-slate-100 dark:border-[#1e3252] ${
                                  isCheapest
                                    ? "bg-emerald-50/70 dark:bg-emerald-950/25"
                                    : ""
                                }`}
                              >
                                <div className="flex flex-col items-end">
                                  <DecimalNumberInput
                                    min={0}
                                    step="any"
                                    allowNull
                                    disabled={readOnly}
                                    value={rawVal === null || rawVal === undefined ? null : rawVal}
                                    placeholder="0.00"
                                    onChangeNullable={(val) =>
                                      handleUpdateItemPrice(
                                        row.item.id,
                                        store.id,
                                        val
                                      )
                                    }
                                    className={`w-28 px-2 py-1.5 text-right font-mono tabular-nums rounded text-xs border focus:outline-none ${
                                      isCheapest
                                        ? "font-bold text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70 bg-white/80 dark:bg-[#101c30]"
                                        : isPriciest
                                        ? "font-medium text-rose-700 dark:text-rose-400 border-slate-200 dark:border-[#243a5e] bg-transparent"
                                        : "font-medium text-slate-800 dark:text-slate-100 border-slate-200 dark:border-[#243a5e] bg-transparent"
                                    }`}
                                  />
                                  {comparisonData.pricingMode === "unit_times_qty" &&
                                    lineCost !== null &&
                                    row.item.multiplier !== 1 && (
                                      <span className="text-[10px] font-mono tabular-nums text-slate-400 mt-0.5 pr-1">
                                        = {f(lineCost)}
                                      </span>
                                    )}
                                </div>
                              </td>
                            );
                          })}

                          <td className="py-2 px-3 text-right font-mono tabular-nums border-r border-slate-100 dark:border-[#1e3252]">
                            {row.spreadRM > 0 ? (
                              <div>
                                <span className="font-bold text-slate-900 dark:text-white block">
                                  {f(row.spreadRM)}
                                </span>
                                <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">
                                  -{row.spreadPct.toFixed(1)}%
                                </span>
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>

                          <td className="py-2 px-3 border-r border-slate-100 dark:border-[#1e3252]">
                            {row.status === "tie" ? (
                              <span className="text-slate-600 dark:text-slate-300 font-medium">
                                {isEn ? "Same Price" : "Harga Sama"}
                              </span>
                            ) : row.status === "single_winner" ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                                <Check className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{cheapestNames[0]}</span>
                              </span>
                            ) : row.status === "single_store_only" ? (
                              <span className="text-amber-700 dark:text-amber-400 font-medium">
                                {isEn ? "1 store only" : "1 kedai sahaja"}
                              </span>
                            ) : (
                              <span className="text-slate-400">
                                {isEn ? "No prices" : "Tiada harga"}
                              </span>
                            )}
                          </td>

                          {!readOnly && (
                            <td className="py-2 px-2 text-center print:hidden">
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(row.item.id)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded cursor-pointer transition-colors"
                                aria-label={isEn ? "Delete item" : "Padam barangan"}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>

                {/* Table Footer Totals */}
                <tfoot className="border-t-2 border-slate-300 dark:border-[#2e4a75] text-xs">
                  {/* Items Subtotal Row */}
                  <tr className="bg-slate-50 dark:bg-[#182a44] font-semibold">
                    <td colSpan={comparisonData.pricingMode === "unit_times_qty" ? 4 : 3} className="py-2.5 px-3 text-slate-700 dark:text-slate-200">
                      {isEn ? "Items Subtotal" : "Jumlah Harga Barangan"}
                    </td>
                    {analysis.storeSummaries.map((s) => (
                      <td
                        key={s.store.id}
                        className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white border-l border-slate-200 dark:border-[#243a5e]"
                      >
                        {f(s.itemsSubtotal)}
                      </td>
                    ))}
                    <td
                      colSpan={readOnly ? 2 : 3}
                      className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 border-l border-slate-200 dark:border-[#243a5e]"
                    >
                      {isEn
                        ? `Mix & Match Items: ${f(analysis.optimalItemsTotal)}`
                        : `Campuran Optimum: ${f(analysis.optimalItemsTotal)}`}
                    </td>
                  </tr>

                  {/* Transport / Delivery Fee Row */}
                  <tr className="bg-white dark:bg-[#132238] border-t border-slate-200 dark:border-[#243a5e]">
                    <td colSpan={comparisonData.pricingMode === "unit_times_qty" ? 4 : 3} className="py-2 px-3 text-slate-600 dark:text-slate-300">
                      {isEn
                        ? "Transport / Petrol / Delivery Cost (Optional)"
                        : "Kos Pengangkutan / Minyak / Penghantaran (Pilihan)"}
                    </td>
                    {comparisonData.stores.map((store) => (
                      <td
                        key={store.id}
                        className="py-1.5 px-2.5 text-right border-l border-slate-200 dark:border-[#243a5e]"
                      >
                        <DecimalNumberInput
                          min={0}
                          step="any"
                          disabled={readOnly}
                          value={store.transportOrDeliveryCost}
                          onChangeValue={(val) =>
                            handleUpdateStoreField(
                              store.id,
                              "transportOrDeliveryCost",
                              val
                            )
                          }
                          className="w-28 px-2 py-1 text-right font-mono tabular-nums rounded text-xs border border-slate-200 dark:border-[#243a5e] bg-slate-50 dark:bg-[#101c30] text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#0b3c7a]"
                        />
                      </td>
                    ))}
                    <td
                      colSpan={readOnly ? 2 : 3}
                      className="py-2 px-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 border-l border-slate-200 dark:border-[#243a5e]"
                    >
                      {isEn
                        ? `Split Transport: ${f(analysis.optimalTransportTotal)}`
                        : `Pengangkutan Asing: ${f(analysis.optimalTransportTotal)}`}
                    </td>
                  </tr>

                  {/* Grand Total Row (Navy Statement Bar) */}
                  <tr className="bg-[#061830] text-white font-bold">
                    <td colSpan={comparisonData.pricingMode === "unit_times_qty" ? 4 : 3} className="py-3 px-3 text-sm">
                      {isEn ? "GRAND TOTAL (JUMLAH)" : "JUMLAH KESELURUHAN"}
                    </td>
                    {analysis.storeSummaries.map((s) => {
                      const isWinner = bestStore?.store.id === s.store.id && s.pricedCount > 0;
                      return (
                        <td
                          key={s.store.id}
                          className={`py-3 px-3 text-right font-mono tabular-nums border-l border-white/15 ${
                            isWinner ? "bg-[#0b3c7a]" : ""
                          }`}
                        >
                          <div className="text-sm font-extrabold">{f(s.totalWithTransport)}</div>
                          <div className="text-[10px] font-normal text-sky-200 mt-0.5">
                            {isWinner
                              ? isEn
                                ? "Lowest Single Store"
                                : "Paling Berbaloi"
                              : s.diffFromBestRM > 0
                              ? `+${f(s.diffFromBestRM)} (+${s.diffFromBestPct.toFixed(1)}%)`
                              : isEn
                              ? "Tied"
                              : "Sama"}
                          </div>
                        </td>
                      );
                    })}
                    <td
                      colSpan={readOnly ? 2 : 3}
                      className="py-3 px-3 text-right font-mono tabular-nums border-l border-white/15"
                    >
                      <div className="text-xs text-emerald-300 font-bold">
                        {isEn
                          ? `Mix & Match: ${f(analysis.optimalGrandTotal)}`
                          : `Belian Campuran: ${f(analysis.optimalGrandTotal)}`}
                      </div>
                      <div className="text-[10px] font-normal text-sky-200 mt-0.5">
                        {analysis.splitTotalSavingsVsWorstRM > 0
                          ? isEn
                            ? `Total saved vs highest: ${f(analysis.splitTotalSavingsVsWorstRM)}`
                            : `Jimat maksima: ${f(analysis.splitTotalSavingsVsWorstRM)}`
                          : "—"}
                      </div>
                    </td>
                  </tr>

                  {/* Cheapest Item Score Row */}
                  <tr className="bg-slate-50 dark:bg-[#182a44] text-slate-600 dark:text-slate-300 border-t border-slate-200 dark:border-[#243a5e]">
                    <td colSpan={comparisonData.pricingMode === "unit_times_qty" ? 4 : 3} className="py-2.5 px-3 font-semibold">
                      {isEn ? "Item Price Win Count" : "Bilangan Item Lebih Murah"}
                    </td>
                    {analysis.storeSummaries.map((s) => (
                      <td
                        key={s.store.id}
                        className="py-2.5 px-3 text-right font-mono tabular-nums border-l border-slate-200 dark:border-[#243a5e]"
                      >
                        <span className="font-bold text-slate-900 dark:text-white">
                          {s.soleCheapestCount} {isEn ? "cheapest" : "termurah"}
                        </span>
                        <span className="text-slate-400"> · </span>
                        <span>
                          {s.cheapestOrTiedCount - s.soleCheapestCount}{" "}
                          {isEn ? "tied" : "sama"}
                        </span>
                      </td>
                    ))}
                    <td
                      colSpan={readOnly ? 2 : 3}
                      className="py-2.5 px-3 text-right text-slate-500 dark:text-slate-400 border-l border-slate-200 dark:border-[#243a5e]"
                    >
                      {analysis.itemCount} {isEn ? "total items" : "jumlah item"}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Mobile Card View (< md) */}
            <div className="md:hidden divide-y divide-slate-200 dark:divide-[#243a5e]">
              {/* Editable Store Strip on Mobile */}
              <div className="p-4 bg-slate-50 dark:bg-[#182a44] space-y-3">
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {isEn ? "Stores & Transport Costs" : "Senarai Kedai & Kos Pengangkutan"}
                </p>
                <div className="grid grid-cols-1 gap-2.5">
                  {analysis.storeSummaries.map((s) => {
                    const isWinner = bestStore?.store.id === s.store.id && s.pricedCount > 0;
                    return (
                      <div
                        key={s.store.id}
                        className={`p-3 rounded-[8px] border bg-white dark:bg-[#132238] space-y-2 ${
                          isWinner
                            ? "border-[#0b3c7a] dark:border-sky-400"
                            : "border-slate-200 dark:border-[#243a5e]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            disabled={readOnly}
                            value={s.store.name}
                            onChange={(e) =>
                              handleUpdateStoreField(s.store.id, "name", e.target.value)
                            }
                            className="flex-1 text-xs font-bold text-slate-900 dark:text-white bg-slate-50 dark:bg-[#101c30] px-2.5 py-1.5 rounded border border-slate-200 dark:border-[#243a5e]"
                          />
                          {!readOnly && comparisonData.stores.length > 2 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveStore(s.store.id)}
                              className="p-2 text-rose-600 rounded cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-500 dark:text-slate-400">
                            {isEn ? "Transport:" : "Kos Hantar:"}
                          </span>
                          <DecimalNumberInput
                            min={0}
                            step="any"
                            disabled={readOnly}
                            value={s.store.transportOrDeliveryCost}
                            onChangeValue={(val) =>
                              handleUpdateStoreField(
                                s.store.id,
                                "transportOrDeliveryCost",
                                val
                              )
                            }
                            className="w-24 px-2 py-1 text-right font-mono tabular-nums rounded border border-slate-200 dark:border-[#243a5e] bg-slate-50 dark:bg-[#101c30]"
                          />
                        </div>
                        <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 dark:border-[#243a5e] text-xs">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {isWinner ? (isEn ? "Best Total:" : "Terbaik:") : isEn ? "Total:" : "Jumlah:"}
                          </span>
                          <span className="font-mono tabular-nums font-extrabold text-[#0b3c7a] dark:text-sky-400">
                            {f(s.totalWithTransport)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Item Cards on Mobile */}
              {filteredAnalyzedItems.map((row, idx) => {
                const cheapestName =
                  row.cheapestStoreIds.length > 0
                    ? comparisonData.stores.find((s) => s.id === row.cheapestStoreIds[0])?.name
                    : null;
                return (
                  <div key={row.item.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 grid grid-cols-3 gap-2">
                        <input
                          type="text"
                          disabled={readOnly}
                          value={row.item.name}
                          placeholder={`${idx + 1}. ${isEn ? "Item" : "Butiran"}`}
                          onChange={(e) =>
                            handleUpdateItemField(row.item.id, "name", e.target.value)
                          }
                          className="col-span-2 px-2.5 py-1.5 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded text-sm font-semibold text-slate-900 dark:text-white"
                        />
                        <input
                          type="text"
                          disabled={readOnly}
                          value={row.item.quantityLabel}
                          placeholder="1kg"
                          onChange={(e) =>
                            handleUpdateItemField(row.item.id, "quantityLabel", e.target.value)
                          }
                          className="col-span-1 px-2.5 py-1.5 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded text-sm text-slate-700 dark:text-slate-200"
                        />
                      </div>
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(row.item.id)}
                          className="p-2 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {comparisonData.stores.map((store) => {
                        const rawVal = row.item.prices[store.id];
                        const isCheapest =
                          row.status === "single_winner" &&
                          row.cheapestStoreIds.includes(store.id);
                        return (
                          <div
                            key={store.id}
                            className={`p-2 rounded-[8px] border ${
                              isCheapest
                                ? "border-emerald-300 dark:border-emerald-700 bg-emerald-50/60 dark:bg-emerald-950/20"
                                : "border-slate-200 dark:border-[#243a5e] bg-slate-50/50 dark:bg-[#101c30]"
                            }`}
                          >
                            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block truncate mb-1">
                              {store.name}
                            </label>
                            <DecimalNumberInput
                              min={0}
                              step="any"
                              allowNull
                              disabled={readOnly}
                              value={rawVal === null || rawVal === undefined ? null : rawVal}
                              placeholder="0.00"
                              onChangeNullable={(val) =>
                                handleUpdateItemPrice(row.item.id, store.id, val)
                              }
                              className="w-full px-2 py-1 text-right font-mono tabular-nums text-sm font-bold bg-white dark:bg-[#132238] border border-slate-200 dark:border-[#243a5e] rounded"
                            />
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1">
                      <span className="text-slate-500 dark:text-slate-400">
                        {row.status === "tie"
                          ? isEn
                            ? "Same price across stores"
                            : "Harga sama di semua kedai"
                          : row.status === "single_winner" && cheapestName
                          ? isEn
                            ? `Cheapest: ${cheapestName}`
                            : `Termurah: ${cheapestName}`
                          : "-"}
                      </span>
                      {row.spreadRM > 0 && (
                        <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                          {isEn ? "Save" : "Beza"} {f(row.spreadRM)} ({row.spreadPct.toFixed(1)}%)
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 6. Visual Analysis: Cost Comparison Chart + Biggest Price Gaps */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Bar Chart: Total Basket Comparison */}
            <div className="lg:col-span-6 bg-white dark:bg-[#132238] rounded-[10px] p-5 border border-slate-200 dark:border-[#243a5e] space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {isEn
                    ? "Total Purchasing Cost Comparison"
                    : "Carta Perbandingan Jumlah Kos Pembelian"}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isEn
                    ? "Total outlay including items and transport costs across each option."
                    : "Perbandingan jumlah kos barangan dan pengangkutan bagi setiap pilihan kedai vs belian campuran."}
                </p>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={chartComparisonData}
                    margin={{ top: 10, right: 16, left: 4, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: "#64748b" }}
                      axisLine={{ stroke: "#cbd5e1" }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#64748b" }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `${currency}${v}`}
                    />
                    <Tooltip
                      formatter={(val: number) => [f(Number(val)), isEn ? "Total Cost" : "Jumlah Kos"]}
                      contentStyle={{
                        borderRadius: "8px",
                        border: "1px solid #cbd5e1",
                        fontSize: "12px",
                      }}
                    />
                    <Bar dataKey="total" radius={[6, 6, 0, 0]} maxBarSize={64}>
                      {chartComparisonData.map((entry, idx) => (
                        <Cell
                          key={`cell-${idx}`}
                          fill={
                            entry.isOptimal
                              ? "#16a34a"
                              : entry.isBest
                              ? "#0b3c7a"
                              : "#94a3b8"
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Top Price Gap Drivers */}
            <div className="lg:col-span-6 bg-white dark:bg-[#132238] rounded-[10px] p-5 border border-slate-200 dark:border-[#243a5e] space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <TrendingDown className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {isEn
                      ? "Top Items Driving Price Differences"
                      : "Barangan Dengan Perbezaan Harga Tertinggi"}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isEn
                    ? "Prioritize buying these items at the cheaper store for maximum impact."
                    : "Utamakan pembelian barangan ini di kedai lebih murah untuk impak penjimatan terbesar."}
                </p>
              </div>

              {analysis.topPriceGaps.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  {isEn
                    ? "All priced items currently have identical prices across stores."
                    : "Semua barangan mempunyai harga yang sama di semua kedai."}
                </div>
              ) : (
                <div className="space-y-3">
                  {analysis.topPriceGaps.map((row) => {
                    const cheapestStore =
                      comparisonData.stores.find(
                        (s) => s.id === row.cheapestStoreIds[0]
                      )?.name || "-";
                    const maxGap = analysis.topPriceGaps[0]?.spreadRM || 1;
                    const barWidthPct = Math.min(
                      100,
                      Math.max(8, Math.round((row.spreadRM / maxGap) * 100))
                    );
                    return (
                      <div key={row.item.id} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0 truncate font-semibold text-slate-800 dark:text-slate-100">
                            {row.item.name}{" "}
                            <span className="text-slate-400 font-normal">
                              ({row.item.quantityLabel})
                            </span>
                          </div>
                          <div className="shrink-0 font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                            {isEn ? "Save" : "Jimat"} {f(row.spreadRM)}{" "}
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              ({row.spreadPct.toFixed(1)}%)
                            </span>
                          </div>
                        </div>
                        <div className="w-full h-2 bg-slate-100 dark:bg-[#182a44] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#0b3c7a] dark:bg-sky-400 rounded-full"
                            style={{ width: `${barWidthPct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                          <span>
                            {isEn ? "Cheapest at:" : "Paling murah di:"}{" "}
                            <strong className="text-slate-700 dark:text-slate-200">
                              {cheapestStore}
                            </strong>
                          </span>
                          <span className="font-mono tabular-nums">
                            {f(row.minPrice || 0)} vs {f(row.maxPrice || 0)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </>
      ) : (
        /* =====================================================================
           EXISTING 3-SUPPLIER QUOTE BENCHMARK MODE (PRESERVED)
           ===================================================================== */
        <>
          <section className="bg-white dark:bg-[#132238] rounded-[10px] p-4 sm:p-5 border border-slate-200 dark:border-[#243a5e] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-blue-50 dark:bg-sky-950/40 rounded-lg text-[#0b3c7a] dark:text-sky-400">
                <Boxes className="w-5 h-5" />
              </div>
              <div>
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
                  {isEn ? "Select Material to Benchmark" : "Pilih Bahan Mentah Untuk Dinilai"}
                </span>
                <div className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>{selectedMaterial?.nama || (isEn ? "Raw Material" : "Bahan Mentah")}</span>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    · {formatUnitLabel(selectedMaterial?.unit, systemLang)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <select
                value={selectedMaterialId}
                onChange={(e) => handleSelectMaterial(e.target.value)}
                className="px-3.5 py-2 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 focus:border-[#0b3c7a] outline-hidden cursor-pointer min-h-[40px]"
              >
                {bahanMentah.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nama} ({f(m.stdHargaPerUnit)} / {m.unit})
                  </option>
                ))}
              </select>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Supplier 1: Current */}
            <div className="bg-white dark:bg-[#132238] rounded-[10px] p-5 border border-slate-200 dark:border-[#243a5e] space-y-4 flex flex-col justify-between">
              <div className="space-y-3.5">
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-[#243a5e]">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {isEn ? "Baseline (Current)" : "Asas Semasa"}
                  </span>
                  <span className="text-xs font-mono text-slate-400">01</span>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {isEn ? "Supplier Name" : "Nama Pembekal"}
                  </label>
                  <input
                    type="text"
                    disabled={readOnly}
                    value={suppliers.current.supplierName}
                    onChange={(e) => handleUpdateSupplier("current", "supplierName", e.target.value)}
                    className="w-full mt-1 px-3 py-1.5 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 outline-hidden"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {isEn ? "Base Price" : "Harga Asas"}
                    </label>
                    <div className="relative mt-1">
                      <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-xs font-mono text-slate-400">
                        {currency}
                      </span>
                      <DecimalNumberInput
                        min={0}
                        step="any"
                        disabled={readOnly}
                        value={suppliers.current.pricePerUnit}
                        onChangeValue={(val) =>
                          handleUpdateSupplier("current", "pricePerUnit", val)
                        }
                        className="w-full pl-9 pr-2 py-1.5 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded-lg text-xs font-mono tabular-nums font-bold text-slate-800 dark:text-slate-100 outline-hidden"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {isEn ? "Delivery Fee" : "Kos Hantar"}
                    </label>
                    <div className="relative mt-1">
                      <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-xs font-mono text-slate-400">
                        {currency}
                      </span>
                      <DecimalNumberInput
                        min={0}
                        step="any"
                        disabled={readOnly}
                        value={suppliers.current.deliveryFee}
                        onChangeValue={(val) =>
                          handleUpdateSupplier("current", "deliveryFee", val)
                        }
                        className="w-full pl-9 pr-2 py-1.5 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded-lg text-xs font-mono tabular-nums font-bold text-slate-800 dark:text-slate-100 outline-hidden"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 block">
                      {isEn ? "MOQ" : "MOQ (Min)"}
                    </span>
                    <DecimalNumberInput
                      min={0}
                      step="any"
                      disabled={readOnly}
                      value={suppliers.current.moq}
                      onChangeValue={(val) =>
                        handleUpdateSupplier("current", "moq", val)
                      }
                      className="w-full mt-1 px-2.5 py-1 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded-lg text-xs font-mono tabular-nums font-semibold"
                    />
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 block">
                      {isEn ? "Lead Time (d)" : "Masa (Hari)"}
                    </span>
                    <DecimalNumberInput
                      min={0}
                      step="any"
                      disabled={readOnly}
                      value={suppliers.current.leadTimeDays}
                      onChangeValue={(val) =>
                        handleUpdateSupplier("current", "leadTimeDays", val)
                      }
                      className="w-full mt-1 px-2.5 py-1 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded-lg text-xs font-mono tabular-nums font-semibold"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-[#243a5e] space-y-1">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>{isEn ? "Landed Cost / Unit:" : "Kos Bersih / Unit:"}</span>
                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      {f(currentLanded)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>{isEn ? "Weekly Outlay:" : "Kos Seminggu:"}</span>
                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      {f(weeklyCostCurrent)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-2.5 border-t border-slate-100 dark:border-[#243a5e] text-center">
                <span className="text-xs text-slate-400">
                  {isEn ? "Current benchmark baseline" : "Penanda aras kos semasa"}
                </span>
              </div>
            </div>

            {/* Supplier 2: Wholesaler B */}
            <div className="bg-white dark:bg-[#132238] rounded-[10px] p-5 border border-blue-200 dark:border-sky-800 space-y-4 flex flex-col justify-between">
              <div className="space-y-3.5">
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-[#243a5e]">
                  <span className="text-xs font-bold text-[#0b3c7a] dark:text-sky-400">
                    {isEn ? "Option B (Wholesaler)" : "Pilihan B (Pemborong)"}
                  </span>
                  <span className="text-xs font-semibold text-[#0b3c7a] dark:text-sky-400">
                    {t.procurement.recommended}
                  </span>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {isEn ? "Supplier Name" : "Nama Pembekal"}
                  </label>
                  <input
                    type="text"
                    disabled={readOnly}
                    value={suppliers.supplierB.supplierName}
                    onChange={(e) =>
                      handleUpdateSupplier("supplierB", "supplierName", e.target.value)
                    }
                    className="w-full mt-1 px-3 py-1.5 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 outline-hidden"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {isEn ? "Base Price" : "Harga Asas"}
                    </label>
                    <div className="relative mt-1">
                      <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-xs font-mono text-slate-400">
                        {currency}
                      </span>
                      <DecimalNumberInput
                        min={0}
                        step="any"
                        disabled={readOnly}
                        value={suppliers.supplierB.pricePerUnit}
                        onChangeValue={(val) =>
                          handleUpdateSupplier("supplierB", "pricePerUnit", val)
                        }
                        className="w-full pl-9 pr-2 py-1.5 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded-lg text-xs font-mono tabular-nums font-bold text-[#0b3c7a] dark:text-sky-400 outline-hidden"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {isEn ? "Delivery Fee" : "Kos Hantar"}
                    </label>
                    <div className="relative mt-1">
                      <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-xs font-mono text-slate-400">
                        {currency}
                      </span>
                      <DecimalNumberInput
                        min={0}
                        step="any"
                        disabled={readOnly}
                        value={suppliers.supplierB.deliveryFee}
                        onChangeValue={(val) =>
                          handleUpdateSupplier("supplierB", "deliveryFee", val)
                        }
                        className="w-full pl-9 pr-2 py-1.5 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded-lg text-xs font-mono tabular-nums font-bold text-slate-800 dark:text-slate-100 outline-hidden"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 block">
                      {isEn ? "MOQ" : "MOQ (Min)"}
                    </span>
                    <DecimalNumberInput
                      min={0}
                      step="any"
                      disabled={readOnly}
                      value={suppliers.supplierB.moq}
                      onChangeValue={(val) =>
                        handleUpdateSupplier("supplierB", "moq", val)
                      }
                      className="w-full mt-1 px-2.5 py-1 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded-lg text-xs font-mono tabular-nums font-semibold"
                    />
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 block">
                      {isEn ? "Lead Time (d)" : "Masa (Hari)"}
                    </span>
                    <DecimalNumberInput
                      min={0}
                      step="any"
                      disabled={readOnly}
                      value={suppliers.supplierB.leadTimeDays}
                      onChangeValue={(val) =>
                        handleUpdateSupplier("supplierB", "leadTimeDays", val)
                      }
                      className="w-full mt-1 px-2.5 py-1 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded-lg text-xs font-mono tabular-nums font-semibold"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-[#243a5e] space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-300 font-semibold">
                      {isEn ? "Landed Cost / Unit:" : "Kos Bersih / Unit:"}
                    </span>
                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      {f(supplierBLanded)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-300 font-semibold">
                      {isEn ? "Weekly Savings:" : "Penjimatan Mingguan:"}
                    </span>
                    <span className="font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                      +{f(weeklySavingsB)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-[#243a5e]">
                    <span className="text-slate-700 dark:text-slate-200 font-bold">
                      {isEn ? "Annual Savings:" : "Penjimatan Setahun:"}
                    </span>
                    <span className="font-mono tabular-nums font-extrabold text-emerald-700 dark:text-emerald-400">
                      +{f(annualSavingsB)}
                    </span>
                  </div>
                </div>
              </div>

              {!readOnly && (
                <button
                  type="button"
                  onClick={() => handleApplyRate(suppliers.supplierB)}
                  className="w-full py-2 px-3 rounded-lg bg-[#0b3c7a] hover:bg-[#082d5c] text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer mt-2 min-h-[40px]"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isEn ? "Apply Rate to Standard" : "Guna Harga Dalam Kos Standard"}</span>
                </button>
              )}
            </div>

            {/* Supplier 3: Direct Factory C */}
            <div className="bg-white dark:bg-[#132238] rounded-[10px] p-5 border border-emerald-200 dark:border-emerald-800 space-y-4 flex flex-col justify-between">
              <div className="space-y-3.5">
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-[#243a5e]">
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    {isEn ? "Option C (Factory Direct)" : "Pilihan C (Kilang Terus)"}
                  </span>
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {t.procurement.maximum}
                  </span>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {isEn ? "Supplier Name" : "Nama Pembekal"}
                  </label>
                  <input
                    type="text"
                    disabled={readOnly}
                    value={suppliers.supplierC.supplierName}
                    onChange={(e) =>
                      handleUpdateSupplier("supplierC", "supplierName", e.target.value)
                    }
                    className="w-full mt-1 px-3 py-1.5 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 outline-hidden"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {isEn ? "Base Price" : "Harga Asas"}
                    </label>
                    <div className="relative mt-1">
                      <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-xs font-mono text-slate-400">
                        {currency}
                      </span>
                      <DecimalNumberInput
                        min={0}
                        step="any"
                        disabled={readOnly}
                        value={suppliers.supplierC.pricePerUnit}
                        onChangeValue={(val) =>
                          handleUpdateSupplier("supplierC", "pricePerUnit", val)
                        }
                        className="w-full pl-9 pr-2 py-1.5 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded-lg text-xs font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400 outline-hidden"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {isEn ? "Delivery Fee" : "Kos Hantar"}
                    </label>
                    <div className="relative mt-1">
                      <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-xs font-mono text-slate-400">
                        {currency}
                      </span>
                      <DecimalNumberInput
                        min={0}
                        step="any"
                        disabled={readOnly}
                        value={suppliers.supplierC.deliveryFee}
                        onChangeValue={(val) =>
                          handleUpdateSupplier("supplierC", "deliveryFee", val)
                        }
                        className="w-full pl-9 pr-2 py-1.5 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded-lg text-xs font-mono tabular-nums font-bold text-slate-800 dark:text-slate-100 outline-hidden"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 block">
                      {isEn ? "MOQ" : "MOQ (Min)"}
                    </span>
                    <DecimalNumberInput
                      min={0}
                      step="any"
                      disabled={readOnly}
                      value={suppliers.supplierC.moq}
                      onChangeValue={(val) =>
                        handleUpdateSupplier("supplierC", "moq", val)
                      }
                      className="w-full mt-1 px-2.5 py-1 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded-lg text-xs font-mono tabular-nums font-semibold"
                    />
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 block">
                      {isEn ? "Lead Time (d)" : "Masa (Hari)"}
                    </span>
                    <DecimalNumberInput
                      min={0}
                      step="any"
                      disabled={readOnly}
                      value={suppliers.supplierC.leadTimeDays}
                      onChangeValue={(val) =>
                        handleUpdateSupplier("supplierC", "leadTimeDays", val)
                      }
                      className="w-full mt-1 px-2.5 py-1 bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-[#243a5e] rounded-lg text-xs font-mono tabular-nums font-semibold"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-[#243a5e] space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-300 font-semibold">
                      {isEn ? "Landed Cost / Unit:" : "Kos Bersih / Unit:"}
                    </span>
                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      {f(supplierCLanded)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-300 font-semibold">
                      {isEn ? "Weekly Savings:" : "Penjimatan Mingguan:"}
                    </span>
                    <span className="font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                      +{f(weeklySavingsC)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-[#243a5e]">
                    <span className="text-slate-700 dark:text-slate-200 font-bold">
                      {isEn ? "Annual Savings:" : "Penjimatan Setahun:"}
                    </span>
                    <span className="font-mono tabular-nums font-extrabold text-emerald-700 dark:text-emerald-400">
                      +{f(annualSavingsC)}
                    </span>
                  </div>
                </div>
              </div>

              {!readOnly && (
                <button
                  type="button"
                  onClick={() => handleApplyRate(suppliers.supplierC)}
                  className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer mt-2 min-h-[40px]"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isEn ? "Apply Rate to Standard" : "Guna Harga Dalam Kos Standard"}</span>
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default ProcurementSheet;
