/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import {
  BahanMentah,
  BuruhLangsung,
  OverheadBerubah,
  OverheadTetap,
  KonfigurasiSistem,
  UserRole,
  ROLE_DEFINITIONS,
  OverheadCategory,
  OverheadAllocationBasis,
  ExpenseClassification,
} from "../types";
import { 
  Plus, 
  Trash2, 
  ShieldAlert, 
  Check, 
  HelpCircle, 
  Utensils, 
  Coins, 
  HardHat, 
  Building, 
  Sparkles, 
  Lock, 
  CheckCircle2, 
  Layers, 
  DollarSign, 
  TrendingUp, 
  Target, 
  Scale,
  Copy,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  FileText,
  Sliders,
  X,
  Loader2,
  Zap,
  AlertTriangle
} from "lucide-react";
import {
  Language,
  getTranslation,
  getStoredLanguage,
  formatLocalizedNumber,
  formatLocalizedDate,
  formatUnitLabel,
  getLocalizedRoleDef,
} from "../utils/i18n";
import { handleInputEnterKey } from "../utils/inputNavigation";
import {
  formatCurrencyRM,
  kiraRingkasanKosStandard,
  kiraRingkasanKosSebenar,
  calculateMaterialCost,
  calculateLaborCost,
  calculateBatchMaterialUnitCost,
  calculateCrewLaborCost,
  resolveStandardMaterialBatchCost,
  resolveStandardLaborEntry,
  resolveStandardOverheadBatchCost,
  decAdd,
  decSub,
  decMul,
  decDiv,
  roundToPrecision,
} from "../utils/costCalculations";
import DecimalNumberInput from "./DecimalNumberInput";
import ScenarioSimulatorSheet from "./ScenarioSimulatorSheet";
import BatchQuotationSheet from "./BatchQuotationSheet";
import ModalPortal from "./ModalPortal";
import { EmptyState, FormFieldValidation } from "./UIStates";
import SalesOverheadPanel from "./SalesOverheadPanel";

const presetsBahanEn = [
  { nama: "Crispy Spring Roll Wrappers", unit: "sheets", stdKuantitiPerUnit: 1.00, stdHargaPerUnit: 0.15 },
  { nama: "Carbonara Sauce & Milk", unit: "rolls", stdKuantitiPerUnit: 1.00, stdHargaPerUnit: 0.45 },
  { nama: "Minced Beef & Sausage", unit: "lbs", stdKuantitiPerUnit: 0.05, stdHargaPerUnit: 10.00 },
  { nama: "Mozzarella & Cheddar Blend", unit: "lbs", stdKuantitiPerUnit: 0.035, stdHargaPerUnit: 18.00 },
  { nama: "Frying Oil & Breadcrumbs", unit: "rolls", stdKuantitiPerUnit: 1.00, stdHargaPerUnit: 0.20 }
];

const presetsBahanMs = [
  { nama: "Kulit Popia Premium", unit: "keping", stdKuantitiPerUnit: 1.00, stdHargaPerUnit: 0.15 },
  { nama: "Sos Carbonara & Susu Evaporated", unit: "batang", stdKuantitiPerUnit: 1.00, stdHargaPerUnit: 0.45 },
  { nama: "Daging Cincang / Ayam & Sosej", unit: "kg", stdKuantitiPerUnit: 0.02, stdHargaPerUnit: 22.00 },
  { nama: "Keju Mozzarella & Cheddar", unit: "kg", stdKuantitiPerUnit: 0.015, stdHargaPerUnit: 38.00 },
  { nama: "Minyak Goreng & Serbuk Roti", unit: "batang", stdKuantitiPerUnit: 1.00, stdHargaPerUnit: 0.20 }
];

const presetsBuruhEn = [
  { nama: "Prep & Roll Assembly", stdJamPerUnit: 0.02, stdKadarPerJam: 12.00 },
  { nama: "Frying & Service", stdJamPerUnit: 0.015, stdKadarPerJam: 11.00 }
];

const presetsBuruhMs = [
  { nama: "Pembuat & Penggulung Popia", stdJamPerUnit: 0.02, stdKadarPerJam: 9.00 },
  { nama: "Penggoreng & Khidmat Pelanggan", stdJamPerUnit: 0.015, stdKadarPerJam: 8.00 }
];

const presetsOHTEn = [
  { nama: "Weekly Kiosk Space Rent", stdKosMingguan: 150.00 },
  { nama: "Maintenance & Permits", stdKosMingguan: 15.00 },
  { nama: "Weekly Marketing / Ads", stdKosMingguan: 25.00 }
];

const presetsOHTMs = [
  { nama: "Sewa Tapak Kedai Mingguan", stdKosMingguan: 150.00 },
  { nama: "Penyelenggaraan & Lesen", stdKosMingguan: 15.00 },
  { nama: "Pemasaran / Iklan Mingguan", stdKosMingguan: 25.00 }
];

const presetsOHBEn: Array<{ nama: string; kategori: OverheadCategory; asasAgihan: OverheadAllocationBasis; stdKosPerUnit: number }> = [
  { nama: "Cooking Gas (LPG)", kategori: "gas", asasAgihan: "per_batch", stdKosPerUnit: 15.00 },
  { nama: "Kitchen Electricity", kategori: "electricity", asasAgihan: "per_batch", stdKosPerUnit: 10.00 },
  { nama: "Water Usage", kategori: "water", asasAgihan: "per_batch", stdKosPerUnit: 5.00 },
  { nama: "Equipment Depreciation", kategori: "depreciation", asasAgihan: "per_batch", stdKosPerUnit: 8.00 },
];

const presetsOHBMs: Array<{ nama: string; kategori: OverheadCategory; asasAgihan: OverheadAllocationBasis; stdKosPerUnit: number }> = [
  { nama: "Gas Memasak (LPG)", kategori: "gas", asasAgihan: "per_batch", stdKosPerUnit: 15.00 },
  { nama: "Elektrik Dapur", kategori: "electricity", asasAgihan: "per_batch", stdKosPerUnit: 10.00 },
  { nama: "Bil Air Pengeluaran", kategori: "water", asasAgihan: "per_batch", stdKosPerUnit: 5.00 },
  { nama: "Susut Nilai Peralatan", kategori: "depreciation", asasAgihan: "per_batch", stdKosPerUnit: 8.00 },
];

interface StandardSheetProps {
  config: KonfigurasiSistem;
  bahanMentah: BahanMentah[];
  buruhLangsung: BuruhLangsung[];
  overheadBerubah: OverheadBerubah[];
  overheadTetap: OverheadTetap[];
  onUpdateBahanMentah: (items: BahanMentah[]) => void;
  onUpdateBuruhLangsung: (items: BuruhLangsung[]) => void;
  onUpdateOverheadBerubah: (items: OverheadBerubah[]) => void;
  onUpdateOverheadTetap: (items: OverheadTetap[]) => void;
  onUpdateSalesConfig?: (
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
  ) => void;
  onUpdateBatchSize?: (batchSize: number, immediate?: boolean) => Promise<boolean> | void;
  readOnly?: boolean;
  userRole?: UserRole;
  systemLang?: Language;
  onApplySimulation?: (updatedConfig: Partial<KonfigurasiSistem>) => void;
}

export default function StandardSheet({
  config,
  bahanMentah,
  buruhLangsung,
  overheadBerubah,
  overheadTetap,
  onUpdateBahanMentah,
  onUpdateBuruhLangsung,
  onUpdateOverheadBerubah,
  onUpdateOverheadTetap,
  onUpdateSalesConfig,
  onUpdateBatchSize,
  readOnly = false,
  userRole = "admin",
  systemLang,
  onApplySimulation,
}: StandardSheetProps) {
  const lang: Language = systemLang || config.language || getStoredLanguage();
  const t = getTranslation(lang);
  const f = (val: number) => formatCurrencyRM(val, config.currency);
  const unitLabel = formatUnitLabel(config.unitProduk, lang);
  const presetsBahan = lang === "en" ? presetsBahanEn : presetsBahanMs;
  const presetsBuruh = lang === "en" ? presetsBuruhEn : presetsBuruhMs;
  const presetsOHT = lang === "en" ? presetsOHTEn : presetsOHTMs;
  const presetsOHB = lang === "en" ? presetsOHBEn : presetsOHBMs;
  const roleDef = getLocalizedRoleDef(userRole, ROLE_DEFINITIONS[userRole] || ROLE_DEFINITIONS.admin, lang);
  const isReadOnly = readOnly || !roleDef.canEditDailyData;
  const [approvedStatus, setApprovedStatus] = useState<boolean>(false);
  const [activeToolModal, setActiveToolModal] = useState<"none" | "quotation" | "simulator">("none");

  // Summary calculations for simulator, quotation modals, and unified display
  const stdSummary = kiraRingkasanKosStandard(config, bahanMentah, buruhLangsung, overheadBerubah, overheadTetap);
  const actSummary = kiraRingkasanKosSebenar(config, bahanMentah, buruhLangsung, overheadBerubah, overheadTetap);

  // State to add new items easily
  const [newBahan, setNewBahan] = useState<{
    nama: string;
    unit: string;
    entryMode: "unit_rate" | "batch_total";
    stdKuantitiPerUnit: number;
    stdHargaPerUnit: number;
    stdBelianKuantiti: number;
    stdJumlahHarga: number;
  }>({
    nama: "",
    unit: "kg",
    entryMode: "unit_rate",
    stdKuantitiPerUnit: 0,
    stdHargaPerUnit: 0,
    stdBelianKuantiti: 0,
    stdJumlahHarga: 0,
  });

  const [newBuruh, setNewBuruh] = useState<{
    nama: string;
    modKira: "jam" | "pekerja_harian";
    stdJamPerUnit: number;
    stdKadarPerJam: number;
    stdBilanganPekerja: number;
    stdUpahHarian: number;
    stdJamSehari: number;
    stdBilanganHari: number;
  }>({
    nama: "",
    modKira: "jam",
    stdJamPerUnit: 0,
    stdKadarPerJam: 0,
    stdBilanganPekerja: 1,
    stdUpahHarian: 70,
    stdJamSehari: 8,
    stdBilanganHari: 1,
  });

  const [newOHB, setNewOHB] = useState<{
    nama: string;
    kategori: OverheadCategory;
    asasAgihan: OverheadAllocationBasis;
    stdKosPerUnit: number;
  }>({
    nama: "",
    kategori: "electricity",
    asasAgihan: "per_batch",
    stdKosPerUnit: 0,
  });

  const [newOHT, setNewOHT] = useState<{
    nama: string;
    kategori: OverheadCategory;
    pengelasan: ExpenseClassification;
    stdKosMingguan: number;
  }>({ nama: "", kategori: "rental", pengelasan: "operating", stdKosMingguan: 0 });

  // Handle updates directly on input change with non-negative validation & batch sync
  const updateBahan = (index: number, field: keyof BahanMentah, value: any) => {
    const sanitized = typeof value === "number" ? Math.max(0, isNaN(value) ? 0 : value) : value;
    const updated = [...bahanMentah];
    const current = { ...updated[index], [field]: sanitized };

    if (field === "entryMode") {
      if (sanitized === "batch_total") {
        const q = current.stdBelianKuantiti ?? current.stdKuantitiPerUnit ?? 0;
        const tot = current.stdJumlahHarga ?? calculateMaterialCost(q, current.unit, current.stdHargaPerUnit, current.hargaUnit);
        current.stdBelianKuantiti = q;
        current.stdJumlahHarga = tot;
        current.sebenarBelianKuantiti = current.sebenarBelianKuantiti ?? current.sebenarKuantitiJumlah ?? q;
        current.sebenarJumlahHarga = current.sebenarJumlahHarga ?? calculateMaterialCost(current.sebenarKuantitiJumlah, current.sebenarUnit || current.unit, current.sebenarHargaPerUnit, current.sebenarHargaUnit || current.hargaUnit);
      }
    }

    if (current.entryMode === "batch_total") {
      const pQty = Math.max(0, current.stdBelianKuantiti ?? current.stdKuantitiPerUnit ?? 0);
      const pTot = Math.max(0, current.stdJumlahHarga ?? 0);
      const calc = calculateBatchMaterialUnitCost(pQty, pTot, config.kuantitiPengeluaranPiawai || 1);
      current.stdKuantitiPerUnit = pQty;
      current.stdHargaPerUnit = calc.costPerPurchaseUnit;
    }

    updated[index] = current;
    onUpdateBahanMentah(updated);
  };

  const deleteBahan = (id: string) => {
    onUpdateBahanMentah(bahanMentah.filter((item) => item.id !== id));
  };

  const addBahan = () => {
    if (!newBahan.nama) return;
    if (newBahan.entryMode === "batch_total") {
      const pQty = Math.max(0, newBahan.stdBelianKuantiti || 0);
      const pTot = Math.max(0, newBahan.stdJumlahHarga || 0);
      const calc = calculateBatchMaterialUnitCost(pQty, pTot, config.kuantitiPengeluaranPiawai || 1);
      const newItem: BahanMentah = {
        id: "bm-" + Date.now(),
        nama: newBahan.nama,
        unit: newBahan.unit || "kg",
        entryMode: "batch_total",
        stdBelianKuantiti: pQty,
        stdJumlahHarga: pTot,
        stdKuantitiPerUnit: pQty,
        stdHargaPerUnit: calc.costPerPurchaseUnit,
        sebenarBelianKuantiti: pQty,
        sebenarJumlahHarga: pTot,
        sebenarKuantitiJumlah: pQty,
        sebenarHargaPerUnit: calc.costPerPurchaseUnit,
      };
      onUpdateBahanMentah([...bahanMentah, newItem]);
    } else {
      const qty = Math.max(0, newBahan.stdKuantitiPerUnit || 0);
      const price = Math.max(0, newBahan.stdHargaPerUnit || 0);
      const newItem: BahanMentah = {
        id: "bm-" + Date.now(),
        nama: newBahan.nama,
        unit: newBahan.unit,
        entryMode: "unit_rate",
        stdKuantitiPerUnit: qty,
        stdHargaPerUnit: price,
        sebenarKuantitiJumlah: qty,
        sebenarHargaPerUnit: price,
      };
      onUpdateBahanMentah([...bahanMentah, newItem]);
    }
    setNewBahan({
      nama: "",
      unit: "kg",
      entryMode: newBahan.entryMode,
      stdKuantitiPerUnit: 0,
      stdHargaPerUnit: 0,
      stdBelianKuantiti: 0,
      stdJumlahHarga: 0,
    });
  };

  // Buruh Handlers
  const updateBuruh = (index: number, field: keyof BuruhLangsung, value: any) => {
    const sanitized = typeof value === "number" ? Math.max(0, isNaN(value) ? 0 : value) : value;
    const updated = [...buruhLangsung];
    const current = { ...updated[index], [field]: sanitized };

    if (field === "modKira" && sanitized === "pekerja_harian") {
      current.stdBilanganPekerja = current.stdBilanganPekerja ?? 1;
      current.stdUpahHarian = current.stdUpahHarian ?? 70;
      current.stdJamSehari = current.stdJamSehari ?? 8;
      current.stdBilanganHari = current.stdBilanganHari ?? 1;
    }

    if (current.modKira === "pekerja_harian") {
      const crew = calculateCrewLaborCost(
        current.stdBilanganPekerja ?? 1,
        current.stdUpahHarian ?? 0,
        current.stdJamSehari ?? 8,
        current.stdBilanganHari ?? 1
      );
      current.unitMasa = "jam";
      current.stdJamPerUnit = crew.totalHours;
      current.stdKadarPerJam = crew.effectiveHourlyRate;
    }

    updated[index] = current;
    onUpdateBuruhLangsung(updated);
  };

  const deleteBuruh = (id: string) => {
    onUpdateBuruhLangsung(buruhLangsung.filter((item) => item.id !== id));
  };

  const addBuruh = () => {
    if (!newBuruh.nama) return;
    if (newBuruh.modKira === "pekerja_harian") {
      const crew = calculateCrewLaborCost(
        newBuruh.stdBilanganPekerja,
        newBuruh.stdUpahHarian,
        newBuruh.stdJamSehari,
        newBuruh.stdBilanganHari
      );
      const newItem: BuruhLangsung = {
        id: "bl-" + Date.now(),
        nama: newBuruh.nama,
        modKira: "pekerja_harian",
        unitMasa: "jam",
        stdJamPerUnit: crew.totalHours,
        stdKadarPerJam: crew.effectiveHourlyRate,
        stdBilanganPekerja: crew.workers,
        stdUpahHarian: crew.dailyWage,
        stdJamSehari: crew.hoursPerDay,
        stdBilanganHari: crew.workingDays,
        sebenarUnitMasa: "jam",
        sebenarJamJumlah: crew.totalHours,
        sebenarKadarPerJam: crew.effectiveHourlyRate,
        sebenarBilanganPekerja: crew.workers,
        sebenarUpahHarian: crew.dailyWage,
        sebenarJamSehari: crew.hoursPerDay,
        sebenarBilanganHari: crew.workingDays,
      };
      onUpdateBuruhLangsung([...buruhLangsung, newItem]);
    } else {
      const hours = Math.max(0, newBuruh.stdJamPerUnit || 0);
      const rate = Math.max(0, newBuruh.stdKadarPerJam || 0);
      const newItem: BuruhLangsung = {
        id: "bl-" + Date.now(),
        nama: newBuruh.nama,
        modKira: "jam",
        unitMasa: "jam",
        stdJamPerUnit: hours,
        stdKadarPerJam: rate,
        sebenarJamJumlah: hours,
        sebenarKadarPerJam: rate,
      };
      onUpdateBuruhLangsung([...buruhLangsung, newItem]);
    }
    setNewBuruh({
      nama: "",
      modKira: newBuruh.modKira,
      stdJamPerUnit: 0,
      stdKadarPerJam: 0,
      stdBilanganPekerja: 1,
      stdUpahHarian: 70,
      stdJamSehari: 8,
      stdBilanganHari: 1,
    });
  };

  // Variable Manufacturing Overhead (MOH) Handlers
  const updateOHB = (index: number, field: keyof OverheadBerubah, value: any) => {
    const sanitized = typeof value === "number" ? Math.max(0, isNaN(value) ? 0 : value) : value;
    const updated = [...overheadBerubah];
    updated[index] = { ...updated[index], [field]: sanitized };
    onUpdateOverheadBerubah(updated);
  };

  const deleteOHB = (id: string) => {
    onUpdateOverheadBerubah(overheadBerubah.filter((item) => item.id !== id));
  };

  const addOHB = () => {
    if (!newOHB.nama) return;
    const cost = Math.max(0, newOHB.stdKosPerUnit || 0);
    const newItem: OverheadBerubah = {
      id: "ob-" + Date.now(),
      nama: newOHB.nama,
      kategori: newOHB.kategori,
      asasAgihan: newOHB.asasAgihan,
      pengelasan: "manufacturing",
      stdKosPerUnit: cost,
      sebenarKosJumlah: cost,
    };
    onUpdateOverheadBerubah([...overheadBerubah, newItem]);
    setNewOHB({ nama: "", kategori: "electricity", asasAgihan: "per_batch", stdKosPerUnit: 0 });
  };

  // Fixed Overhead Handlers
  const updateOHT = (index: number, field: keyof OverheadTetap, value: any) => {
    const sanitized = typeof value === "number" ? Math.max(0, isNaN(value) ? 0 : value) : value;
    const updated = [...overheadTetap];
    updated[index] = { ...updated[index], [field]: sanitized };
    onUpdateOverheadTetap(updated);
  };

  const deleteOHT = (id: string) => {
    onUpdateOverheadTetap(overheadTetap.filter((item) => item.id !== id));
  };

  const addOHT = () => {
    if (!newOHT.nama) return;
    const newItem: OverheadTetap = {
      id: "ot-" + Date.now(),
      nama: newOHT.nama,
      kategori: newOHT.kategori,
      asasAgihan: "fixed_weekly",
      pengelasan: newOHT.pengelasan,
      stdKosMingguan: Math.max(0, newOHT.stdKosMingguan || 0),
      sebenarKosJumlah: Math.max(0, newOHT.stdKosMingguan || 0),
    };
    onUpdateOverheadTetap([...overheadTetap, newItem]);
    setNewOHT({ nama: "", kategori: "rental", pengelasan: "operating", stdKosMingguan: 0 });
  };

  // Batch & Production settings derived from Single Source of Truth (stdSummary)
  const batchQty = Math.max(0.01, stdSummary.kuantitiKelompok || 1);
  const batchUnit = formatUnitLabel(config.unitPengeluaran || config.unitProduk, lang);

  // Totals calculations for the batch
  const totalBahan = stdSummary.kosBahanKelompok;
  const totalBuruh = stdSummary.kosBuruhKelompok;
  const totalOHB = stdSummary.kosOverheadBerubahKelompok;
  const totalOHT = stdSummary.jumlahKosTetapMingguan;

  const estimatedSalesQty = Math.max(0, config.sasaranKuantitiStandard || 0);

  // Unit costs derived from batch
  const kosBahanSeunit = stdSummary.bahanMentahSemangkuk;
  const kosBuruhSeunit = stdSummary.buruhLangsungSemangkuk;
  const kosOHBSeunit = stdSummary.overheadBerubahSemangkuk;
  const kosBerubahSeunit = stdSummary.jumlahKosBerubahSemangkuk;
  const kosTetapSeunit = estimatedSalesQty > 0 ? decDiv(totalOHT, estimatedSalesQty) : 0;
  const hargaJualan = Math.max(0, config.hargaJualanStandard || 0);
  const marginCarumanSeunit = decSub(hargaJualan, kosBerubahSeunit);
  const marginPercent = hargaJualan > 0 ? decMul(decDiv(marginCarumanSeunit, hargaJualan), 100) : 0;
  const untungBersihMingguan = stdSummary.untungBersihMingguan;
  const jumlahAnggaranHasil = stdSummary.jumlahHasilMingguan;

  // Interactive Batch Recipe & Portion Scaler (persisted in config.saizBatchSimulasi)
  const resolveBatchYieldFromConfig = (cfg: KonfigurasiSistem): number => {
    if (
      typeof cfg.saizBatchSimulasi === "number" &&
      Number.isFinite(cfg.saizBatchSimulasi) &&
      cfg.saizBatchSimulasi > 0
    ) {
      return cfg.saizBatchSimulasi;
    }
    if (
      typeof cfg.sasaranKuantitiStandard === "number" &&
      Number.isFinite(cfg.sasaranKuantitiStandard) &&
      cfg.sasaranKuantitiStandard > 0
    ) {
      return cfg.sasaranKuantitiStandard;
    }
    return 100;
  };

  const [batchYield, setBatchYield] = useState<number>(() => resolveBatchYieldFromConfig(config));
  const [batchSaveStatus, setBatchSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [showBatchBOM, setShowBatchBOM] = useState<boolean>(true);
  const [copiedBatchSheet, setCopiedBatchSheet] = useState<boolean>(false);

  const batchSaveDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const batchSavedBadgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingBatchCommitRef = useRef<number | null>(null);
  const batchSaveSeqRef = useRef<number>(0);
  const lastProductNameRef = useRef<string>(config.namaProduk);
  const onUpdateBatchSizeRef = useRef(onUpdateBatchSize);
  onUpdateBatchSizeRef.current = onUpdateBatchSize;

  useEffect(() => {
    const productChanged = lastProductNameRef.current !== config.namaProduk;
    if (productChanged) {
      lastProductNameRef.current = config.namaProduk;
      if (batchSaveDebounceRef.current) {
        clearTimeout(batchSaveDebounceRef.current);
        batchSaveDebounceRef.current = null;
      }
      pendingBatchCommitRef.current = null;
      setBatchSaveStatus("idle");
      setBatchYield(resolveBatchYieldFromConfig(config));
      return;
    }
    if (pendingBatchCommitRef.current === null) {
      setBatchYield(resolveBatchYieldFromConfig(config));
    }
  }, [config.namaProduk, config.saizBatchSimulasi, config.sasaranKuantitiStandard]);

  useEffect(() => {
    return () => {
      if (batchSaveDebounceRef.current) {
        clearTimeout(batchSaveDebounceRef.current);
        batchSaveDebounceRef.current = null;
      }
      if (batchSavedBadgeTimerRef.current) {
        clearTimeout(batchSavedBadgeTimerRef.current);
        batchSavedBadgeTimerRef.current = null;
      }
      if (pendingBatchCommitRef.current !== null && onUpdateBatchSizeRef.current) {
        const pendingVal = pendingBatchCommitRef.current;
        pendingBatchCommitRef.current = null;
        Promise.resolve(onUpdateBatchSizeRef.current(pendingVal, true)).catch(() => {});
      }
    };
  }, []);

  const commitBatchYieldSave = (targetVal: number) => {
    if (batchSaveDebounceRef.current) {
      clearTimeout(batchSaveDebounceRef.current);
      batchSaveDebounceRef.current = null;
    }
    pendingBatchCommitRef.current = null;
    const cleanVal = Math.max(0.01, Number.isFinite(targetVal) ? roundToPrecision(targetVal, 4) : 1);
    if (!onUpdateBatchSizeRef.current || isReadOnly) {
      return;
    }
    const seq = ++batchSaveSeqRef.current;
    setBatchSaveStatus("saving");
    Promise.resolve(onUpdateBatchSizeRef.current(cleanVal, true))
      .then((ok) => {
        if (batchSaveSeqRef.current !== seq) return;
        if (ok === false) {
          setBatchSaveStatus("idle");
          return;
        }
        setBatchSaveStatus("saved");
        if (batchSavedBadgeTimerRef.current) {
          clearTimeout(batchSavedBadgeTimerRef.current);
        }
        batchSavedBadgeTimerRef.current = setTimeout(() => {
          setBatchSaveStatus((curr) => (curr === "saved" ? "idle" : curr));
        }, 2800);
      })
      .catch(() => {
        if (batchSaveSeqRef.current === seq) {
          setBatchSaveStatus("idle");
        }
      });
  };

  const handleBatchPresetSelect = (preset: number) => {
    setBatchYield(preset);
    commitBatchYieldSave(preset);
  };

  const handleBatchCustomChange = (val: number) => {
    const cleanVal = Math.max(0.01, Number.isFinite(val) ? val : 1);
    setBatchYield(cleanVal);
    if (!onUpdateBatchSizeRef.current || isReadOnly) return;
    pendingBatchCommitRef.current = cleanVal;
    if (batchSaveDebounceRef.current) {
      clearTimeout(batchSaveDebounceRef.current);
    }
    if (batchSavedBadgeTimerRef.current) {
      clearTimeout(batchSavedBadgeTimerRef.current);
      batchSavedBadgeTimerRef.current = null;
    }
    setBatchSaveStatus("saving");
    batchSaveDebounceRef.current = setTimeout(() => {
      commitBatchYieldSave(cleanVal);
    }, 350);
  };

  const handleBatchCustomBlur = () => {
    if (pendingBatchCommitRef.current !== null) {
      commitBatchYieldSave(pendingBatchCommitRef.current);
    }
  };

  const validBatchYield = Math.max(0.01, batchYield || 1);
  const batchMatCost = decMul(kosBahanSeunit, validBatchYield);
  const batchLabCost = decMul(kosBuruhSeunit, validBatchYield);
  const batchOHBCost = decMul(kosOHBSeunit, validBatchYield);
  const batchTotalVarCost = decAdd(batchMatCost, batchLabCost, batchOHBCost);
  const batchRetailRevenue = decMul(hargaJualan, validBatchYield);
  const batchGrossProfit = decSub(batchRetailRevenue, batchTotalVarCost);
  const batchProfitMargin = batchRetailRevenue > 0 ? decMul(decDiv(batchGrossProfit, batchRetailRevenue), 100) : 0;
  const totalBatchLaborHours = buruhLangsung.reduce((sum, item) => {
    const resolved = resolveStandardLaborEntry(item);
    return decAdd(sum, decMul(decDiv(resolved.totalHours, batchQty), validBatchYield));
  }, 0);

  const handleCopyKitchenPrepSheet = () => {
    const isEn = lang === "en";
    const companyTitle = config.namaSyarikat || t.app.defaultCompany;
    const formattedDate = formatLocalizedDate(new Date(), lang);
    const lines = [
      `========================================`,
      t.standardSheet.kitchenPrepHeader,
      `${companyTitle} - ${config.namaProduk}`,
      `${isEn ? "Batch Size" : "Saiz Batch"}: ${formatLocalizedNumber(validBatchYield, lang)} ${unitLabel}`,
      `${t.standardSheet.kitchenPrepDate}: ${formattedDate}`,
      `========================================`,
      `${t.standardSheet.kitchenPrepIngredients}:`,
      ...bahanMentah.map((item, idx) => {
        const stdMat = resolveStandardMaterialBatchCost(item);
        const qty = decMul(decDiv(stdMat.batchQtyUsed, batchQty), validBatchYield);
        const cost = decMul(decDiv(stdMat.batchCost, batchQty), validBatchYield);
        return `${idx + 1}. ${item.nama}: ${qty > 0 && qty < 0.01 ? roundToPrecision(qty, 4) : qty.toFixed(qty < 1 ? 3 : 2)} ${item.unit} (${f(cost)})`;
      }),
      `----------------------------------------`,
      `${t.standardSheet.kitchenPrepTotalCost.toUpperCase()}: ${f(batchMatCost)}`,
      `${isEn ? "ESTIMATED LABOUR TIME" : "ANGGARAN MASA BURUH"}: ${totalBatchLaborHours.toFixed(1)} ${t.common.hours} (${f(batchLabCost)})`,
      `${isEn ? "TOTAL VARIABLE COST" : "JUMLAH KOS BERUBAH"}: ${f(batchTotalVarCost)}`,
      `${isEn ? "BATCH SALES VALUE" : "NILAI JUALAN BATCH"}: ${f(batchRetailRevenue)}`,
      `${isEn ? "ESTIMATED GROSS PROFIT" : "ANGGARAN UNTUNG KASAR"}: ${f(batchGrossProfit)} (${batchProfitMargin.toFixed(1)}%)`,
      `========================================`,
    ];
    navigator.clipboard.writeText(lines.join("\n"));
    setCopiedBatchSheet(true);
    setTimeout(() => setCopiedBatchSheet(false), 2500);
  };

  return (
    <div className="space-y-6 sm:space-y-8 animate-fadeIn">
      {/* RBAC Access Notice Banner */}
      {isReadOnly && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-amber-900 text-xs">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>{lang === "en" ? `View-Only Mode (Role Access: ${roleDef.title})` : `Mod Lihat Sahaja (Akses Jawatan: ${roleDef.title})`}</strong> — {lang === "en" ? "Daily editing permissions are restricted by organization access rules." : "Hak akses edit data harian dikunci mengikut Matriks Hak Akses Organisasi."}
            </span>
          </div>
          {roleDef.canApproveTasks && (
            <button
              onClick={() => setApprovedStatus(!approvedStatus)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                approvedStatus ? "bg-emerald-600 text-white shadow-xs" : "bg-amber-200 text-amber-900 hover:bg-amber-300"
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {approvedStatus 
                ? (lang === "en" ? "Data Approved" : "Data Disahkan") 
                : (lang === "en" ? "Review & Verify Staff Data" : "Sahkan & Semak Data Staf")}
            </button>
          )}
        </div>
      )}

      {/* 1. MAKLUMAT PRODUK & RINGKASAN KOS KESELURUHAN (EXECUTIVE HEADER & COST DASHBOARD) */}
      <div className="bg-white rounded-3xl p-5 sm:p-7 border border-slate-200/80 shadow-xs space-y-6">
        
        {/* Tajuk & Tag Produk */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-mono font-bold tracking-wider text-[#0b3c7a] uppercase flex items-center gap-1.5 bg-blue-50 px-2.5 py-0.5 rounded-md border border-blue-100">
                <Target className="w-3.5 h-3.5 text-[#0b3c7a]" />
                {lang === "en" ? "Standard Costing Architecture" : "Sistem Pengiraan Kos Piawai"}
              </span>
              <span className="text-slate-300">·</span>
              <span className="text-xs font-bold text-slate-700">
                {config.namaSyarikat || t.app.defaultCompany}
              </span>
            </div>
            <h2 className="screen-title text-slate-900 tracking-tight flex items-center gap-2.5">
              <Coins className="w-7 h-7 text-[#0b3c7a] shrink-0" />
              <span>{t.standardSheet.title}</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 leading-relaxed max-w-3xl">
              {estimatedSalesQty > 0
                ? (lang === "en"
                    ? `Standard budgeted costs based on standard recipe and weekly sales estimate (${formatLocalizedNumber(estimatedSalesQty, lang)} ${unitLabel}) for ${config.namaProduk}.`
                    : `Kos piawai yang dianggarkan berdasarkan resipi piawai dan anggaran jualan mingguan (${formatLocalizedNumber(estimatedSalesQty, lang)} ${unitLabel}) untuk ${config.namaProduk}.`)
                : (lang === "en"
                    ? `Standard budgeted costs based on standard recipe for ${config.namaProduk} (set Estimated Sales under Fixed Overhead to compute unit fixed cost).`
                    : `Kos piawai yang dianggarkan berdasarkan resipi piawai bagi ${config.namaProduk} (masukkan Anggaran Jualan di bawah Kos Tetap untuk mengira beban tetap seunit).`)}
            </p>
            <div className="flex flex-wrap items-center gap-1.5 pt-2">
              {[
                {
                  label: lang === "en" ? "Step 1: Fill materials" : "Langkah 1: Isi bahan",
                  targetId: "std-section-materials",
                },
                {
                  label: lang === "en" ? "Step 2: Fill labour" : "Langkah 2: Isi buruh",
                  targetId: "std-section-labour",
                },
                {
                  label: lang === "en" ? "Step 3: Check profit" : "Langkah 3: Semak untung",
                  targetId: "std-section-fixed",
                },
              ].map((step, index) => (
                <React.Fragment key={step.targetId}>
                  <button
                    type="button"
                    onClick={() => {
                      const el = document.getElementById(step.targetId);
                      el?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                    className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#0b3c7a] border border-blue-200/70 text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    {step.label}
                  </button>
                  {index < 2 && <span className="text-slate-300 text-xs" aria-hidden="true">→</span>}
                </React.Fragment>
              ))}
            </div>
          </div>

          {/* Kad Maklumat Produk Terpilih */}
          <div className="p-3.5 sm:p-4 bg-slate-50 rounded-2xl border border-slate-200/80 shrink-0 space-y-1.5">
            <span className="text-[10px] font-mono text-slate-400 font-bold uppercase tracking-wider block">
              {lang === "en" ? "ACTIVE PRODUCT SPECIFICATION" : "SPESIFIKASI PRODUK AKTIF"}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-base sm:text-lg font-display font-extrabold text-slate-900">
                {config.namaProduk}
              </span>
              <span className="px-2 py-0.5 bg-blue-100 text-[#0b3c7a] rounded-md text-[11px] font-bold font-mono">
                {unitLabel}
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600 font-mono pt-1 border-t border-slate-200/60">
              <span>{lang === "en" ? "Target:" : "Sasaran:"} <strong className="text-slate-900">{formatLocalizedNumber(config.sasaranKuantitiStandard, lang)}</strong> {unitLabel}</span>
              <span className="text-slate-300">|</span>
              <span>{lang === "en" ? "Price:" : "Harga:"} <strong className="text-emerald-700">{f(hargaJualan)}</strong></span>
            </div>

            {/* Quick Interactive Tools Triggers */}
            <div className="flex items-center gap-2 pt-1.5">
              <button
                type="button"
                id="btn-std-open-quotation"
                onClick={() => setActiveToolModal("quotation")}
                className="flex-1 px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-2xs"
                title={lang === "en" ? "Scale contract batches & generate client quotation" : "Skala batch kontrak & jana sebut harga pelanggan"}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{lang === "en" ? "Bulk Quotation" : "Sebut Harga"}</span>
              </button>
              <button
                type="button"
                id="btn-std-open-simulator"
                onClick={() => setActiveToolModal("simulator")}
                className="flex-1 px-2.5 py-1.5 bg-blue-700 hover:bg-blue-600 text-white rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-2xs"
                title={lang === "en" ? "Managerial sensitivity & what-if simulation" : "Simulasi sensitiviti & analisis apa-jika"}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>{lang === "en" ? "Scenario Sim" : "Simulasi Senario"}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Amaran apabila Anggaran Jualan masih kosong */}
        {estimatedSalesQty <= 0 && (
          <div className="p-3.5 sm:p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                {lang === "en"
                  ? "Estimated Sales is still empty, so fixed cost per unit is currently RM 0.00. Fill in Estimated Sales below to calculate your full unit cost accurately."
                  : "Anggaran Jualan masih kosong, jadi beban kos tetap seunit buat masa ini ialah RM 0.00. Sila isi Anggaran Jualan di bawah supaya kiraan kos penuh seunit menjadi tepat."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const input = document.getElementById("std-estimated-sales-input");
                if (input) {
                  input.scrollIntoView({ behavior: "smooth", block: "center" });
                  input.focus();
                } else {
                  document.getElementById("std-section-fixed")?.scrollIntoView({ behavior: "smooth", block: "start" });
                }
              }}
              className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0"
            >
              {lang === "en" ? "Fill Estimated Sales →" : "Isi Anggaran Jualan →"}
            </button>
          </div>
        )}

        {/* 2. RINGKASAN PECAHAN KOS SEUNIT (COST WATERFALL SUMMARY) */}
        <div>
          <span className="text-[11px] font-mono font-bold text-slate-400 uppercase tracking-wider block mb-3">
            {lang === "en" ? "UNIT COST FORMULATION & CONTRIBUTION MARGIN" : "PECAHAN KOS SEUNIT & MARGIN SUMBANGAN"}
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            
            {/* 1. Bahan Mentah Seunit */}
            <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-1 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-slate-500 font-mono">
                <span className="font-semibold">{lang === "en" ? "1. Direct Materials" : "1. Bahan Langsung"}</span>
                <Utensils className="w-3.5 h-3.5 text-blue-600" />
              </div>
              <div className="my-1">
                <span className="text-xl sm:text-2xl font-display font-extrabold text-slate-900 font-mono tabular-nums">
                  {f(kosBahanSeunit)}
                </span>
                <span className="text-[11px] text-slate-500 font-sans block mt-0.5">/ {unitLabel} {batchQty > 1 ? `(${f(totalBahan)} / ${batchQty})` : ""}</span>
              </div>
              <div className="pt-2 border-t border-slate-200/60 text-[10px] text-slate-500 font-mono">
                {lang === "en" ? "Weekly est.:" : "Anggaran mingguan:"} {f(decMul(kosBahanSeunit, estimatedSalesQty))}
              </div>
            </div>

            {/* 2. Buruh Langsung Seunit */}
            <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-1 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-slate-500 font-mono">
                <span className="font-semibold">{lang === "en" ? "2. Direct Labour" : "2. Buruh Langsung"}</span>
                <HardHat className="w-3.5 h-3.5 text-amber-600" />
              </div>
              <div className="my-1">
                <span className="text-xl sm:text-2xl font-display font-extrabold text-slate-900 font-mono tabular-nums">
                  {f(kosBuruhSeunit)}
                </span>
                <span className="text-[11px] text-slate-500 font-sans block mt-0.5">/ {unitLabel} {batchQty > 1 ? `(${f(totalBuruh)} / ${batchQty})` : ""}</span>
              </div>
              <div className="pt-2 border-t border-slate-200/60 text-[10px] text-slate-500 font-mono">
                {lang === "en" ? "Weekly est.:" : "Anggaran mingguan:"} {f(decMul(kosBuruhSeunit, estimatedSalesQty))}
              </div>
            </div>

            {/* Jumlah Kos Berubah Seunit */}
            <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200/80 space-y-1 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-[#0b3c7a] font-mono">
                <span className="font-bold">{lang === "en" ? "Total Variable Cost" : "Jumlah Kos Berubah"}</span>
                <Layers className="w-3.5 h-3.5 text-[#0b3c7a]" />
              </div>
              <div className="my-1">
                <span className="text-xl sm:text-2xl font-display font-extrabold text-[#0b3c7a] font-mono tabular-nums">
                  {f(kosBerubahSeunit)}
                </span>
                <span className="text-[11px] text-blue-700/80 font-sans block mt-0.5 font-medium">/ {unitLabel}</span>
              </div>
              <div className="pt-2 border-t border-blue-200/60 text-[10px] text-[#0b3c7a] font-mono font-bold">
                {kosOHBSeunit > 0
                  ? `${lang === "en" ? "Sum:" : "Hasil:"} 1 + 2 + ${lang === "en" ? "Manufacturing Overhead" : "Overhed Pengeluaran"} (${f(kosOHBSeunit)})`
                  : `${lang === "en" ? "Sum:" : "Hasil:"} 1 + 2`}
              </div>
            </div>

          </div>

          {/* 1 ayat ringkas kiraan automatik dalam bahasa harian */}
          <div className="mt-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
            {hargaJualan <= 0 ? (
              <span>
                {lang === "en"
                  ? "Quick summary: Enter a unit Selling Price below to see how much balance remains after variable costs (materials, labour & variable overhead)."
                  : "Ringkasan mudah: Masukkan Harga Jualan seunit di bawah untuk melihat baki wang selepas menolak kos berubah (bahan, buruh & overhed berubah)."}
              </span>
            ) : kosBerubahSeunit <= 0 ? (
              <span>
                {lang === "en"
                  ? `Quick summary: Current selling price is ${f(hargaJualan)} per ${unitLabel}. Add materials, labour, and variable overhead below to calculate remaining balance.`
                  : `Ringkasan mudah: Harga jualan semasa ialah ${f(hargaJualan)} bagi setiap ${unitLabel}. Tambah maklumat bahan, buruh, dan overhed berubah di bawah untuk mengira baki bersih.`}
              </span>
            ) : hargaJualan >= kosBerubahSeunit ? (
              <span>
                {lang === "en"
                  ? `Quick summary: Out of a ${f(hargaJualan)} selling price per ${unitLabel}, ${f(kosBerubahSeunit)} covers variable costs (${kosOHBSeunit > 0 ? "materials, labour & variable overhead" : "materials & labour"}), leaving ${f(marginCarumanSeunit)} toward fixed costs and profit.`
                  : `Ringkasan mudah: Daripada harga jualan ${f(hargaJualan)} bagi setiap ${unitLabel}, ${f(kosBerubahSeunit)} digunakan untuk kos berubah (${kosOHBSeunit > 0 ? "bahan, buruh & overhed berubah" : "bahan & buruh"}), meninggalkan baki ${f(marginCarumanSeunit)} untuk menampung kos tetap dan untung.`}
              </span>
            ) : (
              <span className="text-rose-700 font-medium">
                {lang === "en"
                  ? `Quick summary: Variable cost (${f(kosBerubahSeunit)}) exceeds the ${f(hargaJualan)} selling price per ${unitLabel} by ${f(Math.abs(marginCarumanSeunit))} before fixed costs.`
                  : `Ringkasan mudah: Kos berubah (${f(kosBerubahSeunit)}) melebihi harga jualan ${f(hargaJualan)} bagi setiap ${unitLabel}, iaitu kekurangan ${f(Math.abs(marginCarumanSeunit))} sebelum menolak kos tetap.`}
              </span>
            )}
          </div>
        </div>

        {/* 3. JALUR PRESTASI KEWANGAN & KEUNTUNGAN (FINANCIAL PERFORMANCE & PROFIT STRIP) */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 rounded-2xl text-white grid grid-cols-2 lg:grid-cols-4 gap-4 shadow-sm">
          <div>
            <label
              htmlFor="std-selling-price-input"
              className="text-[10px] font-mono text-sky-300 block uppercase font-bold tracking-wider mb-1"
            >
              {lang === "en" ? "Selling Price" : "Harga Jualan"}
            </label>
            <div className="inline-flex items-center gap-1.5 bg-white/10 border border-white/20 focus-within:border-sky-300 rounded-lg px-2.5 py-1">
              <span className="text-xs font-mono font-bold text-sky-200">{config.currency || "RM"}</span>
              <DecimalNumberInput
                id="std-selling-price-input"
                min={0}
                step="any"
                fixedDecimals={2}
                disabled={isReadOnly}
                placeholder="7.00"
                value={hargaJualan}
                onChangeValue={(val) => onUpdateSalesConfig?.({ hargaJualanStandard: val })}
                onKeyDown={(e) => handleInputEnterKey(e)}
                className="w-20 bg-transparent text-base sm:text-lg font-display font-bold font-mono text-white tabular-nums outline-hidden text-right"
              />
            </div>
            <span className="text-[10px] text-slate-300 block mt-1">
              / {unitLabel} · {lang === "en" ? "Rev:" : "Hasil:"} {f(jumlahAnggaranHasil)}
            </span>
          </div>

          <div className="border-l border-white/15 pl-4">
            <span className="text-[10px] font-mono text-emerald-300 block uppercase font-bold tracking-wider">
              {lang === "en" ? "Contribution Margin" : "Margin Sumbangan"}
            </span>
            <span className="text-lg sm:text-xl font-display font-bold font-mono text-emerald-300 tabular-nums">
              {f(marginCarumanSeunit)}
            </span>
            <span className="text-[10px] text-emerald-200/80 block font-mono font-bold">
              {marginPercent.toFixed(1)}% {lang === "en" ? "margin" : "margin"}
            </span>
          </div>

          <div className="border-l border-white/15 pl-4">
            <span className="text-[10px] font-mono text-blue-200 block uppercase font-bold tracking-wider">
              {lang === "en" ? "Weekly Fixed Overhead" : "Kos Tetap Mingguan"}
            </span>
            <span className="text-lg sm:text-xl font-display font-bold font-mono text-white tabular-nums">
              {f(totalOHT)}
            </span>
            <span className="text-[10px] text-slate-300 block font-mono">
              {lang === "en" ? "Unit burden:" : "Beban seunit:"} {f(kosTetapSeunit)}
            </span>
          </div>

          <div className="border-l border-white/15 pl-4">
            <span className="text-[10px] font-mono text-amber-300 block uppercase font-bold tracking-wider">
              {lang === "en" ? "Est. Weekly Net Profit" : "Anggaran Untung Bersih"}
            </span>
            <span className={`text-lg sm:text-xl font-display font-bold font-mono tabular-nums ${untungBersihMingguan >= 0 ? 'text-amber-300' : 'text-rose-300'}`}>
              {f(untungBersihMingguan)}
            </span>
            <span className="text-[10px] text-slate-300 block">
              {lang === "en" ? "at target sales quantity" : "pada sasaran kuantiti jualan"}
            </span>
          </div>
        </div>

      </div>

      {/* INTERACTIVE BATCH RECIPE & PORTION SCALER */}
      <div className="bg-white rounded-3xl p-5 sm:p-7 border border-blue-200/80 shadow-xs space-y-5 relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider bg-blue-100 text-[#0b3c7a] border border-blue-200 flex items-center gap-1.5">
                <Scale className="w-3 h-3 text-[#0b3c7a]" />
                {lang === "en" ? "Production Portion Scaler" : "Kalkulator Skala Batch & Resipi"}
              </span>
              <span className="text-xs text-slate-400 font-mono">
                {config.namaProduk}
              </span>
            </div>
            <h3 className="text-lg sm:text-xl font-display font-bold text-slate-900 mt-1">
              {lang === "en" ? "Batch Production & Kitchen Prep Scaler" : "Pengiraan Saiz Batch & Sukatan Bahan Dapur"}
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed max-w-2xl">
              {lang === "en"
                ? "Simulate exact raw ingredient weights, preparation labour hours, and total costs for bulk batches or custom catering orders."
                : "Skalakan kuantiti resipi, berat bahan langsung, waktu buruh penyediaan, dan kos pengeluaran mengikut saiz batch pengeluaran sebenar."}
            </p>
          </div>

          {/* Quick preset selector & Custom Input */}
          <div className="flex flex-col items-start gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-mono text-slate-500 font-bold uppercase">
                {lang === "en" ? "Batch Yield:" : "Saiz Batch:"}
              </span>
              {[50, 100, 250, 500, 1000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleBatchPresetSelect(preset)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer border ${
                    batchYield === preset
                      ? "bg-[#0b3c7a] text-white border-[#0b3c7a] shadow-xs"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 focus-within:border-[#0b3c7a] focus-within:bg-white rounded-lg px-2.5 py-1 transition-colors">
                <DecimalNumberInput
                  min={0.01}
                  step="any"
                  aria-label={lang === "en" ? "Custom Batch Size" : "Saiz Batch Tersuai"}
                  value={batchYield}
                  onChangeValue={handleBatchCustomChange}
                  onBlur={handleBatchCustomBlur}
                  className="w-16 font-mono font-bold text-xs bg-transparent text-slate-900 outline-hidden tabular-nums"
                />
                <span className="text-[11px] text-slate-500 font-mono">{unitLabel}</span>
              </div>

              {batchSaveStatus === "saving" && (
                <span
                  aria-live="polite"
                  className="inline-flex items-center gap-1 text-[11px] font-mono font-medium text-slate-500"
                >
                  <Loader2 className="w-3 h-3 animate-spin text-[#0b3c7a]" />
                  <span>{lang === "en" ? "Saving..." : "Menyimpan..."}</span>
                </span>
              )}
              {batchSaveStatus === "saved" && (
                <span
                  aria-live="polite"
                  className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md animate-fadeIn"
                >
                  <Check className="w-3 h-3 text-emerald-600" />
                  <span>{lang === "en" ? "Auto-saved" : "Disimpan"}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Batch Financial Waterfall Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="p-4 bg-slate-50/80 rounded-2xl border border-slate-200/70 space-y-1">
            <span className="text-[10px] font-mono font-bold text-slate-500 uppercase block">
              {lang === "en" ? `1. Batch Raw Ingredients (${validBatchYield} ${unitLabel})` : `1. Kos Bahan Batch (${validBatchYield} ${unitLabel})`}
            </span>
            <span className="text-xl sm:text-2xl font-display font-extrabold text-slate-900 font-mono tabular-nums block">
              {f(batchMatCost)}
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              {bahanMentah.length} {lang === "en" ? "ingredients required" : "bahan langsung"}
            </span>
          </div>

          <div className="p-4 bg-slate-50/80 rounded-2xl border border-slate-200/70 space-y-1">
            <span className="text-[10px] font-mono font-bold text-slate-500 uppercase block">
              {lang === "en" ? "2. Batch Labour & Time" : "2. Masa & Kos Buruh"}
            </span>
            <span className="text-xl sm:text-2xl font-display font-extrabold text-slate-900 font-mono tabular-nums block">
              {f(batchLabCost)}
            </span>
            <span className="text-[10px] text-amber-700 font-mono font-bold">
              ~{totalBatchLaborHours.toFixed(1)} {lang === "en" ? "labour hours" : "jam masa kerja"}
            </span>
          </div>

          <div className="p-4 bg-blue-50/60 rounded-2xl border border-blue-200/80 space-y-1">
            <span className="text-[10px] font-mono font-bold text-[#0b3c7a] uppercase block">
              {lang === "en" ? "3. Total Batch Variable Cost" : "3. Jumlah Kos Berubah"}
            </span>
            <span className="text-xl sm:text-2xl font-display font-extrabold text-[#0b3c7a] font-mono tabular-nums block">
              {f(batchTotalVarCost)}
            </span>
            <span className="text-[10px] text-blue-700 font-mono">
              {f(kosBerubahSeunit)} / {unitLabel}
            </span>
          </div>

          <div className="p-4 bg-emerald-50/60 rounded-2xl border border-emerald-200/80 space-y-1">
            <span className="text-[10px] font-mono font-bold text-emerald-800 uppercase block">
              {lang === "en" ? "4. Gross Profit at Standard Price" : "4. Anggaran Untung Kasar"}
            </span>
            <span className="text-xl sm:text-2xl font-display font-extrabold text-emerald-700 font-mono tabular-nums block">
              {f(batchGrossProfit)}
            </span>
            <span className="text-[10px] text-emerald-800 font-mono font-bold">
              {batchProfitMargin.toFixed(1)}% {lang === "en" ? "margin" : "margin"} · {f(batchRetailRevenue)}
            </span>
          </div>
        </div>

        {/* Collapsible BOM Table & Kitchen Prep Sheet */}
        <div className="pt-2">
          <div className="flex items-center justify-between pb-2">
            <button
              type="button"
              onClick={() => setShowBatchBOM(!showBatchBOM)}
              className="text-xs font-bold text-[#0b3c7a] hover:text-blue-900 flex items-center gap-1.5 cursor-pointer font-mono"
            >
              {showBatchBOM ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              <span>{showBatchBOM ? (lang === "en" ? "Hide Scaled Recipe Table" : "Sembunyikan Jadual Sukatan") : (lang === "en" ? "Show Scaled Recipe Table" : "Papar Jadual Sukatan Resipi")}</span>
            </button>

            <button
              type="button"
              onClick={handleCopyKitchenPrepSheet}
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
            >
              {copiedBatchSheet ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-sky-400" />}
              <span>{copiedBatchSheet ? (lang === "en" ? "Copied to Clipboard!" : "Disalin ke Papan Klip!") : (lang === "en" ? "Copy Kitchen Prep Sheet" : "Salin Senarai Prep Dapur")}</span>
            </button>
          </div>

          {showBatchBOM && (
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 overflow-hidden">
              {/* Desktop View */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-500 font-mono uppercase text-[10px] tracking-wider">
                      <th className="p-3 font-bold">{lang === "en" ? "Ingredient" : "Bahan Langsung"}</th>
                      <th className="p-3 font-bold">{lang === "en" ? "Single Unit Portion" : "Sukatan Seunit"}</th>
                      <th className="p-3 font-bold text-blue-900 bg-blue-50/80">{lang === "en" ? `Required for Batch (${validBatchYield} ${unitLabel})` : `Jumlah Diperlukan (${validBatchYield} ${unitLabel})`}</th>
                      <th className="p-3 font-bold text-right">{lang === "en" ? "Price / Unit" : "Harga / Unit"}</th>
                      <th className="p-3 font-bold text-right">{lang === "en" ? "Total Batch Cost" : "Jumlah Kos Batch"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 font-mono">
                    {bahanMentah.map((item) => {
                      const stdMat = resolveStandardMaterialBatchCost(item);
                      const perUnitQty = decDiv(stdMat.batchQtyUsed, batchQty);
                      const reqQty = decMul(perUnitQty, validBatchYield);
                      const itemCost = decMul(decDiv(stdMat.batchCost, batchQty), validBatchYield);
                      return (
                        <tr key={item.id} className="hover:bg-white transition-colors">
                          <td className="p-3 font-sans font-bold text-slate-800">{item.nama}</td>
                          <td className="p-3 text-slate-600 tabular-nums">
                            {roundToPrecision(perUnitQty, 4)} {item.unit}
                          </td>
                          <td className="p-3 font-bold text-[#0b3c7a] bg-blue-50/30 tabular-nums">
                            {reqQty > 0 && reqQty < 0.01 ? roundToPrecision(reqQty, 4) : reqQty.toFixed(reqQty < 1 ? 3 : 2)} <span className="font-normal text-slate-600">{item.unit}</span>
                          </td>
                          <td className="p-3 text-slate-600 text-right tabular-nums">
                            {f(stdMat.unitPrice)} / {item.hargaUnit || item.unit}
                          </td>
                          <td className="p-3 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                            {f(itemCost)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile View */}
              <div className="block sm:hidden p-3 space-y-2.5">
                {bahanMentah.map((item) => {
                  const stdMat = resolveStandardMaterialBatchCost(item);
                  const perUnitQty = decDiv(stdMat.batchQtyUsed, batchQty);
                  const reqQty = decMul(perUnitQty, validBatchYield);
                  const itemCost = decMul(decDiv(stdMat.batchCost, batchQty), validBatchYield);
                  return (
                    <div key={item.id} className="p-3 bg-white dark:bg-[#132238] rounded-xl border border-slate-200/70 dark:border-slate-800 space-y-1.5 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-800 dark:text-slate-100 text-xs">{item.nama}</span>
                        <span className="font-mono font-bold text-[#0b3c7a] dark:text-sky-300 text-xs tabular-nums">
                          {reqQty > 0 && reqQty < 0.01 ? roundToPrecision(reqQty, 4) : reqQty.toFixed(reqQty < 1 ? 3 : 2)} {item.unit}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800">
                        <span>{t.standardSheet.portionsLabel} {roundToPrecision(perUnitQty, 4)} {item.unit}</span>
                        <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">{f(itemCost)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* SECTION 1: BAHAN MENTAH LANGSUNG */}
      <div id="std-section-materials" className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden scroll-mt-20">
        <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-slate-800 flex items-center gap-2">
              <Utensils className="w-5 h-5 text-[#0b3c7a]" />
              <span>{lang === "en" ? "Direct Materials" : "Bahan Langsung"}</span>
            </h3>
            <p className="text-xs text-slate-500 font-mono mt-0.5">
              {lang === "en"
                ? `Batch costing basis: ingredients for ${batchQty} ${batchUnit} output`
                : `Asas kos batch: ramuan bagi output ${batchQty} ${batchUnit}`}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <label className="inline-flex items-center gap-1.5 bg-white border border-slate-200 focus-within:border-[#0b3c7a] rounded-lg px-2.5 py-1 text-xs font-mono">
              <span className="text-slate-500 font-semibold">
                {lang === "en" ? "Batch Output:" : "Output Batch:"}
              </span>
              <DecimalNumberInput
                min={0.01}
                step="any"
                disabled={isReadOnly}
                value={batchQty}
                onChangeValue={(val) => onUpdateSalesConfig?.({ kuantitiPengeluaranPiawai: Math.max(0.01, val || 1) })}
                className="w-16 bg-transparent font-bold text-[#0b3c7a] text-right outline-hidden tabular-nums"
              />
              <span className="text-slate-500">{batchUnit}</span>
            </label>
            <span className="px-3 py-1 bg-blue-100 text-[#0b3c7a] rounded-lg font-mono font-bold text-xs border border-blue-200">
              {lang === "en" ? "Total Batch Cost:" : "Jumlah Kos Batch:"} {f(totalBahan)}
            </span>
            <span className="px-3 py-1 bg-slate-100 text-slate-700 rounded-lg font-mono font-semibold text-xs border border-slate-200">
              {lang === "en" ? "Cost per Unit:" : "Kos Seunit:"} {f(kosBahanSeunit)} / {batchUnit}
            </span>
          </div>
        </div>
        
        {/* Desktop Table View (>= 640px) */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-mono text-slate-500 uppercase bg-slate-100/70">
                <th className="py-3 px-5 font-bold min-w-[230px]">{lang === "en" ? "Material Name & Mode" : "Nama Bahan & Mod"}</th>
                <th className="py-3 px-3 font-bold w-24 text-center">{lang === "en" ? "Unit" : "Unit"}</th>
                <th className="py-3 px-3 font-bold w-36 text-right">{lang === "en" ? "Purchase / Batch Qty" : "Kuantiti Belian / Piawai"}</th>
                <th className="py-3 px-3 font-bold w-40 text-right">{lang === "en" ? "Unit Price / Total Paid" : "Harga Seunit / Jumlah"}</th>
                <th className="py-3 px-3 font-bold w-36 text-right">{lang === "en" ? "Batch & Unit Cost" : "Kos Batch & Seunit"}</th>
                <th className="py-3 px-4 text-center w-16">{lang === "en" ? "Actions" : "Tindakan"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bahanMentah.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-4">
                    <EmptyState
                      title={lang === "en" ? "No Direct Materials Recorded" : "Senarai Bahan Langsung Kosong"}
                      description={
                        lang === "en"
                          ? "This product has no recipe ingredients yet. Add your first item below or load presets to calculate standard costs."
                          : "Resipi produk ini belum mempunyai ramuan. Masukkan item pertama anda pada baris di bawah atau pilih daripada templat pantas."
                      }
                      actionLabel={lang === "en" ? "Load Preset Recipe" : "Muat Resipi Contoh"}
                      onAction={() => {
                        const samples: BahanMentah[] = presetsBahan.map((p, idx) => ({
                          id: `preset-bm-${idx}-${Date.now()}`,
                          nama: p.nama,
                          unit: p.unit,
                          entryMode: "unit_rate",
                          stdKuantitiPerUnit: p.stdKuantitiPerUnit,
                          stdHargaPerUnit: p.stdHargaPerUnit,
                          hargaUnit: p.unit,
                          sebenarKuantitiJumlah: p.stdKuantitiPerUnit,
                          sebenarHargaPerUnit: p.stdHargaPerUnit
                        }));
                        onUpdateBahanMentah(samples);
                      }}
                    />
                  </td>
                </tr>
              )}
              {bahanMentah.map((item, index) => {
                const isBatchPurchase = item.entryMode === "batch_total";
                const stdMat = resolveStandardMaterialBatchCost(item);
                const perProductUnitCost = decDiv(stdMat.batchCost, batchQty);
                return (
                  <tr key={item.id} className="text-sm hover:bg-slate-50/40 transition-colors">
                    <td className="py-3 px-5 space-y-1">
                      <input
                        type="text"
                        value={item.nama}
                        disabled={isReadOnly}
                        onChange={(e) => updateBahan(index, "nama", e.target.value)}
                        onKeyDown={(e) => handleInputEnterKey(e)}
                        className="w-full min-w-[200px] bg-transparent border-b border-transparent focus:border-blue-500 font-medium text-slate-800 outline-hidden focus:px-1 py-0.5 text-sm"
                      />
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => updateBahan(index, "entryMode", isBatchPurchase ? "unit_rate" : "batch_total")}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold border transition-colors cursor-pointer ${
                            isBatchPurchase
                              ? "bg-blue-50 text-[#0b3c7a] border-blue-200"
                              : "bg-slate-100 text-slate-600 border-slate-200"
                          }`}
                        >
                          {isBatchPurchase
                            ? (lang === "en" ? "Batch Purchase" : "Belian Pukal")
                            : (lang === "en" ? "Unit Rate" : "Kadar Seunit")}
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <input
                        type="text"
                        value={item.unit}
                        disabled={isReadOnly}
                        onChange={(e) => updateBahan(index, "unit", e.target.value)}
                        onKeyDown={(e) => handleInputEnterKey(e)}
                        className="w-full bg-transparent border-b border-transparent focus:border-blue-500 font-mono text-slate-600 outline-hidden focus:px-1 py-0.5 text-sm text-center"
                      />
                    </td>
                    <td className="py-3 px-3 font-mono text-right">
                      {isBatchPurchase ? (
                        <div className="space-y-0.5">
                          <DecimalNumberInput
                            min={0}
                            step="any"
                            disabled={isReadOnly}
                            value={item.stdBelianKuantiti ?? item.stdKuantitiPerUnit}
                            onChangeValue={(val) => updateBahan(index, "stdBelianKuantiti", val)}
                            onKeyDown={(e) => handleInputEnterKey(e)}
                            className="w-full bg-blue-50/40 border border-blue-200/80 rounded-md px-2 py-1 outline-hidden font-semibold text-slate-800 text-right tabular-nums text-xs"
                          />
                          <span className="text-[10px] text-slate-400 block">
                            {f(stdMat.unitPrice)} / {item.unit}
                          </span>
                        </div>
                      ) : (
                        <DecimalNumberInput
                          min={0}
                          step="any"
                          disabled={isReadOnly}
                          value={item.stdKuantitiPerUnit}
                          onChangeValue={(val) => updateBahan(index, "stdKuantitiPerUnit", val)}
                          onKeyDown={(e) => handleInputEnterKey(e)}
                          className="w-full bg-transparent border-b border-transparent focus:border-blue-500 outline-hidden font-semibold text-slate-700 focus:px-1 py-0.5 text-right tabular-nums text-sm"
                        />
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono text-right">
                      {isBatchPurchase ? (
                        <div className="space-y-0.5">
                          <div className="flex items-center justify-end gap-1">
                            <span className="text-slate-400 text-xs">{config.currency}</span>
                            <DecimalNumberInput
                              min={0}
                              step="any"
                              fixedDecimals={2}
                              disabled={isReadOnly}
                              value={item.stdJumlahHarga ?? stdMat.batchCost}
                              onChangeValue={(val) => updateBahan(index, "stdJumlahHarga", val)}
                              onKeyDown={(e) => handleInputEnterKey(e)}
                              className="w-24 bg-blue-50/40 border border-blue-200/80 rounded-md px-2 py-1 outline-hidden font-semibold text-[#0b3c7a] text-right tabular-nums text-xs"
                            />
                          </div>
                          <span className="text-[10px] text-slate-400 block">
                            {lang === "en" ? "Total paid" : "Jumlah belian"}
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-1">
                          <span className="text-slate-400 text-xs">{config.currency}</span>
                          <DecimalNumberInput
                            min={0}
                            step="any"
                            fixedDecimals={2}
                            disabled={isReadOnly}
                            value={item.stdHargaPerUnit}
                            onChangeValue={(val) => updateBahan(index, "stdHargaPerUnit", val)}
                            onKeyDown={(e) => handleInputEnterKey(e)}
                            className="w-full bg-transparent border-b border-transparent focus:border-blue-500 outline-hidden font-semibold text-slate-700 focus:px-1 py-0.5 text-right tabular-nums text-sm"
                          />
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-slate-800 bg-slate-50/10 text-right tabular-nums whitespace-nowrap">
                      <div>{f(stdMat.batchCost)}</div>
                      {batchQty > 1 && (
                        <span className="text-[10px] font-normal text-slate-500 block">
                          {f(perProductUnitCost)} / {batchUnit}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {!isReadOnly && (
                        <button
                          onClick={() => deleteBahan(item.id)}
                          className="text-slate-400 hover:text-rose-600 p-2 rounded-md transition-colors cursor-pointer inline-flex items-center justify-center min-h-[36px] min-w-[36px]"
                          title={t.common.delete}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}

              {/* Add New Row (Desktop) */}
              {!isReadOnly && (
                <tr className="bg-slate-50/20 text-sm">
                  <td className="py-3 px-5">
                    <input
                      type="text"
                      placeholder={lang === "en" ? "e.g. Kangkung or Organic Flour" : "Contoh: Sayur Kangkung Segar"}
                      value={newBahan.nama}
                      onChange={(e) => setNewBahan({ ...newBahan, nama: e.target.value })}
                      onKeyDown={(e) => handleInputEnterKey(e)}
                      className="w-full min-w-[220px] bg-white border border-slate-200 focus:border-blue-500 rounded-lg px-3 py-2 font-medium outline-hidden text-sm"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1.5 items-center">
                      <button
                        type="button"
                        onClick={() =>
                          setNewBahan({
                            ...newBahan,
                            entryMode: newBahan.entryMode === "batch_total" ? "unit_rate" : "batch_total",
                          })
                        }
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border cursor-pointer ${
                          newBahan.entryMode === "batch_total"
                            ? "bg-blue-50 text-[#0b3c7a] border-blue-200"
                            : "bg-slate-100 text-slate-600 border-slate-200"
                        }`}
                      >
                        {newBahan.entryMode === "batch_total"
                          ? (lang === "en" ? "Mode: Batch Purchase" : "Mod: Belian Pukal")
                          : (lang === "en" ? "Mode: Unit Rate" : "Mod: Kadar Seunit")}
                      </button>
                      <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">{t.common.quickTemplates}:</span>
                      {presetsBahan.map((p) => (
                        <button
                          key={p.nama}
                          type="button"
                          onClick={() => setNewBahan({
                            ...newBahan,
                            nama: p.nama,
                            unit: p.unit,
                            entryMode: "unit_rate",
                            stdKuantitiPerUnit: p.stdKuantitiPerUnit,
                            stdHargaPerUnit: p.stdHargaPerUnit
                          })}
                          className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 hover:text-[#0b3c7a] text-slate-600 text-[10px] rounded-md transition-all font-sans cursor-pointer whitespace-nowrap"
                        >
                          {p.nama.split(" ")[0]}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <input
                      type="text"
                      placeholder="kg"
                      value={newBahan.unit}
                      onChange={(e) => setNewBahan({ ...newBahan, unit: e.target.value })}
                      onKeyDown={(e) => handleInputEnterKey(e)}
                      className="w-full bg-white border border-slate-200 focus:border-blue-500 rounded-lg px-2.5 py-1.5 font-mono outline-hidden text-sm text-center"
                    />
                  </td>
                  <td className="py-3 px-3 text-right">
                    {newBahan.entryMode === "batch_total" ? (
                      <DecimalNumberInput
                        min={0}
                        step="any"
                        emptyWhenZero
                        placeholder="2.0"
                        value={newBahan.stdBelianKuantiti}
                        onChangeValue={(val) => setNewBahan({ ...newBahan, stdBelianKuantiti: val })}
                        onKeyDown={(e) => handleInputEnterKey(e)}
                        className="w-full bg-white border border-blue-200 focus:border-blue-500 rounded-lg px-2.5 py-1.5 font-mono outline-hidden text-right tabular-nums text-sm"
                      />
                    ) : (
                      <DecimalNumberInput
                        min={0}
                        step="any"
                        emptyWhenZero
                        placeholder="0.05"
                        value={newBahan.stdKuantitiPerUnit}
                        onChangeValue={(val) => setNewBahan({ ...newBahan, stdKuantitiPerUnit: val })}
                        onKeyDown={(e) => handleInputEnterKey(e)}
                        className={`w-full bg-white border rounded-lg px-2.5 py-1.5 font-mono outline-hidden text-right tabular-nums text-sm ${
                          newBahan.nama && newBahan.stdKuantitiPerUnit <= 0 ? "border-rose-400 ring-1 ring-rose-300" : "border-slate-200 focus:border-blue-500"
                        }`}
                      />
                    )}
                  </td>
                  <td className="py-3 px-3 text-right">
                    {newBahan.entryMode === "batch_total" ? (
                      <DecimalNumberInput
                        min={0}
                        step="any"
                        emptyWhenZero
                        placeholder="10.00"
                        value={newBahan.stdJumlahHarga}
                        onChangeValue={(val) => setNewBahan({ ...newBahan, stdJumlahHarga: val })}
                        onKeyDown={(e) => handleInputEnterKey(e, addBahan)}
                        className="w-full bg-white border border-blue-200 focus:border-blue-500 rounded-lg px-2.5 py-1.5 font-mono outline-hidden text-right tabular-nums text-sm"
                      />
                    ) : (
                      <DecimalNumberInput
                        min={0}
                        step="any"
                        emptyWhenZero
                        placeholder="4.50"
                        value={newBahan.stdHargaPerUnit}
                        onChangeValue={(val) => setNewBahan({ ...newBahan, stdHargaPerUnit: val })}
                        onKeyDown={(e) => handleInputEnterKey(e, addBahan)}
                        className={`w-full bg-white border rounded-lg px-2.5 py-1.5 font-mono outline-hidden text-right tabular-nums text-sm ${
                          newBahan.nama && newBahan.stdHargaPerUnit <= 0 ? "border-rose-400 ring-1 ring-rose-300" : "border-slate-200 focus:border-blue-500"
                        }`}
                      />
                    )}
                  </td>
                  <td className="py-3 px-3 font-mono font-bold text-slate-500 bg-slate-50/10 text-right tabular-nums whitespace-nowrap">
                    {newBahan.entryMode === "batch_total" ? (
                      <div>
                        <div>{f(newBahan.stdJumlahHarga)}</div>
                        <span className="text-[10px] font-normal text-slate-400 block">
                          {f(decDiv(newBahan.stdJumlahHarga, batchQty))} / {batchUnit}
                        </span>
                      </div>
                    ) : (
                      f(calculateMaterialCost(newBahan.stdKuantitiPerUnit, newBahan.unit, newBahan.stdHargaPerUnit))
                    )}
                  </td>
                  <td className="py-3 px-4 text-center">
                    <button
                      onClick={addBahan}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white p-2 rounded-lg shadow-sm transition-all cursor-pointer inline-flex items-center justify-center min-h-[36px] min-w-[36px]"
                      title={lang === "en" ? "Add Material" : "Tambah Bahan"}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Stacked Card View (< 640px) */}
        <div className="block sm:hidden p-3.5 space-y-3.5">
          {bahanMentah.length === 0 && (
            <div className="p-2">
              <EmptyState
                title={lang === "en" ? "No Direct Materials Recorded" : "Senarai Bahan Langsung Kosong"}
                description={
                  lang === "en"
                    ? "Add your first item below or load presets to calculate standard costs."
                    : "Masukkan ramuan pertama anda pada borang di bawah atau pilih daripada templat pantas."
                }
                actionLabel={lang === "en" ? "Load Preset Recipe" : "Muat Resipi Contoh"}
                onAction={() => {
                  const samples: BahanMentah[] = presetsBahan.map((p, idx) => ({
                    id: `preset-bm-${idx}-${Date.now()}`,
                    nama: p.nama,
                    unit: p.unit,
                    stdKuantitiPerUnit: p.stdKuantitiPerUnit,
                    stdHargaPerUnit: p.stdHargaPerUnit,
                    hargaUnit: p.unit,
                    kuantitiSebenar: p.stdKuantitiPerUnit * config.sasaranKuantitiStandard,
                    kosSebenar: p.stdHargaPerUnit * p.stdKuantitiPerUnit * config.sasaranKuantitiStandard,
                    sebenarKuantitiJumlah: p.stdKuantitiPerUnit * config.sasaranKuantitiStandard,
                    sebenarHargaPerUnit: p.stdHargaPerUnit
                  }));
                  onUpdateBahanMentah(samples);
                }}
              />
            </div>
          )}

          {bahanMentah.map((item, index) => {
            const isBatchTotal = item.entryMode === "batch_total";
            const resolved = resolveStandardMaterialBatchCost(item);
            const perUnitProductCost = batchQty > 0 ? decDiv(resolved.batchCost, batchQty) : 0;
            return (
              <div key={item.id} className="p-3.5 bg-slate-50/70 dark:bg-[#101c30] rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={item.nama}
                    onChange={(e) => updateBahan(index, "nama", e.target.value)}
                    className="flex-1 font-semibold text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent focus:border-blue-500 text-[16px] py-1 outline-hidden"
                    placeholder={t.standardSheet.matName}
                  />
                  <button
                    type="button"
                    onClick={() => deleteBahan(item.id)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-rose-600 active:scale-95 transition-all cursor-pointer rounded-xl bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 shadow-2xs"
                    title={t.common.delete}
                  >
                    <Trash2 className="w-4 h-4 text-rose-500" />
                  </button>
                </div>

                {isBatchTotal ? (
                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="text-[10px] font-mono font-bold text-slate-500 uppercase block mb-1 text-left">{t.common.unit}</label>
                      <input
                        type="text"
                        value={item.unit}
                        onChange={(e) => updateBahan(index, "unit", e.target.value)}
                        className="w-full bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono text-[16px] text-slate-800 dark:text-slate-100 outline-hidden focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono font-bold text-slate-500 uppercase block mb-1 text-left">{lang === "en" ? "Buy Qty" : "Ktt Beli"}</label>
                      <DecimalNumberInput
                        min={0}
                        step="any"
                        value={item.stdBelianKuantiti ?? item.stdKuantitiPerUnit}
                        onChangeValue={(val) => updateBahan(index, "stdBelianKuantiti", val)}
                        className="w-full bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono font-semibold text-[16px] text-slate-800 dark:text-slate-100 tabular-nums outline-hidden focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono font-bold text-slate-500 uppercase block mb-1 text-left">{lang === "en" ? "Total RM" : "Jumlah RM"}</label>
                      <DecimalNumberInput
                        min={0}
                        step="any"
                        fixedDecimals={2}
                        value={item.stdJumlahHarga ?? resolved.batchCost}
                        onChangeValue={(val) => updateBahan(index, "stdJumlahHarga", val)}
                        className="w-full bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono font-semibold text-[16px] text-slate-800 dark:text-slate-100 tabular-nums outline-hidden focus:border-blue-500"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="text-[10px] font-mono font-bold text-slate-500 uppercase block mb-1 text-left">{t.common.unit}</label>
                      <input
                        type="text"
                        value={item.unit}
                        onChange={(e) => updateBahan(index, "unit", e.target.value)}
                        className="w-full bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono text-[16px] text-slate-800 dark:text-slate-100 outline-hidden focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono font-bold text-slate-500 uppercase block mb-1 text-left">{t.common.quantity}</label>
                      <DecimalNumberInput
                        min={0}
                        step="any"
                        value={item.stdKuantitiPerUnit}
                        onChangeValue={(val) => updateBahan(index, "stdKuantitiPerUnit", val)}
                        className="w-full bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono font-semibold text-[16px] text-slate-800 dark:text-slate-100 tabular-nums outline-hidden focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono font-bold text-slate-500 uppercase block mb-1 text-left">{t.common.price} ({config.currency})</label>
                      <DecimalNumberInput
                        min={0}
                        step="any"
                        fixedDecimals={2}
                        value={item.stdHargaPerUnit}
                        onChangeValue={(val) => updateBahan(index, "stdHargaPerUnit", val)}
                        className="w-full bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono font-semibold text-[16px] text-slate-800 dark:text-slate-100 tabular-nums outline-hidden focus:border-blue-500"
                      />
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2.5 border-t border-slate-200/60 dark:border-slate-800">
                  <span className="text-xs text-slate-500 font-medium">
                    {batchQty > 1 ? `${f(resolved.batchCost)} / ${batchQty} ${unitLabel}` : t.standardSheet.unitCostLabel}
                  </span>
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums text-sm whitespace-nowrap">
                    {f(perUnitProductCost)} / {unitLabel}
                  </span>
                </div>
              </div>
            );
          })}

          {/* Add Item Card (Mobile) */}
          <div className="p-4 bg-white dark:bg-[#132238] rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 space-y-3">
            <span className="text-[11px] font-mono font-bold text-[#0b3c7a] dark:text-sky-400 uppercase tracking-wider block text-left">
              + {lang === "en" ? "Add New Ingredient" : "Tambah Bahan Langsung Baharu"}
            </span>

            <div>
              <label className="text-[10px] font-mono text-slate-500 font-bold uppercase block mb-1 text-left">{t.standardSheet.matName}</label>
              <input
                type="text"
                placeholder={lang === "en" ? "e.g. Flour / Chicken" : "Contoh: Kulit Popia / Ayam"}
                value={newBahan.nama}
                onChange={(e) => setNewBahan({ ...newBahan, nama: e.target.value })}
                className="w-full bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-[16px] text-slate-900 dark:text-slate-100 outline-hidden focus:border-blue-500"
              />
            </div>

            {/* Quick Templates Buttons with Touch Targets */}
            <div className="flex flex-wrap gap-1.5 items-center pt-0.5">
              <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">{t.common.quickTemplates}:</span>
              {presetsBahan.map((p) => (
                <button
                  key={p.nama}
                  type="button"
                  onClick={() => setNewBahan({
                    ...newBahan,
                    entryMode: "unit_rate",
                    nama: p.nama,
                    unit: p.unit,
                    stdKuantitiPerUnit: p.stdKuantitiPerUnit,
                    stdHargaPerUnit: p.stdHargaPerUnit
                  })}
                  className="px-2.5 py-1.5 min-h-[36px] bg-slate-100 dark:bg-[#182a44] hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-xs rounded-lg transition-all font-sans cursor-pointer whitespace-nowrap active:scale-95"
                >
                  {p.nama.split(" ")[0]}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] font-mono text-slate-500 font-bold uppercase block mb-1 text-left">{t.common.unit}</label>
                <input
                  type="text"
                  placeholder="kg"
                  value={newBahan.unit}
                  onChange={(e) => setNewBahan({ ...newBahan, unit: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono text-[16px] text-slate-900 dark:text-slate-100 outline-hidden"
                />
              </div>
              <div>
                <label className="text-[10px] font-mono text-slate-500 font-bold uppercase block mb-1 text-left">{t.common.quantity}</label>
                <DecimalNumberInput
                  min={0}
                  step="any"
                  emptyWhenZero
                  placeholder="0.05"
                  value={newBahan.stdKuantitiPerUnit}
                  onChangeValue={(val) => setNewBahan({ ...newBahan, stdKuantitiPerUnit: val })}
                  className="w-full bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono text-[16px] text-slate-900 dark:text-slate-100 tabular-nums outline-hidden"
                />
              </div>
              <div>
                <label className="text-[10px] font-mono text-slate-500 font-bold uppercase block mb-1 text-left">{t.common.price} ({config.currency || "RM"})</label>
                <DecimalNumberInput
                  min={0}
                  step="any"
                  emptyWhenZero
                  placeholder="4.50"
                  value={newBahan.stdHargaPerUnit}
                  onChangeValue={(val) => setNewBahan({ ...newBahan, stdHargaPerUnit: val })}
                  className="w-full bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono text-[16px] text-slate-900 dark:text-slate-100 tabular-nums outline-hidden"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={addBahan}
              className="w-full min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer active:scale-[0.98] text-sm"
            >
              <Plus className="w-4 h-4" />
              <span>{lang === "en" ? "Add Ingredient" : "Tambah Bahan Langsung"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* SECTION 2: BURUH LANGSUNG */}
      <div id="std-section-labour" className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden scroll-mt-20">
          <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
            <h3 className="font-display font-bold text-slate-800 flex items-center gap-2">
              <HardHat className="w-5 h-5 text-[#0b3c7a]" />
              {t.standardSheet.laborTitle}
            </h3>
            <span className="px-2.5 py-0.5 bg-blue-100 text-blue-800 rounded-full font-mono font-bold text-xs">
              {t.common.total}: {f(totalBuruh)}
            </span>
          </div>
          
          {/* Desktop Table View (>= 640px) */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[520px]">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-mono text-slate-400 uppercase bg-slate-50/20">
                  <th className="py-3 px-4 font-semibold min-w-[200px]">{t.standardSheet.laborTask}</th>
                  <th className="py-3 px-3 font-semibold w-24 text-right">{t.standardSheet.laborHours}</th>
                  <th className="py-3 px-3 font-semibold w-28 text-right">{t.standardSheet.laborRate}</th>
                  <th className="py-3 px-3 font-semibold w-24 text-right">{t.common.total}</th>
                  <th className="py-3 px-4 text-center w-12">{t.common.delete}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {buruhLangsung.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-4">
                      <EmptyState
                        title={lang === "en" ? "No Direct Labour Recorded" : "Senarai Upah Pekerja Kosong"}
                        description={
                          lang === "en"
                            ? "Record preparation, cooking, or packaging labour hours below to calculate exact labour costs per unit."
                            : "Catatkan tugasan penyediaan, pembuatan, atau pembungkusan di bawah untuk menetapkan kadar operasi seunit."
                        }
                        actionLabel={lang === "en" ? "Load Preset Labour" : "Muat Upah Contoh"}
                        onAction={() => {
                          const samples: BuruhLangsung[] = presetsBuruh.map((p, idx) => ({
                            id: `preset-bl-${idx}-${Date.now()}`,
                            nama: p.nama,
                            stdJamPerUnit: p.stdJamPerUnit,
                            stdKadarPerJam: p.stdKadarPerJam,
                            kadarJam: p.stdKadarPerJam,
                            unitMasa: "jam" as const,
                            jamSebenar: p.stdJamPerUnit * config.sasaranKuantitiStandard,
                            kosSebenar: p.stdJamPerUnit * p.stdKadarPerJam * config.sasaranKuantitiStandard,
                            sebenarJamJumlah: p.stdJamPerUnit * config.sasaranKuantitiStandard,
                            sebenarKadarPerJam: p.stdKadarPerJam
                          }));
                          onUpdateBuruhLangsung(samples);
                        }}
                      />
                    </td>
                  </tr>
                )}
                {buruhLangsung.map((item, index) => {
                  const isCrewMode = item.modKira === "pekerja_harian";
                  const stdLab = resolveStandardLaborEntry(item);
                  return (
                    <tr key={item.id} className="text-xs hover:bg-slate-50/40 transition-colors">
                      <td className="py-3 px-4 space-y-1">
                        <input
                          type="text"
                          value={item.nama}
                          disabled={isReadOnly}
                          onChange={(e) => updateBuruh(index, "nama", e.target.value)}
                          onKeyDown={(e) => handleInputEnterKey(e)}
                          className="w-full min-w-[180px] bg-transparent border-b border-transparent focus:border-blue-500 font-medium text-slate-800 outline-hidden focus:px-1 py-0.5 text-xs sm:text-sm"
                        />
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isReadOnly}
                            onClick={() => updateBuruh(index, "modKira", isCrewMode ? "jam" : "pekerja_harian")}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold border cursor-pointer ${
                              isCrewMode
                                ? "bg-amber-50 text-amber-800 border-amber-200"
                                : "bg-slate-100 text-slate-600 border-slate-200"
                            }`}
                          >
                            {isCrewMode
                              ? (lang === "en" ? "Crew × Daily Wage" : "Pekerja × Upah Harian")
                              : (lang === "en" ? "Hourly Rate" : "Kadar Sejam")}
                          </button>
                          {isCrewMode && (
                            <div className="flex flex-wrap items-center gap-1 text-[10px] font-mono text-slate-600">
                              <DecimalNumberInput
                                min={0}
                                step="any"
                                disabled={isReadOnly}
                                value={item.stdBilanganPekerja ?? 1}
                                onChangeValue={(val) => updateBuruh(index, "stdBilanganPekerja", val)}
                                className="w-10 bg-amber-50/60 border border-amber-200 rounded px-1 py-0.5 text-right tabular-nums"
                              />
                              <span>{lang === "en" ? "pax ×" : "org ×"}</span>
                              <DecimalNumberInput
                                min={0}
                                step="any"
                                disabled={isReadOnly}
                                value={item.stdUpahHarian ?? 0}
                                onChangeValue={(val) => updateBuruh(index, "stdUpahHarian", val)}
                                className="w-14 bg-amber-50/60 border border-amber-200 rounded px-1 py-0.5 text-right tabular-nums"
                              />
                              <span>/{lang === "en" ? "d ×" : "hr ×"}</span>
                              <DecimalNumberInput
                                min={0}
                                step="any"
                                disabled={isReadOnly}
                                value={item.stdBilanganHari ?? 1}
                                onChangeValue={(val) => updateBuruh(index, "stdBilanganHari", val)}
                                className="w-10 bg-amber-50/60 border border-amber-200 rounded px-1 py-0.5 text-right tabular-nums"
                              />
                              <span>{lang === "en" ? "d @" : "h @"}</span>
                              <DecimalNumberInput
                                min={0}
                                step="any"
                                disabled={isReadOnly}
                                value={item.stdJamSehari ?? 8}
                                onChangeValue={(val) => updateBuruh(index, "stdJamSehari", val)}
                                className="w-10 bg-amber-50/60 border border-amber-200 rounded px-1 py-0.5 text-right tabular-nums"
                              />
                              <span>h/d</span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-right">
                        {isCrewMode ? (
                          <span className="font-semibold text-slate-700 tabular-nums">
                            {roundToPrecision(stdLab.totalHours, 2)} {lang === "en" ? "hrs" : "jam"}
                          </span>
                        ) : (
                          <DecimalNumberInput
                            min={0}
                            step="any"
                            disabled={isReadOnly}
                            value={item.stdJamPerUnit}
                            onChangeValue={(val) => updateBuruh(index, "stdJamPerUnit", val)}
                            onKeyDown={(e) => handleInputEnterKey(e)}
                            className="w-full bg-transparent border-b border-transparent focus:border-blue-500 outline-hidden font-semibold text-slate-700 focus:px-1 py-0.5 text-right tabular-nums text-xs sm:text-sm"
                          />
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-right">
                        {isCrewMode ? (
                          <span className="font-semibold text-amber-800 tabular-nums">
                            {f(stdLab.hourlyRate)}/{lang === "en" ? "hr" : "jam"}
                          </span>
                        ) : (
                          <div className="flex items-center justify-end gap-0.5">
                            <span className="text-slate-400">{config.currency}</span>
                            <DecimalNumberInput
                              min={0}
                              step="any"
                              disabled={isReadOnly}
                              value={item.stdKadarPerJam}
                              onChangeValue={(val) => updateBuruh(index, "stdKadarPerJam", val)}
                              onKeyDown={(e) => handleInputEnterKey(e)}
                              className="w-full bg-transparent border-b border-transparent focus:border-blue-500 outline-hidden font-semibold text-slate-700 focus:px-1 py-0.5 text-right tabular-nums text-xs sm:text-sm"
                            />
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono font-bold text-slate-800 text-right tabular-nums whitespace-nowrap">
                        <div>{f(stdLab.totalCost)}</div>
                        {batchQty > 1 && (
                          <span className="text-[10px] font-normal text-slate-500 block">
                            {f(decDiv(stdLab.totalCost, batchQty))} / {batchUnit}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {!isReadOnly && (
                          <button
                            onClick={() => deleteBuruh(item.id)}
                            className="text-slate-400 hover:text-rose-600 p-1.5 rounded-md transition-colors cursor-pointer inline-flex items-center justify-center min-h-[36px] min-w-[36px]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                
                {/* Add Buruh Row (Desktop) */}
                {!isReadOnly && (
                  <tr className="bg-slate-50/20 text-xs">
                    <td className="py-2.5 px-4 space-y-1.5">
                      <input
                        type="text"
                        placeholder={lang === "en" ? "Kitchen assistant / Crew" : "Pembantu dapur / Kru"}
                        value={newBuruh.nama}
                        onChange={(e) => setNewBuruh({ ...newBuruh, nama: e.target.value })}
                        onKeyDown={(e) => handleInputEnterKey(e)}
                        className="w-full min-w-[190px] bg-white border border-slate-200 focus:border-blue-500 rounded-md px-2.5 py-1.5 outline-hidden font-medium text-xs sm:text-sm"
                      />
                      <div className="flex flex-wrap gap-1.5 items-center">
                        <button
                          type="button"
                          onClick={() =>
                            setNewBuruh({
                              ...newBuruh,
                              modKira: newBuruh.modKira === "pekerja_harian" ? "jam" : "pekerja_harian",
                            })
                          }
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border cursor-pointer ${
                            newBuruh.modKira === "pekerja_harian"
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-slate-100 text-slate-600 border-slate-200"
                          }`}
                        >
                          {newBuruh.modKira === "pekerja_harian"
                            ? (lang === "en" ? "Mode: Crew × Daily Wage" : "Mod: Pekerja × Upah Harian")
                            : (lang === "en" ? "Mode: Hourly" : "Mod: Jam Kerja")}
                        </button>
                        {newBuruh.modKira === "pekerja_harian" && (
                          <div className="flex flex-wrap items-center gap-1 text-[10px] font-mono text-slate-600">
                            <DecimalNumberInput
                              min={0}
                              step="any"
                              value={newBuruh.stdBilanganPekerja}
                              onChangeValue={(val) => setNewBuruh({ ...newBuruh, stdBilanganPekerja: val })}
                              className="w-10 bg-white border border-amber-200 rounded px-1 py-0.5 text-right tabular-nums"
                            />
                            <span>{lang === "en" ? "pax × RM" : "org × RM"}</span>
                            <DecimalNumberInput
                              min={0}
                              step="any"
                              value={newBuruh.stdUpahHarian}
                              onChangeValue={(val) => setNewBuruh({ ...newBuruh, stdUpahHarian: val })}
                              className="w-14 bg-white border border-amber-200 rounded px-1 py-0.5 text-right tabular-nums"
                            />
                            <span>×</span>
                            <DecimalNumberInput
                              min={0}
                              step="any"
                              value={newBuruh.stdBilanganHari}
                              onChangeValue={(val) => setNewBuruh({ ...newBuruh, stdBilanganHari: val })}
                              className="w-10 bg-white border border-amber-200 rounded px-1 py-0.5 text-right tabular-nums"
                            />
                            <span>{lang === "en" ? "d @" : "h @"}</span>
                            <DecimalNumberInput
                              min={0}
                              step="any"
                              value={newBuruh.stdJamSehari}
                              onChangeValue={(val) => setNewBuruh({ ...newBuruh, stdJamSehari: val })}
                              className="w-10 bg-white border border-amber-200 rounded px-1 py-0.5 text-right tabular-nums"
                            />
                            <span>h</span>
                          </div>
                        )}
                      </div>
                      {/* Preset Quick Tray */}
                      <div className="flex flex-wrap gap-1 items-center">
                        <span className="text-[8px] text-slate-400 font-bold uppercase tracking-wider">{t.common.quickAdd}:</span>
                        {presetsBuruh.map((p) => (
                          <button
                            key={p.nama}
                            type="button"
                            onClick={() => setNewBuruh({
                              ...newBuruh,
                              modKira: "jam",
                              nama: p.nama,
                              stdJamPerUnit: p.stdJamPerUnit,
                              stdKadarPerJam: p.stdKadarPerJam
                            })}
                            className="px-1.5 py-0.5 bg-slate-100 hover:bg-slate-200 hover:text-[#0b3c7a] text-slate-600 text-[9px] rounded-md transition-all font-sans cursor-pointer whitespace-nowrap"
                          >
                            {p.nama.split(" ")[0]}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {newBuruh.modKira === "pekerja_harian" ? (
                        <span className="text-slate-600 font-semibold">
                          {roundToPrecision(
                            calculateCrewLaborCost(
                              newBuruh.stdBilanganPekerja,
                              newBuruh.stdUpahHarian,
                              newBuruh.stdJamSehari,
                              newBuruh.stdBilanganHari
                            ).totalHours,
                            2
                          )}{" "}
                          {lang === "en" ? "hrs" : "jam"}
                        </span>
                      ) : (
                        <DecimalNumberInput
                          min={0}
                          step="any"
                          emptyWhenZero
                          placeholder="0.04"
                          value={newBuruh.stdJamPerUnit}
                          onChangeValue={(val) => setNewBuruh({ ...newBuruh, stdJamPerUnit: val })}
                          onKeyDown={(e) => handleInputEnterKey(e)}
                          className={`w-full bg-white border rounded-md px-2 py-1 outline-hidden font-mono text-right tabular-nums text-xs sm:text-sm ${
                            newBuruh.nama && newBuruh.stdJamPerUnit <= 0 ? "border-rose-400 ring-1 ring-rose-300" : "border-slate-200 focus:border-blue-500"
                          }`}
                        />
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {newBuruh.modKira === "pekerja_harian" ? (
                        <span className="text-amber-700 font-semibold">
                          {f(
                            calculateCrewLaborCost(
                              newBuruh.stdBilanganPekerja,
                              newBuruh.stdUpahHarian,
                              newBuruh.stdJamSehari,
                              newBuruh.stdBilanganHari
                            ).effectiveHourlyRate
                          )}
                          /{lang === "en" ? "hr" : "jam"}
                        </span>
                      ) : (
                        <DecimalNumberInput
                          min={0}
                          step="any"
                          emptyWhenZero
                          placeholder="8.50"
                          value={newBuruh.stdKadarPerJam}
                          onChangeValue={(val) => setNewBuruh({ ...newBuruh, stdKadarPerJam: val })}
                          onKeyDown={(e) => handleInputEnterKey(e, addBuruh)}
                          className={`w-full bg-white border rounded-md px-2 py-1 outline-hidden font-mono text-right tabular-nums text-xs sm:text-sm ${
                            newBuruh.nama && newBuruh.stdKadarPerJam <= 0 ? "border-rose-400 ring-1 ring-rose-300" : "border-slate-200 focus:border-blue-500"
                          }`}
                        />
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-400 text-right tabular-nums whitespace-nowrap">
                      {newBuruh.modKira === "pekerja_harian"
                        ? f(
                            calculateCrewLaborCost(
                              newBuruh.stdBilanganPekerja,
                              newBuruh.stdUpahHarian,
                              newBuruh.stdJamSehari,
                              newBuruh.stdBilanganHari
                            ).totalCost
                          )
                        : f(calculateLaborCost(newBuruh.stdJamPerUnit, "jam", newBuruh.stdKadarPerJam))}
                    </td>
                    <td className="py-2.5 px-4 text-center">
                      <button
                        onClick={addBuruh}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white p-1.5 rounded-md shadow-xs cursor-pointer inline-flex items-center justify-center min-h-[36px] min-w-[36px]"
                        title={t.common.add}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Card View for Buruh Langsung (< 640px) */}
          <div className="block sm:hidden p-3.5 space-y-3">
            {buruhLangsung.length === 0 && (
              <div className="p-2">
                <EmptyState
                  title={lang === "en" ? "No Direct Labour Recorded" : "Senarai Upah Pekerja Kosong"}
                  description={
                    lang === "en"
                      ? "Record preparation, cooking, or packaging labour hours below to calculate exact labour costs per unit."
                      : "Catatkan tugasan penyediaan, pembuatan, atau pembungkusan di bawah untuk menetapkan kadar operasi seunit."
                  }
                  actionLabel={lang === "en" ? "Load Preset Labour" : "Muat Upah Contoh"}
                  onAction={() => {
                    const samples: BuruhLangsung[] = presetsBuruh.map((p, idx) => ({
                      id: `preset-bl-${idx}-${Date.now()}`,
                      nama: p.nama,
                      stdJamPerUnit: p.stdJamPerUnit,
                      stdKadarPerJam: p.stdKadarPerJam,
                      kadarJam: p.stdKadarPerJam,
                      unitMasa: "jam" as const,
                      jamSebenar: p.stdJamPerUnit * config.sasaranKuantitiStandard,
                      kosSebenar: p.stdJamPerUnit * p.stdKadarPerJam * config.sasaranKuantitiStandard,
                      sebenarJamJumlah: p.stdJamPerUnit * config.sasaranKuantitiStandard,
                      sebenarKadarPerJam: p.stdKadarPerJam
                    }));
                    onUpdateBuruhLangsung(samples);
                  }}
                />
              </div>
            )}

            {buruhLangsung.map((item, index) => {
              const isCrew = item.modKira === "pekerja_harian";
              const resolved = resolveStandardLaborEntry(item);
              const perUnitCost = batchQty > 0 ? decDiv(resolved.totalCost, batchQty) : 0;
              return (
                <div key={item.id} className="p-3.5 bg-slate-50/70 dark:bg-[#101c30] rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={item.nama}
                      onChange={(e) => updateBuruh(index, "nama", e.target.value)}
                      className="flex-1 font-semibold text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent focus:border-blue-500 text-[16px] py-1 outline-hidden"
                      placeholder={t.standardSheet.laborTask}
                    />
                    <button
                      type="button"
                      onClick={() => deleteBuruh(item.id)}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-rose-600 active:scale-95 transition-all cursor-pointer rounded-xl bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 shadow-2xs"
                      title={t.common.delete}
                    >
                      <Trash2 className="w-4 h-4 text-rose-500" />
                    </button>
                  </div>

                  {isCrew ? (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[10px] font-mono font-bold text-slate-500 uppercase block mb-1 text-left">{lang === "en" ? "Workers" : "Pekerja"}</label>
                        <DecimalNumberInput
                          min={0}
                          step="1"
                          value={item.stdBilanganPekerja ?? 1}
                          onChangeValue={(val) => updateBuruh(index, "stdBilanganPekerja", val)}
                          className="w-full bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono font-semibold text-[16px] text-slate-800 dark:text-slate-100 tabular-nums outline-hidden focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono font-bold text-slate-500 uppercase block mb-1 text-left">{lang === "en" ? "Wage/Day (RM)" : "Upah/Hari"}</label>
                        <DecimalNumberInput
                          min={0}
                          step="any"
                          fixedDecimals={2}
                          value={item.stdUpahHarian ?? 0}
                          onChangeValue={(val) => updateBuruh(index, "stdUpahHarian", val)}
                          className="w-full bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono font-semibold text-[16px] text-slate-800 dark:text-slate-100 tabular-nums outline-hidden focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono font-bold text-slate-500 uppercase block mb-1 text-left">{lang === "en" ? "Hrs/Day" : "Jam/Hari"}</label>
                        <DecimalNumberInput
                          min={0}
                          step="any"
                          value={item.stdJamSehari ?? 8}
                          onChangeValue={(val) => updateBuruh(index, "stdJamSehari", val)}
                          className="w-full bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono font-semibold text-[16px] text-slate-800 dark:text-slate-100 tabular-nums outline-hidden focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono font-bold text-slate-500 uppercase block mb-1 text-left">{lang === "en" ? "Days" : "Hari"}</label>
                        <DecimalNumberInput
                          min={0}
                          step="any"
                          value={item.stdBilanganHari ?? 1}
                          onChangeValue={(val) => updateBuruh(index, "stdBilanganHari", val)}
                          className="w-full bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono font-semibold text-[16px] text-slate-800 dark:text-slate-100 tabular-nums outline-hidden focus:border-blue-500"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[10px] font-mono font-bold text-slate-500 uppercase block mb-1 text-left">{t.standardSheet.laborHours}</label>
                        <DecimalNumberInput
                          min={0}
                          step="any"
                          value={item.stdJamPerUnit}
                          onChangeValue={(val) => updateBuruh(index, "stdJamPerUnit", val)}
                          className="w-full bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono font-semibold text-[16px] text-slate-800 dark:text-slate-100 tabular-nums outline-hidden focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono font-bold text-slate-500 uppercase block mb-1 text-left">{t.standardSheet.hourlyRateLabel} ({config.currency})</label>
                        <DecimalNumberInput
                          min={0}
                          step="any"
                          value={item.stdKadarPerJam}
                          onChangeValue={(val) => updateBuruh(index, "stdKadarPerJam", val)}
                          className="w-full bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono font-semibold text-[16px] text-slate-800 dark:text-slate-100 tabular-nums outline-hidden focus:border-blue-500"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2.5 border-t border-slate-200/60 dark:border-slate-800">
                    <span className="text-xs text-slate-500 font-medium">
                      {batchQty > 1 ? `${f(resolved.totalCost)} (${resolved.totalHours.toFixed(1)}j)` : t.standardSheet.laborTotal}
                    </span>
                    <span className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums text-sm whitespace-nowrap">
                      {f(perUnitCost)} / {unitLabel}
                    </span>
                  </div>
                </div>
              );
            })}

            {/* Mobile Add Buruh Card */}
            <div className="p-4 bg-white dark:bg-[#132238] rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 space-y-3">
              <span className="text-[11px] font-mono font-bold text-[#0b3c7a] dark:text-sky-400 uppercase tracking-wider block text-left">
                + {lang === "en" ? "Add Labour Task" : "Tambah Tugasan Buruh"}
              </span>

              <div>
                <label className="text-[10px] font-mono text-slate-500 font-bold uppercase block mb-1 text-left">{t.standardSheet.laborTask}</label>
                <input
                  type="text"
                  placeholder={lang === "en" ? "e.g. Prep & Rolling" : "Contoh: Menggulung Popia / Memasak"}
                  value={newBuruh.nama}
                  onChange={(e) => setNewBuruh({ ...newBuruh, nama: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-[16px] text-slate-900 dark:text-slate-100 outline-hidden focus:border-blue-500"
                />
              </div>

              {/* Quick Preset Buttons */}
              <div className="flex flex-wrap gap-1.5 items-center">
                <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">{t.common.quickAdd}:</span>
                {presetsBuruh.map((p) => (
                  <button
                    key={p.nama}
                    type="button"
                    onClick={() => setNewBuruh({
                      ...newBuruh,
                      modKira: "jam",
                      nama: p.nama,
                      stdJamPerUnit: p.stdJamPerUnit,
                      stdKadarPerJam: p.stdKadarPerJam
                    })}
                    className="px-2.5 py-1.5 min-h-[36px] bg-slate-100 dark:bg-[#182a44] hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-xs rounded-lg transition-all font-sans cursor-pointer whitespace-nowrap active:scale-95"
                  >
                    {p.nama.split(" ")[0]}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-mono text-slate-500 font-bold uppercase block mb-1 text-left">{t.standardSheet.laborHours}</label>
                  <DecimalNumberInput
                    min={0}
                    step="any"
                    emptyWhenZero
                    placeholder="0.04"
                    value={newBuruh.stdJamPerUnit}
                    onChangeValue={(val) => setNewBuruh({ ...newBuruh, stdJamPerUnit: val })}
                    className="w-full bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono text-[16px] text-slate-900 dark:text-slate-100 tabular-nums outline-hidden"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono text-slate-500 font-bold uppercase block mb-1 text-left">{t.standardSheet.hourlyRateLabel} ({config.currency || "RM"})</label>
                  <DecimalNumberInput
                    min={0}
                    step="any"
                    emptyWhenZero
                    placeholder="8.50"
                    value={newBuruh.stdKadarPerJam}
                    onChangeValue={(val) => setNewBuruh({ ...newBuruh, stdKadarPerJam: val })}
                    className="w-full bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono text-[16px] text-slate-900 dark:text-slate-100 tabular-nums outline-hidden"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={addBuruh}
                className="w-full min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer active:scale-[0.98] text-sm"
              >
                <Plus className="w-4 h-4" />
                <span>{lang === "en" ? "Add Labour Task" : "Tambah Tugasan Buruh"}</span>
              </button>
            </div>
          </div>
        </div>

      {/* SECTION 2B: OVERHED PENGELUARAN (MANUFACTURING OVERHEAD - MOH) */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-slate-800 flex items-center gap-2">
              <Zap className="w-5 h-5 text-[#0b3c7a]" />
              <span>{lang === "en" ? "Manufacturing Overhead" : "Overhed Pengeluaran"}</span>
            </h3>
            <p className="text-xs text-slate-500 font-mono mt-0.5">
              {lang === "en"
                ? "Electricity, water, gas, and equipment depreciation allocated per batch, per unit, or per labour hour."
                : "Elektrik, air, gas memasak dan susut nilai yang diagihkan mengikut batch, seunit atau jam kerja."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 bg-blue-100 text-blue-800 rounded-full font-mono font-bold text-xs">
              {lang === "en" ? "Batch Overhead:" : "Overhed Kelompok:"} {f(totalOHB)}
            </span>
            <span className="px-2.5 py-0.5 bg-slate-100 text-slate-700 rounded-full font-mono font-semibold text-xs">
              {f(kosOHBSeunit)} / {batchUnit}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[700px]">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-mono text-slate-400 uppercase bg-slate-50/20">
                <th className="py-3 px-4 font-semibold min-w-[200px]">{lang === "en" ? "Overhead Item" : "Item Overhed"}</th>
                <th className="py-3 px-3 font-semibold w-32">{lang === "en" ? "Category" : "Kategori"}</th>
                <th className="py-3 px-3 font-semibold w-36">{lang === "en" ? "Allocation Basis" : "Asas Agihan"}</th>
                <th className="py-3 px-3 font-semibold w-32 text-right">{lang === "en" ? "Input Cost" : "Kadar / Kos"}</th>
                <th className="py-3 px-3 font-semibold w-32 text-right">{lang === "en" ? "Batch Cost" : "Kos Batch"}</th>
                <th className="py-3 px-4 text-center w-14">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {overheadBerubah.map((item, index) => {
                const stdHoursBatch = buruhLangsung.reduce((s, b) => decAdd(s, resolveStandardLaborEntry(b).totalHours), 0);
                const batchCost = resolveStandardOverheadBatchCost(item, batchQty, stdHoursBatch, estimatedSalesQty);
                return (
                  <tr key={item.id} className="hover:bg-slate-50/40 transition-colors">
                    <td className="py-3 px-4">
                      <input
                        type="text"
                        value={item.nama}
                        disabled={isReadOnly}
                        onChange={(e) => updateOHB(index, "nama", e.target.value)}
                        className="w-full bg-transparent border-b border-transparent focus:border-blue-500 font-medium text-slate-800 outline-hidden py-0.5 text-sm"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <select
                        disabled={isReadOnly}
                        value={item.kategori || "other"}
                        onChange={(e) => updateOHB(index, "kategori", e.target.value as OverheadCategory)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-xs font-mono text-slate-700 outline-hidden"
                      >
                        <option value="electricity">{lang === "en" ? "Electricity" : "Elektrik"}</option>
                        <option value="water">{lang === "en" ? "Water" : "Air"}</option>
                        <option value="gas">{lang === "en" ? "Gas" : "Gas"}</option>
                        <option value="rental">{lang === "en" ? "Rental" : "Sewa"}</option>
                        <option value="depreciation">{lang === "en" ? "Depreciation" : "Susut Nilai"}</option>
                        <option value="other">{lang === "en" ? "Other" : "Lain-lain"}</option>
                      </select>
                    </td>
                    <td className="py-3 px-3">
                      <select
                        disabled={isReadOnly}
                        value={item.asasAgihan || "per_batch"}
                        onChange={(e) => updateOHB(index, "asasAgihan", e.target.value as OverheadAllocationBasis)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-xs font-mono text-slate-700 outline-hidden"
                      >
                        <option value="per_batch">{lang === "en" ? "Per Batch" : "Per Batch"}</option>
                        <option value="per_unit">{lang === "en" ? "Per Unit" : "Seunit"}</option>
                        <option value="per_hour">{lang === "en" ? "Per Labour Hr" : "Per Jam Buruh"}</option>
                        <option value="fixed_weekly">{lang === "en" ? "Weekly Alloc" : "Agihan Mingguan"}</option>
                      </select>
                    </td>
                    <td className="py-3 px-3 font-mono text-right">
                      <div className="flex items-center justify-end gap-1">
                        <span className="text-slate-400">{config.currency}</span>
                        <DecimalNumberInput
                          min={0}
                          step="any"
                          disabled={isReadOnly}
                          value={item.stdKosPerUnit}
                          onChangeValue={(val) => updateOHB(index, "stdKosPerUnit", val)}
                          className="w-20 bg-transparent border-b border-transparent focus:border-blue-500 font-semibold text-slate-800 text-right tabular-nums outline-hidden"
                        />
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-slate-800 text-right tabular-nums whitespace-nowrap">
                      <div>{f(batchCost)}</div>
                      {batchQty > 1 && (
                        <span className="text-[10px] font-normal text-slate-400 block">
                          {f(decDiv(batchCost, batchQty))} / {batchUnit}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => deleteOHB(item.id)}
                          className="text-slate-400 hover:text-rose-600 p-1.5 rounded-md transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}

              {!isReadOnly && (
                <tr className="bg-slate-50/20">
                  <td className="py-2.5 px-4">
                    <input
                      type="text"
                      placeholder={lang === "en" ? "e.g. Cooking Gas / Electricity" : "Contoh: Gas Memasak / Bil Elektrik"}
                      value={newOHB.nama}
                      onChange={(e) => setNewOHB({ ...newOHB, nama: e.target.value })}
                      onKeyDown={(e) => handleInputEnterKey(e)}
                      className="w-full bg-white border border-slate-200 focus:border-blue-500 rounded-md px-2.5 py-1.5 font-medium outline-hidden text-xs"
                    />
                    <div className="mt-1 flex flex-wrap gap-1 items-center">
                      <span className="text-[8px] text-slate-400 font-bold uppercase tracking-wider">{t.common.quickAdd}:</span>
                      {presetsOHB.map((p) => (
                        <button
                          key={p.nama}
                          type="button"
                          onClick={() => setNewOHB({ nama: p.nama, kategori: p.kategori, asasAgihan: p.asasAgihan, stdKosPerUnit: p.stdKosPerUnit })}
                          className="px-1.5 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-600 text-[9px] rounded cursor-pointer"
                        >
                          {p.nama.split(" ")[0]}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <select
                      value={newOHB.kategori}
                      onChange={(e) => setNewOHB({ ...newOHB, kategori: e.target.value as OverheadCategory })}
                      className="w-full bg-white border border-slate-200 rounded-md px-2 py-1.5 text-xs font-mono outline-hidden"
                    >
                      <option value="electricity">{lang === "en" ? "Electricity" : "Elektrik"}</option>
                      <option value="water">{lang === "en" ? "Water" : "Air"}</option>
                      <option value="gas">{lang === "en" ? "Gas" : "Gas"}</option>
                      <option value="rental">{lang === "en" ? "Rental" : "Sewa"}</option>
                      <option value="depreciation">{lang === "en" ? "Depreciation" : "Susut Nilai"}</option>
                      <option value="other">{lang === "en" ? "Other" : "Lain-lain"}</option>
                    </select>
                  </td>
                  <td className="py-2.5 px-3">
                    <select
                      value={newOHB.asasAgihan}
                      onChange={(e) => setNewOHB({ ...newOHB, asasAgihan: e.target.value as OverheadAllocationBasis })}
                      className="w-full bg-white border border-slate-200 rounded-md px-2 py-1.5 text-xs font-mono outline-hidden"
                    >
                      <option value="per_batch">{lang === "en" ? "Per Batch" : "Per Batch"}</option>
                      <option value="per_unit">{lang === "en" ? "Per Unit" : "Seunit"}</option>
                      <option value="per_hour">{lang === "en" ? "Per Labour Hr" : "Per Jam Buruh"}</option>
                      <option value="fixed_weekly">{lang === "en" ? "Weekly Alloc" : "Agihan Mingguan"}</option>
                    </select>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <DecimalNumberInput
                      min={0}
                      step="any"
                      emptyWhenZero
                      placeholder="10.00"
                      value={newOHB.stdKosPerUnit}
                      onChangeValue={(val) => setNewOHB({ ...newOHB, stdKosPerUnit: val })}
                      onKeyDown={(e) => handleInputEnterKey(e, addOHB)}
                      className="w-20 ml-auto bg-white border border-slate-200 rounded-md px-2 py-1.5 font-mono text-right tabular-nums text-xs outline-hidden"
                    />
                  </td>
                  <td className="py-2.5 px-3 font-mono font-bold text-slate-400 text-right tabular-nums">
                    {f(newOHB.stdKosPerUnit)}
                  </td>
                  <td className="py-2.5 px-4 text-center">
                    <button
                      type="button"
                      onClick={addOHB}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white p-1.5 rounded-md shadow-xs cursor-pointer inline-flex items-center justify-center min-h-[34px] min-w-[34px]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION 3: KOS TETAP MINGGUAN */}
      <div id="std-section-fixed" className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden scroll-mt-20">
        <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display font-bold text-slate-800 flex items-center gap-2">
            <Building className="w-5 h-5 text-[#0b3c7a]" />
            {t.standardSheet.fixedOhTitle}
          </h3>
          <span className="px-2.5 py-0.5 bg-blue-100 text-blue-800 rounded-full font-mono font-bold text-xs">
            {lang === "en" ? "Total Fixed Overhead:" : "Jumlah Kos Tetap:"} {f(totalOHT)}
          </span>
        </div>
        
        {/* Desktop Table View (>= 640px) */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-mono text-slate-400 uppercase bg-slate-50/20">
                <th className="py-3 px-5 font-semibold min-w-[240px]">{t.standardSheet.fixedOhItem}</th>
                <th className="py-3 px-4 font-semibold w-44 text-right">{t.standardSheet.fixedOhCost}</th>
                <th className="py-3 px-4 font-semibold w-44 text-right">{lang === "en" ? "Estimated Sales" : "Anggaran Jualan"}</th>
                <th className="py-3 px-4 font-semibold w-44 text-right">{lang === "en" ? "Unit Burden" : "Beban Seunit"}</th>
                <th className="py-3 px-5 text-center w-20">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {overheadTetap.map((item, index) => {
                const rowUnitBurden = estimatedSalesQty > 0 ? roundToPrecision(item.stdKosMingguan / estimatedSalesQty, 6) : 0;
                return (
                  <tr key={item.id} className="text-sm hover:bg-slate-50/40 transition-colors">
                    <td className="py-3.5 px-5">
                      <input
                        type="text"
                        value={item.nama}
                        disabled={isReadOnly}
                        onChange={(e) => updateOHT(index, "nama", e.target.value)}
                        onKeyDown={(e) => handleInputEnterKey(e)}
                        className="w-full min-w-[220px] bg-transparent border-b border-transparent focus:border-blue-500 font-medium text-slate-800 outline-hidden focus:px-1 py-0.5 text-sm"
                      />
                    </td>
                    <td className="py-3.5 px-4 font-mono text-right">
                      <div className="flex items-center justify-end gap-1">
                        <span className="text-slate-400">{config.currency}</span>
                        <DecimalNumberInput
                          min={0}
                          step="any"
                          disabled={isReadOnly}
                          value={item.stdKosMingguan}
                          onChangeValue={(val) => updateOHT(index, "stdKosMingguan", val)}
                          onKeyDown={(e) => handleInputEnterKey(e)}
                          className="w-28 bg-transparent border-b border-transparent focus:border-blue-500 outline-hidden font-semibold text-slate-700 focus:px-1 py-0.5 text-right tabular-nums text-sm"
                        />
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-right text-xs text-slate-600 tabular-nums">
                      {estimatedSalesQty > 0 ? (
                        <span className="font-semibold text-slate-800">
                          {formatLocalizedNumber(estimatedSalesQty, lang)} {unitLabel}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-right font-semibold text-[#0b3c7a] tabular-nums">
                      {estimatedSalesQty > 0 ? (
                        <span>{f(rowUnitBurden)} <span className="text-[11px] font-normal text-slate-400">/ {unitLabel}</span></span>
                      ) : (
                        <span className="text-slate-400 font-normal text-xs">—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-5 text-center">
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => deleteOHT(item.id)}
                          className="text-slate-400 hover:text-rose-600 p-2 rounded-md transition-colors cursor-pointer inline-flex items-center justify-center min-h-[36px] min-w-[36px]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}

              {/* Add New Row (Desktop) */}
              {!isReadOnly && (
                <tr className="bg-slate-50/20 text-sm">
                  <td className="py-3 px-5">
                    <input
                      type="text"
                      placeholder={lang === "en" ? "e.g. Business Premises License" : "Contoh: Lesen Perniagaan Majlis Perbandaran"}
                      value={newOHT.nama}
                      onChange={(e) => setNewOHT({ ...newOHT, nama: e.target.value })}
                      onKeyDown={(e) => handleInputEnterKey(e)}
                      className="w-full min-w-[220px] bg-white border border-slate-200 focus:border-blue-500 rounded-lg px-3 py-2 font-medium outline-hidden text-sm"
                    />
                    {/* Preset Quick Tray */}
                    <div className="mt-1.5 flex flex-wrap gap-1 items-center">
                      <span className="text-[8px] text-slate-400 font-bold uppercase tracking-wider">{t.common.quickAdd}:</span>
                      {presetsOHT.map((p) => (
                        <button
                          key={p.nama}
                          type="button"
                          onClick={() => setNewOHT({
                            ...newOHT,
                            nama: p.nama,
                            stdKosMingguan: p.stdKosMingguan
                          })}
                          className="px-1.5 py-0.5 bg-slate-100 hover:bg-slate-200 hover:text-[#0b3c7a] text-slate-600 text-[9px] rounded-md transition-all font-sans cursor-pointer whitespace-nowrap"
                        >
                          {p.nama.split(" ")[0]}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <DecimalNumberInput
                      min={0}
                      step="any"
                      emptyWhenZero
                      placeholder="30.00"
                      value={newOHT.stdKosMingguan}
                      onChangeValue={(val) => setNewOHT({ ...newOHT, stdKosMingguan: val })}
                      onKeyDown={(e) => handleInputEnterKey(e, addOHT)}
                      className="w-28 ml-auto bg-white border border-slate-200 focus:border-blue-500 rounded-lg px-2.5 py-1.5 font-mono outline-hidden text-right tabular-nums text-sm"
                    />
                  </td>
                  <td className="py-3 px-4 font-mono text-right text-xs text-slate-400">
                    {estimatedSalesQty > 0 ? `${formatLocalizedNumber(estimatedSalesQty, lang)} ${unitLabel}` : "—"}
                  </td>
                  <td className="py-3 px-4 font-mono text-right text-xs text-slate-500">
                    {estimatedSalesQty > 0 && newOHT.stdKosMingguan > 0
                      ? f(roundToPrecision(newOHT.stdKosMingguan / estimatedSalesQty, 6))
                      : "—"}
                  </td>
                  <td className="py-3 px-5 text-center">
                    <button
                      type="button"
                      onClick={addOHT}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white p-2 rounded-lg shadow-sm transition-all cursor-pointer inline-flex items-center justify-center min-h-[36px] min-w-[36px]"
                      title={t.common.add}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 bg-slate-50/70 text-xs font-mono">
                <td className="py-3 px-5 font-bold text-slate-700 uppercase">
                  {lang === "en" ? "Total Weekly Fixed Overhead & Unit Burden" : "Jumlah Kos Tetap Mingguan & Beban Seunit"}
                </td>
                <td className="py-3 px-4 text-right font-bold text-slate-900 tabular-nums">
                  {f(totalOHT)}
                </td>
                <td className="py-3 px-4 text-right font-bold text-slate-700 tabular-nums">
                  {estimatedSalesQty > 0 ? `${formatLocalizedNumber(estimatedSalesQty, lang)} ${unitLabel}` : "0"}
                </td>
                <td className="py-3 px-4 text-right font-extrabold text-[#0b3c7a] tabular-nums">
                  {estimatedSalesQty > 0 ? `${f(kosTetapSeunit)} / ${unitLabel}` : f(0)}
                </td>
                <td className="py-3 px-5" />
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Mobile Stacked Card View for Overhead Tetap (< 640px) */}
        <div className="block sm:hidden p-3.5 space-y-3">
          {overheadTetap.map((item, index) => {
            const rowUnitBurden = estimatedSalesQty > 0 ? roundToPrecision(item.stdKosMingguan / estimatedSalesQty, 6) : 0;
            return (
              <div key={item.id} className="p-3.5 bg-slate-50/70 dark:bg-[#101c30] rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={item.nama}
                    disabled={isReadOnly}
                    onChange={(e) => updateOHT(index, "nama", e.target.value)}
                    className="flex-1 font-semibold text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent focus:border-blue-500 text-[16px] py-1 outline-hidden"
                    placeholder={t.standardSheet.fixedOhItem}
                  />
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => deleteOHT(item.id)}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-rose-600 active:scale-95 transition-all cursor-pointer rounded-xl bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 shadow-2xs"
                      title={t.common.delete}
                    >
                      <Trash2 className="w-4 h-4 text-rose-500" />
                    </button>
                  )}
                </div>

                <div>
                  <label className="text-[10px] font-mono font-bold text-slate-500 uppercase block mb-1 text-left">{t.standardSheet.weeklyCostLabel} ({config.currency})</label>
                  <DecimalNumberInput
                    min={0}
                    step="any"
                    disabled={isReadOnly}
                    value={item.stdKosMingguan}
                    onChangeValue={(val) => updateOHT(index, "stdKosMingguan", val)}
                    className="w-full bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono font-semibold text-[16px] text-slate-800 dark:text-slate-100 tabular-nums outline-hidden focus:border-blue-500"
                  />
                </div>

                <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between text-xs font-mono">
                  <span className="text-slate-500">
                    {lang === "en" ? "Est. Sales:" : "Anggaran Jualan:"} <strong>{formatLocalizedNumber(estimatedSalesQty, lang)} {unitLabel}</strong>
                  </span>
                  <span className="text-[#0b3c7a] font-bold">
                    {estimatedSalesQty > 0 ? `${f(rowUnitBurden)}/${unitLabel}` : "—"}
                  </span>
                </div>
              </div>
            );
          })}

          {/* Mobile Add Overhead Tetap Card */}
          {!isReadOnly && (
            <div className="p-4 bg-white dark:bg-[#132238] rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 space-y-3">
              <span className="text-[11px] font-mono font-bold text-[#0b3c7a] dark:text-sky-400 uppercase tracking-wider block text-left">
                + {lang === "en" ? "Add Fixed Overhead" : "Tambah Kos Tetap Mingguan"}
              </span>

              <div>
                <label className="text-[10px] font-mono text-slate-500 font-bold uppercase block mb-1 text-left">{t.standardSheet.fixedOhItem}</label>
                <input
                  type="text"
                  placeholder={lang === "en" ? "e.g. Premises Rent / Permit" : "Contoh: Sewa Tapak / Lesen"}
                  value={newOHT.nama}
                  onChange={(e) => setNewOHT({ ...newOHT, nama: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-[16px] text-slate-900 dark:text-slate-100 outline-hidden focus:border-blue-500"
                />
              </div>

              {/* Quick Presets */}
              <div className="flex flex-wrap gap-1.5 items-center">
                <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">{t.common.quickAdd}:</span>
                {presetsOHT.map((p) => (
                  <button
                    key={p.nama}
                    type="button"
                    onClick={() => setNewOHT({
                      ...newOHT,
                      nama: p.nama,
                      stdKosMingguan: p.stdKosMingguan
                    })}
                    className="px-2.5 py-1.5 min-h-[36px] bg-slate-100 dark:bg-[#182a44] hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-xs rounded-lg transition-all font-sans cursor-pointer whitespace-nowrap active:scale-95"
                  >
                    {p.nama.split(" ")[0]}
                  </button>
                ))}
              </div>

              <div>
                <label className="text-[10px] font-mono text-slate-500 font-bold uppercase block mb-1 text-left">{t.standardSheet.weeklyCostLabel} ({config.currency || "RM"})</label>
                <DecimalNumberInput
                  min={0}
                  step="any"
                  emptyWhenZero
                  placeholder="50.00"
                  value={newOHT.stdKosMingguan}
                  onChangeValue={(val) => setNewOHT({ ...newOHT, stdKosMingguan: val })}
                  className="w-full bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono text-[16px] text-slate-900 dark:text-slate-100 tabular-nums outline-hidden"
                />
              </div>

              <button
                type="button"
                onClick={addOHT}
                className="w-full min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer active:scale-[0.98] text-sm"
              >
                <Plus className="w-4 h-4" />
                <span>{lang === "en" ? "Add Fixed Overhead" : "Tambah Kos Tetap"}</span>
              </button>
            </div>
          )}
        </div>

        {/* Anggaran Jualan, Harga Jualan & Agihan Kos Tetap: Kos Piawai & Kos Sebenar */}
        <SalesOverheadPanel
          mode="standard"
          config={config}
          unitLabel={unitLabel}
          lang={lang}
          isReadOnly={isReadOnly}
          stdVarCostPerUnit={kosBerubahSeunit}
          actVarCostPerUnit={actSummary.jumlahKosBerubahSemangkuk}
          totalOHTStd={totalOHT}
          totalOHTActual={actSummary.jumlahKosTetapMingguan}
          onUpdateSalesConfig={onUpdateSalesConfig}
        />
      </div>

      {/* Interactive Modal: Scenario Simulator */}
      <ModalPortal
        isOpen={activeToolModal === "simulator"}
        onClose={() => setActiveToolModal("none")}
        title={lang === "en" ? "Managerial What-If Scenario Simulator" : "Simulator Senario Keuntungan & Titik Pulang Modal"}
        icon={<Sliders className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
        closeAriaLabel={lang === "en" ? "Close" : "Tutup"}
      >
        <ScenarioSimulatorSheet
          config={config}
          bahanMentah={bahanMentah}
          buruhLangsung={buruhLangsung}
          overheadBerubah={overheadBerubah}
          overheadTetap={overheadTetap}
          stdSummary={stdSummary}
          actSummary={actSummary}
          systemLang={lang}
          onApplySimulation={onApplySimulation}
          onClose={() => setActiveToolModal("none")}
        />
      </ModalPortal>

      {/* Interactive Modal: Batch Quotation */}
      <ModalPortal
        isOpen={activeToolModal === "quotation"}
        onClose={() => setActiveToolModal("none")}
        title={lang === "en" ? "B2B Bulk Quotation & Tier Pricing Studio" : "Studio Sebut Harga & Skala Pesanan Pukal B2B"}
        icon={<FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
        closeAriaLabel={lang === "en" ? "Close" : "Tutup"}
      >
        <BatchQuotationSheet
          config={config}
          bahanMentah={bahanMentah}
          buruhLangsung={buruhLangsung}
          overheadBerubah={overheadBerubah}
          overheadTetap={overheadTetap}
          stdSummary={stdSummary}
          actSummary={actSummary}
          systemLang={lang}
          onClose={() => setActiveToolModal("none")}
        />
      </ModalPortal>
    </div>
  );
}
