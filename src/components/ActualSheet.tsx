/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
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
} from "../types";
import { Coins, Utensils, HardHat, Building, TrendingUp, Sparkles, Copy, Check, Lock, CheckCircle2, Plus, Trash2, Layers, DollarSign, Target, Info, ArrowUpRight, ArrowDownRight, Zap } from "lucide-react";
import {
  Language,
  getTranslation,
  getStoredLanguage,
  formatLocalizedNumber,
  formatUnitLabel,
  getLocalizedRoleDef,
} from "../utils/i18n";
import { handleInputEnterKey } from "../utils/inputNavigation";
import {
  formatCurrencyRM,
  kiraRingkasanKosStandard,
  kiraRingkasanKosSebenar,
  resolveActualBatchOutput,
  resolveActualMaterialItem,
  resolveActualLaborItem,
  resolveActualOverheadItem,
  resolveStandardMaterialBatchCost,
  resolveStandardLaborEntry,
  calculateCrewLaborCost,
  calculateMaterialCost,
  calculateLaborCost,
  decAdd,
  decSub,
  decMul,
  decDiv,
  roundToPrecision,
} from "../utils/costCalculations";
import DecimalNumberInput from "./DecimalNumberInput";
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

interface ActualSheetProps {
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
  readOnly?: boolean;
  userRole?: UserRole;
  systemLang?: Language;
}

export default function ActualSheet({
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
  readOnly = false,
  userRole = "admin",
  systemLang,
}: ActualSheetProps) {
  const lang: Language = systemLang || config.language || getStoredLanguage();
  const t = getTranslation(lang);
  const f = (val: number) => formatCurrencyRM(val, config.currency);
  const fNum = (val: number) => formatLocalizedNumber(roundToPrecision(val, 6), lang, { maximumFractionDigits: 4 });
  const unitLabel = formatUnitLabel(config.unitProduk, lang);
  const presetsBahan = lang === "en" ? presetsBahanEn : presetsBahanMs;
  const presetsBuruh = lang === "en" ? presetsBuruhEn : presetsBuruhMs;
  const presetsOHT = lang === "en" ? presetsOHTEn : presetsOHTMs;

  const roleDef = getLocalizedRoleDef(userRole, ROLE_DEFINITIONS[userRole] || ROLE_DEFINITIONS.admin, lang);
  const isReadOnly = readOnly || !roleDef.canEditDailyData;
  const [approvedStatus, setApprovedStatus] = useState<boolean>(false);

  const Q_std = Math.max(0, config.sasaranKuantitiStandard || 0);
  const Q_act = Math.max(0, config.kuantitiSebenarDijual || 0);

  const [copiedNotification, setCopiedNotification] = useState(false);

  // State to add new items easily with quick templates
  const [newBahan, setNewBahan] = useState<{
    nama: string;
    unit: string;
    entryMode: "unit_rate" | "batch_total";
    stdKuantitiPerUnit: number;
    stdHargaPerUnit: number;
    sebenarKuantitiJumlah: number;
    sebenarHargaPerUnit: number;
    sebenarBelianKuantiti: number;
    sebenarJumlahHarga: number;
  }>({
    nama: "",
    unit: "kg",
    entryMode: "unit_rate",
    stdKuantitiPerUnit: 0,
    stdHargaPerUnit: 0,
    sebenarKuantitiJumlah: 0,
    sebenarHargaPerUnit: 0,
    sebenarBelianKuantiti: 0,
    sebenarJumlahHarga: 0,
  });

  const [newBuruh, setNewBuruh] = useState<{
    nama: string;
    modKira: "jam" | "pekerja_harian";
    stdJamPerUnit: number;
    stdKadarPerJam: number;
    sebenarJamJumlah: number;
    sebenarKadarPerJam: number;
    sebenarBilanganPekerja: number;
    sebenarUpahHarian: number;
    sebenarJamSehari: number;
    sebenarBilanganHari: number;
  }>({
    nama: "",
    modKira: "jam",
    stdJamPerUnit: 0,
    stdKadarPerJam: 0,
    sebenarJamJumlah: 0,
    sebenarKadarPerJam: 0,
    sebenarBilanganPekerja: 1,
    sebenarUpahHarian: 0,
    sebenarJamSehari: 8,
    sebenarBilanganHari: 1,
  });

  const [newOHB, setNewOHB] = useState<{
    nama: string;
    kategori: OverheadCategory;
    asasAgihan: OverheadAllocationBasis;
    sebenarKosJumlah: number;
  }>({
    nama: "",
    kategori: "electricity",
    asasAgihan: "per_batch",
    sebenarKosJumlah: 0,
  });

  const [newOHT, setNewOHT] = useState({
    nama: "",
    stdKosMingguan: 0,
    sebenarKosJumlah: 0,
  });

  // Helper untuk salin anggaran standard terus ke data sebenar
  const salinStandardKeSebenar = () => {
    if (config.kuantitiPengeluaranPiawai !== undefined) {
      onUpdateSalesConfig?.({
        kuantitiPengeluaranSebenar: Math.max(0, config.kuantitiPengeluaranPiawai || 1),
      });
    }

    const updatedBahan = bahanMentah.map((item) => ({
      ...item,
      sebenarKuantitiJumlah: item.stdKuantitiPerUnit,
      sebenarHargaPerUnit: item.stdHargaPerUnit,
      ...(item.stdBelianKuantiti !== undefined ? { sebenarBelianKuantiti: item.stdBelianKuantiti } : {}),
      ...(item.stdJumlahHarga !== undefined ? { sebenarJumlahHarga: item.stdJumlahHarga } : {}),
    }));
    onUpdateBahanMentah(updatedBahan);

    const updatedBuruh = buruhLangsung.map((item) => ({
      ...item,
      sebenarJamJumlah: item.stdJamPerUnit,
      sebenarKadarPerJam: item.stdKadarPerJam,
      ...(item.stdBilanganPekerja !== undefined ? { sebenarBilanganPekerja: item.stdBilanganPekerja } : {}),
      ...(item.stdUpahHarian !== undefined ? { sebenarUpahHarian: item.stdUpahHarian } : {}),
      ...(item.stdJamSehari !== undefined ? { sebenarJamSehari: item.stdJamSehari } : {}),
      ...(item.stdBilanganHari !== undefined ? { sebenarBilanganHari: item.stdBilanganHari } : {}),
    }));
    onUpdateBuruhLangsung(updatedBuruh);

    if (onUpdateOverheadBerubah) {
      const updatedOHB = overheadBerubah.map((item) => ({
        ...item,
        sebenarKosJumlah: item.stdKosPerUnit,
      }));
      onUpdateOverheadBerubah(updatedOHB);
    }

    const updatedOHT = overheadTetap.map((item) => ({
      ...item,
      sebenarKosJumlah: item.stdKosMingguan,
    }));
    onUpdateOverheadTetap(updatedOHT);

    setCopiedNotification(true);
    setTimeout(() => setCopiedNotification(false), 3000);
  };

  // Materials updates & handlers
  const updateBahan = (index: number, field: keyof BahanMentah, value: any) => {
    const sanitized = typeof value === "number" ? Math.max(0, isNaN(value) ? 0 : value) : value;
    const updated = [...bahanMentah];
    const nextItem: BahanMentah = { ...updated[index], [field]: sanitized };

    if (
      nextItem.entryMode === "batch_total" &&
      (field === "sebenarBelianKuantiti" || field === "sebenarJumlahHarga" || field === "entryMode")
    ) {
      const qty = Math.max(0, nextItem.sebenarBelianKuantiti ?? nextItem.sebenarKuantitiJumlah ?? 0);
      const total = Math.max(
        0,
        nextItem.sebenarJumlahHarga ??
          calculateMaterialCost(qty, nextItem.sebenarUnit || nextItem.unit, nextItem.sebenarHargaPerUnit, nextItem.sebenarHargaUnit || nextItem.hargaUnit)
      );
      nextItem.sebenarBelianKuantiti = qty;
      nextItem.sebenarJumlahHarga = total;
      nextItem.sebenarKuantitiJumlah = qty;
      nextItem.sebenarHargaPerUnit = qty > 0 ? decDiv(total, qty) : 0;
    }

    updated[index] = nextItem;
    onUpdateBahanMentah(updated);
  };

  const deleteBahan = (id: string) => {
    onUpdateBahanMentah(bahanMentah.filter((item) => item.id !== id));
  };

  const addBahan = () => {
    if (!newBahan.nama) return;
    if (newBahan.entryMode === "batch_total") {
      const qty = Math.max(0, newBahan.sebenarBelianKuantiti);
      const total = Math.max(0, newBahan.sebenarJumlahHarga);
      const unitPrice = qty > 0 ? decDiv(total, qty) : 0;
      const newItem: BahanMentah = {
        id: "bm-" + Date.now(),
        nama: newBahan.nama,
        unit: newBahan.unit || "kg",
        entryMode: "batch_total",
        stdKuantitiPerUnit: qty,
        stdHargaPerUnit: unitPrice,
        stdBelianKuantiti: qty,
        stdJumlahHarga: total,
        sebenarKuantitiJumlah: qty,
        sebenarHargaPerUnit: unitPrice,
        sebenarBelianKuantiti: qty,
        sebenarJumlahHarga: total,
      };
      onUpdateBahanMentah([...bahanMentah, newItem]);
      setNewBahan({
        nama: "",
        unit: "kg",
        entryMode: "unit_rate",
        stdKuantitiPerUnit: 0,
        stdHargaPerUnit: 0,
        sebenarKuantitiJumlah: 0,
        sebenarHargaPerUnit: 0,
        sebenarBelianKuantiti: 0,
        sebenarJumlahHarga: 0,
      });
      return;
    }

    const stdPerUnit = Math.max(0, newBahan.stdKuantitiPerUnit > 0
      ? newBahan.stdKuantitiPerUnit
      : (newBahan.sebenarKuantitiJumlah > 0 ? newBahan.sebenarKuantitiJumlah : 1));
    const stdPrice = Math.max(0, newBahan.stdHargaPerUnit > 0
      ? newBahan.stdHargaPerUnit
      : newBahan.sebenarHargaPerUnit);

    const newItem: BahanMentah = {
      id: "bm-" + Date.now(),
      nama: newBahan.nama,
      unit: newBahan.unit || "kg",
      entryMode: "unit_rate",
      stdKuantitiPerUnit: stdPerUnit,
      stdHargaPerUnit: stdPrice,
      sebenarKuantitiJumlah: Math.max(0, newBahan.sebenarKuantitiJumlah > 0 ? newBahan.sebenarKuantitiJumlah : stdPerUnit),
      sebenarHargaPerUnit: Math.max(0, newBahan.sebenarHargaPerUnit > 0 ? newBahan.sebenarHargaPerUnit : stdPrice),
    };
    onUpdateBahanMentah([...bahanMentah, newItem]);
    setNewBahan({
      nama: "",
      unit: "kg",
      entryMode: "unit_rate",
      stdKuantitiPerUnit: 0,
      stdHargaPerUnit: 0,
      sebenarKuantitiJumlah: 0,
      sebenarHargaPerUnit: 0,
      sebenarBelianKuantiti: 0,
      sebenarJumlahHarga: 0,
    });
  };

  // Labor updates & handlers
  const updateBuruh = (index: number, field: keyof BuruhLangsung, value: any) => {
    const sanitized = typeof value === "number" ? Math.max(0, isNaN(value) ? 0 : value) : value;
    const updated = [...buruhLangsung];
    const nextItem: BuruhLangsung = { ...updated[index], [field]: sanitized };

    if (
      nextItem.modKira === "pekerja_harian" &&
      (field === "sebenarBilanganPekerja" ||
        field === "sebenarUpahHarian" ||
        field === "sebenarJamSehari" ||
        field === "sebenarBilanganHari" ||
        field === "modKira")
    ) {
      const crew = calculateCrewLaborCost(
        nextItem.sebenarBilanganPekerja ?? nextItem.stdBilanganPekerja ?? 1,
        nextItem.sebenarUpahHarian ?? nextItem.stdUpahHarian ?? 0,
        nextItem.sebenarJamSehari ?? nextItem.stdJamSehari ?? 8,
        nextItem.sebenarBilanganHari ?? nextItem.stdBilanganHari ?? 1
      );
      nextItem.sebenarBilanganPekerja = crew.workers;
      nextItem.sebenarUpahHarian = crew.dailyWage;
      nextItem.sebenarJamSehari = crew.hoursPerDay;
      nextItem.sebenarBilanganHari = crew.workingDays;
      nextItem.sebenarJamJumlah = crew.totalHours;
      nextItem.sebenarKadarPerJam = crew.effectiveHourlyRate;
    }

    updated[index] = nextItem;
    onUpdateBuruhLangsung(updated);
  };

  const deleteBuruh = (id: string) => {
    onUpdateBuruhLangsung(buruhLangsung.filter((item) => item.id !== id));
  };

  const addBuruh = () => {
    if (!newBuruh.nama) return;
    if (newBuruh.modKira === "pekerja_harian") {
      const crew = calculateCrewLaborCost(
        newBuruh.sebenarBilanganPekerja,
        newBuruh.sebenarUpahHarian,
        newBuruh.sebenarJamSehari,
        newBuruh.sebenarBilanganHari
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
        sebenarJamJumlah: crew.totalHours,
        sebenarKadarPerJam: crew.effectiveHourlyRate,
        sebenarBilanganPekerja: crew.workers,
        sebenarUpahHarian: crew.dailyWage,
        sebenarJamSehari: crew.hoursPerDay,
        sebenarBilanganHari: crew.workingDays,
      };
      onUpdateBuruhLangsung([...buruhLangsung, newItem]);
      setNewBuruh({
        nama: "",
        modKira: "jam",
        stdJamPerUnit: 0,
        stdKadarPerJam: 0,
        sebenarJamJumlah: 0,
        sebenarKadarPerJam: 0,
        sebenarBilanganPekerja: 1,
        sebenarUpahHarian: 0,
        sebenarJamSehari: 8,
        sebenarBilanganHari: 1,
      });
      return;
    }

    const stdJam = Math.max(0, newBuruh.stdJamPerUnit > 0
      ? newBuruh.stdJamPerUnit
      : (newBuruh.sebenarJamJumlah > 0 ? newBuruh.sebenarJamJumlah : 1));
    const stdRate = Math.max(0, newBuruh.stdKadarPerJam > 0
      ? newBuruh.stdKadarPerJam
      : newBuruh.sebenarKadarPerJam);

    const newItem: BuruhLangsung = {
      id: "bl-" + Date.now(),
      nama: newBuruh.nama,
      modKira: "jam",
      stdJamPerUnit: stdJam,
      stdKadarPerJam: stdRate,
      sebenarJamJumlah: Math.max(0, newBuruh.sebenarJamJumlah > 0 ? newBuruh.sebenarJamJumlah : stdJam),
      sebenarKadarPerJam: Math.max(0, newBuruh.sebenarKadarPerJam > 0 ? newBuruh.sebenarKadarPerJam : stdRate),
    };
    onUpdateBuruhLangsung([...buruhLangsung, newItem]);
    setNewBuruh({
      nama: "",
      modKira: "jam",
      stdJamPerUnit: 0,
      stdKadarPerJam: 0,
      sebenarJamJumlah: 0,
      sebenarKadarPerJam: 0,
      sebenarBilanganPekerja: 1,
      sebenarUpahHarian: 0,
      sebenarJamSehari: 8,
      sebenarBilanganHari: 1,
    });
  };

  // Actual Manufacturing Overhead (MOH) updates & handlers
  const updateOHB = (index: number, field: keyof OverheadBerubah, value: any) => {
    if (!onUpdateOverheadBerubah) return;
    const sanitized = typeof value === "number" ? Math.max(0, isNaN(value) ? 0 : value) : value;
    const updated = [...overheadBerubah];
    updated[index] = { ...updated[index], [field]: sanitized };
    onUpdateOverheadBerubah(updated);
  };

  const deleteOHB = (id: string) => {
    if (!onUpdateOverheadBerubah) return;
    onUpdateOverheadBerubah(overheadBerubah.filter((item) => item.id !== id));
  };

  const addOHB = () => {
    if (!onUpdateOverheadBerubah || !newOHB.nama) return;
    const newItem: OverheadBerubah = {
      id: "ob-" + Date.now(),
      nama: newOHB.nama,
      kategori: newOHB.kategori,
      asasAgihan: newOHB.asasAgihan,
      pengelasan: "manufacturing",
      stdKosPerUnit: Math.max(0, newOHB.sebenarKosJumlah),
      sebenarKosJumlah: Math.max(0, newOHB.sebenarKosJumlah),
    };
    onUpdateOverheadBerubah([...overheadBerubah, newItem]);
    setNewOHB({ nama: "", kategori: "electricity", asasAgihan: "per_batch", sebenarKosJumlah: 0 });
  };

  // Fixed Overhead updates & handlers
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
    const stdWeekly = Math.max(0, newOHT.stdKosMingguan > 0
      ? newOHT.stdKosMingguan
      : newOHT.sebenarKosJumlah);

    const newItem: OverheadTetap = {
      id: "ot-" + Date.now(),
      nama: newOHT.nama,
      stdKosMingguan: stdWeekly,
      sebenarKosJumlah: Math.max(0, newOHT.sebenarKosJumlah > 0 ? newOHT.sebenarKosJumlah : stdWeekly),
    };
    onUpdateOverheadTetap([...overheadTetap, newItem]);
    setNewOHT({ nama: "", stdKosMingguan: 0, sebenarKosJumlah: 0 });
  };

  // Single Source of Truth from Costing Engine
  const stdSummary = kiraRingkasanKosStandard(config, bahanMentah, buruhLangsung, overheadBerubah, overheadTetap);
  const actSummary = kiraRingkasanKosSebenar(config, bahanMentah, buruhLangsung, overheadBerubah, overheadTetap);

  const batchQtyStd = stdSummary.kuantitiKelompok;
  const { batchQtyAct, hasExplicitActualBatch } = resolveActualBatchOutput(config);
  const batchUnit = formatUnitLabel(config.unitPengeluaran || config.unitProduk, lang);

  const totalActHoursBatch = buruhLangsung.reduce(
    (sum, item) => decAdd(sum, resolveActualLaborItem(item, batchQtyStd, batchQtyAct, Q_act, hasExplicitActualBatch).batchHours),
    0
  );

  const totalBahanActual = actSummary.kosBahanKelompok;
  const totalBuruhActual = actSummary.kosBuruhKelompok;
  const totalOHBActual = actSummary.kosOverheadBerubahKelompok;
  const totalOHTActual = actSummary.jumlahKosTetapMingguan;
  const actualFixedPerUnit = Q_act > 0 ? decDiv(totalOHTActual, Q_act) : 0;

  const totalProductionCostActual = actSummary.jumlahKosPengeluaranKelompok;
  const actualVariableCostPerBowl = actSummary.jumlahKosBerubahSemangkuk;
  const actualCostPerUnit = decAdd(actualVariableCostPerBowl, actualFixedPerUnit);
  const totalVariableActual = decAdd(totalBahanActual, totalBuruhActual, totalOHBActual);

  const totalOHTStd = stdSummary.jumlahKosTetapMingguan;
  const stdFixedPerUnit = Q_std > 0 ? decDiv(totalOHTStd, Q_std) : 0;
  const stdCostPerUnit = stdSummary.kosPenuhSeunit;

  const actualBahanPerUnit = actSummary.bahanMentahSemangkuk;
  const stdBahanPerUnit = stdSummary.bahanMentahSemangkuk;
  const actualBuruhPerUnit = actSummary.buruhLangsungSemangkuk;
  const stdBuruhPerUnit = stdSummary.buruhLangsungSemangkuk;
  const actualOHBPerUnit = actSummary.overheadBerubahSemangkuk;
  const stdOHBPerUnit = stdSummary.overheadBerubahSemangkuk;
  const stdVarCostPerUnit = stdSummary.jumlahKosBerubahSemangkuk;
  const costDiff = decSub(actualVariableCostPerBowl, stdVarCostPerUnit);

  const salesQtyDiff = decSub(Q_act, Q_std);
  const fixedPerUnitDiff = (Q_act > 0 && Q_std > 0) ? decSub(actualFixedPerUnit, stdFixedPerUnit) : 0;
  const isFixedPerUnitFavorable = fixedPerUnitDiff <= 0.00001;

  const scaledStdCost = decMul(stdCostPerUnit, batchQtyAct);
  const batchVariance = decSub(totalProductionCostActual, scaledStdCost);
  const isCostFavorable = batchVariance <= 0.00001;

  const hargaJualanSebenar = Math.max(0, config.hargaJualanSebenar || 0);
  const actualRevenue = actSummary.jumlahHasilMingguan;
  const actualContributionMargin = decSub(actualRevenue, actSummary.jumlahKosBerubahMingguan);
  const actualNetProfit = actSummary.untungBersihMingguan;
  const actualMarginSeunit = decSub(hargaJualanSebenar, actualVariableCostPerBowl);
  const actualNetProfitPerUnit = decSub(hargaJualanSebenar, actualCostPerUnit);
  const actualMarginPercent = hargaJualanSebenar > 0 ? roundToPrecision(decMul(decDiv(actualMarginSeunit, hargaJualanSebenar), 100), 4) : 0;
  const actualNetMarginPercent = hargaJualanSebenar > 0 ? roundToPrecision(decMul(decDiv(actualNetProfitPerUnit, hargaJualanSebenar), 100), 4) : 0;

  return (
    <div className="space-y-6 sm:space-y-8 animate-fadeIn">
      {/* RBAC Access Notice Banner */}
      {isReadOnly && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-amber-900 text-xs">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>{lang === "en" ? `View-Only Mode (Role: ${roleDef.title})` : `Mod Lihat Sahaja (Akses Jawatan: ${roleDef.title})`}</strong> — {lang === "en" ? "Daily editing permissions are restricted by organization access rules." : "Hak akses edit data harian dikunci mengikut Matriks Hak Akses Organisasi."}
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
                : (lang === "en" ? "Verify & Approve Staff Data" : "Sahkan & Semak Data Staf")}
            </button>
          )}
        </div>
      )}

      {/* 1. MAKLUMAT PRODUK & RINGKASAN KOS SEBENAR (EXECUTIVE ACTUAL DASHBOARD) */}
      <div className="bg-white rounded-3xl p-5 sm:p-7 border border-slate-200/80 shadow-xs space-y-6">
        
        {/* Tajuk & Tag Produk */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-mono font-bold tracking-wider text-emerald-800 uppercase flex items-center gap-1.5 bg-emerald-50 px-2.5 py-0.5 rounded-md border border-emerald-100">
                <Target className="w-3.5 h-3.5 text-emerald-700" />
                {lang === "en" ? "Actual Incurred Performance" : "Prestasi & Kos Sebenar Direkodkan"}
              </span>
              <span className="text-slate-300">·</span>
              <span className="text-xs font-bold text-slate-700">
                {config.namaSyarikat || t.app.defaultCompany}
              </span>
            </div>
            <h2 className="screen-title text-slate-900 tracking-tight flex items-center gap-2.5">
              <TrendingUp className="w-7 h-7 text-emerald-600 shrink-0" />
              <span>{t.actualSheet.title}</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 leading-relaxed max-w-3xl">
              {lang === "en" 
                ? `Actual expenditures incurred for raw materials, direct labour, and overhead for ${config.namaProduk} based on actual sales of ${fNum(Q_act)} ${unitLabel}.` 
                : `Kos perbelanjaan sebenar bagi bahan langsung, buruh langsung, serta overhed untuk ${config.namaProduk} berdasarkan jualan sebenar sebanyak ${fNum(Q_act)} ${unitLabel}.`}
            </p>
          </div>

          {/* Kad Maklumat Produk Terpilih */}
          <div className="p-3.5 sm:p-4 bg-slate-50 rounded-2xl border border-slate-200/80 shrink-0 space-y-1.5">
            <span className="text-[10px] font-mono text-slate-400 font-bold uppercase tracking-wider block">
              {lang === "en" ? "ACTUAL REALIZED SALES" : "JUALAN SEBENAR DITERIMA"}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-base sm:text-lg font-display font-extrabold text-slate-900">
                {config.namaProduk}
              </span>
              <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-md text-[11px] font-bold font-mono">
                {unitLabel}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-600 font-mono pt-2 border-t border-slate-200/60">
              <div className="sm:col-span-2 flex items-center justify-between gap-2 text-xs text-slate-600">
                <span>{lang === "en" ? "Actual units sold:" : "Jumlah dijual:"}</span>
                <strong className="text-slate-900">{fNum(Q_act)} {unitLabel}</strong>
              </div>
              <label htmlFor="act-batch-output-input" className="flex flex-col gap-1">
                <span className="text-[11px] font-sans font-semibold text-slate-600">
                  {lang === "en" ? "Batch Output" : "Keluaran Kelompok"}
                </span>
                <span className="inline-flex items-center justify-between gap-1.5 bg-white border border-emerald-300 focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-500/20 rounded-xl px-3 py-2 min-h-[44px] sm:min-h-[38px]">
                  <DecimalNumberInput
                    id="act-batch-output-input"
                    min={0}
                    step="any"
                    disabled={isReadOnly}
                    placeholder={String(batchQtyStd)}
                    value={batchQtyAct}
                    onChangeValue={(val) => onUpdateSalesConfig?.({ kuantitiPengeluaranSebenar: val })}
                    onKeyDown={(e) => handleInputEnterKey(e)}
                    className="w-full min-w-[64px] bg-transparent font-mono font-bold text-emerald-700 text-sm text-right outline-hidden tabular-nums"
                  />
                  <span className="text-[11px] text-slate-500 shrink-0">{batchUnit}</span>
                </span>
              </label>
              <label htmlFor="act-selling-price-input" className="flex flex-col gap-1 scroll-mt-28">
                <span className="text-[11px] font-sans font-semibold text-slate-600 dark:text-slate-300">
                  {lang === "en" ? "Actual Selling Price" : "Harga Jualan Sebenar"}
                </span>
                <span className="inline-flex items-center justify-between gap-1.5 bg-white dark:bg-[#0f1c30] border border-emerald-300 dark:border-emerald-700 focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-500/20 rounded-xl px-3 py-2 min-h-[44px] sm:min-h-[38px]">
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400 shrink-0">{config.currency || "RM"}</span>
                  <DecimalNumberInput
                    id="act-selling-price-input"
                    min={0}
                    step="any"
                    fixedDecimals={2}
                    disabled={isReadOnly}
                    placeholder="7.00"
                    value={hargaJualanSebenar}
                    onChangeValue={(val) => onUpdateSalesConfig?.({ hargaJualanSebenar: val })}
                    onKeyDown={(e) => handleInputEnterKey(e)}
                    className="scroll-mt-28 w-full min-w-[72px] bg-transparent font-mono font-bold text-emerald-700 dark:text-emerald-300 text-sm text-right outline-hidden tabular-nums"
                  />
                </span>
              </label>
            </div>
          </div>
        </div>

        {/* 2. RINGKASAN PECAHAN KOS SEUNIT SEBENAR (ACTUAL COST WATERFALL) */}
        <div>
          <span className="text-[11px] font-mono font-bold text-slate-400 uppercase tracking-wider block mb-3">
            {lang === "en" ? "ACTUAL UNIT COST BREAKDOWN & STANDARD VARIANCE" : "PECAHAN KOS SEUNIT SEBENAR & VARIANS PIAWAI"}
          </span>
          {(() => {
            const getStatusBadge = (actualVal: number, stdVal: number) => {
              const diff = actualVal - stdVal;
              if (Math.abs(diff) <= 0.00001) {
                return {
                  text: lang === "en" ? "Same" : "Sama",
                  className: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700",
                };
              }
              if (diff < 0) {
                return {
                  text: lang === "en" ? "Lower cost" : "Lebih jimat",
                  className: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
                };
              }
              return {
                text: lang === "en" ? "Higher cost" : "Lebih mahal",
                className: "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800",
              };
            };
            const bahanStatus = getStatusBadge(actualBahanPerUnit, stdBahanPerUnit);
            const buruhStatus = getStatusBadge(actualBuruhPerUnit, stdBuruhPerUnit);
            const totalStatus = getStatusBadge(actualVariableCostPerBowl, stdVarCostPerUnit);
            const unitMargin = hargaJualanSebenar - actualVariableCostPerBowl;

            return (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                  {/* 1. Bahan Mentah Sebenar Seunit */}
                  <div className="p-4 rounded-2xl bg-slate-50/80 dark:bg-[#0f1c30] border border-slate-200/70 dark:border-slate-700/80 space-y-1 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono">
                      <span className="font-semibold">{lang === "en" ? "1. Actual Materials" : "1. Bahan Langsung Sebenar"}</span>
                      <Utensils className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                    </div>
                    <div className="my-1">
                      <span className="text-xl sm:text-2xl font-display font-extrabold text-slate-900 dark:text-white font-mono tabular-nums">
                        {f(actualBahanPerUnit)}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 font-sans block mt-0.5">/ {unitLabel}</span>
                    </div>
                    <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/60 text-[10px] text-slate-500 dark:text-slate-400 font-mono flex flex-wrap items-center justify-between gap-1.5">
                      <span>{t.actualSheet.totalLabel} {f(totalBahanActual)}</span>
                      <div className="flex items-center gap-1.5">
                        <span className={actualBahanPerUnit <= stdBahanPerUnit ? "text-emerald-700 dark:text-emerald-400 font-bold" : "text-rose-700 dark:text-rose-400 font-bold"}>
                          {t.actualSheet.stdLabel} {f(stdBahanPerUnit)}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded border font-sans font-semibold text-[10px] whitespace-nowrap ${bahanStatus.className}`}>
                          {bahanStatus.text}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 2. Buruh Langsung Sebenar Seunit */}
                  <div className="p-4 rounded-2xl bg-slate-50/80 dark:bg-[#0f1c30] border border-slate-200/70 dark:border-slate-700/80 space-y-1 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono">
                      <span className="font-semibold">{lang === "en" ? "2. Actual Labour" : "2. Buruh Sebenar"}</span>
                      <HardHat className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    </div>
                    <div className="my-1">
                      <span className="text-xl sm:text-2xl font-display font-extrabold text-slate-900 dark:text-white font-mono tabular-nums">
                        {f(actualBuruhPerUnit)}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 font-sans block mt-0.5">/ {unitLabel}</span>
                    </div>
                    <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/60 text-[10px] text-slate-500 dark:text-slate-400 font-mono flex flex-wrap items-center justify-between gap-1.5">
                      <span>{t.actualSheet.totalLabel} {f(totalBuruhActual)}</span>
                      <div className="flex items-center gap-1.5">
                        <span className={actualBuruhPerUnit <= stdBuruhPerUnit ? "text-emerald-700 dark:text-emerald-400 font-bold" : "text-rose-700 dark:text-rose-400 font-bold"}>
                          {t.actualSheet.stdLabel} {f(stdBuruhPerUnit)}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded border font-sans font-semibold text-[10px] whitespace-nowrap ${buruhStatus.className}`}>
                          {buruhStatus.text}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Jumlah Kos Berubah Sebenar Seunit */}
                  <div className="p-4 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-800/70 space-y-1 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-xs text-emerald-800 dark:text-emerald-300 font-mono">
                      <span className="font-bold">{lang === "en" ? "Actual Unit Cost" : "Kos Seunit Sebenar"}</span>
                      <Layers className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    </div>
                    <div className="my-1">
                      <span className="text-xl sm:text-2xl font-display font-extrabold text-emerald-800 dark:text-emerald-300 font-mono tabular-nums">
                        {f(actualVariableCostPerBowl)}
                      </span>
                      <span className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80 font-sans block mt-0.5 font-medium">
                        / {unitLabel} {totalOHBActual > 0 ? `(+ ${lang === "en" ? "Manufacturing Overhead" : "Overhed Pengeluaran"} ${f(actualOHBPerUnit)})` : ""}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-emerald-200/60 dark:border-emerald-800/60 text-[10px] font-mono flex flex-wrap justify-between items-center gap-1.5">
                      <span className="text-slate-500 dark:text-slate-400">{t.actualSheet.vsStd} {f(stdVarCostPerUnit)}</span>
                      <div className="flex items-center gap-1.5">
                        <span className={`font-bold flex items-center gap-0.5 ${Math.abs(costDiff) <= 0.00001 ? 'text-slate-600 dark:text-slate-300' : costDiff <= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                          {Math.abs(costDiff) <= 0.00001 ? '' : costDiff < 0 ? '-' : '+'}{f(Math.abs(costDiff))}
                          {Math.abs(costDiff) <= 0.00001 ? null : costDiff < 0 ? <ArrowDownRight className="w-3 h-3" /> : <ArrowUpRight className="w-3 h-3" />}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded border font-sans font-semibold text-[10px] whitespace-nowrap ${totalStatus.className}`}>
                          {totalStatus.text}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 1 ayat ringkas kiraan automatik dalam bahasa harian */}
                <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0f1c30] border border-slate-200/80 dark:border-slate-700/80 text-xs sm:text-[13px] text-slate-700 dark:text-slate-200 leading-relaxed">
                  {Q_act <= 0 ? (
                    <span>
                      {lang === "en"
                        ? "Quick summary: Enter actual units sold to see your real cost balance and profit per unit."
                        : "Ringkasan mudah: Masukkan jumlah jualan sebenar untuk melihat baki wang sebenar bagi setiap unit."}
                    </span>
                  ) : hargaJualanSebenar <= 0 ? (
                    <span>
                      {lang === "en"
                        ? "Quick summary: Enter an Actual Selling Price above to see how much balance remains after actual variable costs (materials, labour & variable overhead)."
                        : "Ringkasan mudah: Masukkan Harga Jualan Sebenar di atas untuk melihat baki wang selepas menolak kos berubah sebenar (bahan, buruh & overhed berubah)."}
                    </span>
                  ) : actualVariableCostPerBowl <= 0 ? (
                    <span>
                      {lang === "en"
                        ? `Quick summary: Current actual selling price is ${f(hargaJualanSebenar)} per ${unitLabel}. Record actual materials, labour, and variable overhead below to see the true cost balance.`
                        : `Ringkasan mudah: Harga jualan sebenar ialah ${f(hargaJualanSebenar)} bagi setiap ${unitLabel}. Rekod kos bahan, buruh, dan overhed berubah sebenar di bawah untuk mengira baki bersih.`}
                    </span>
                  ) : hargaJualanSebenar >= actualVariableCostPerBowl ? (
                    <span>
                      {lang === "en"
                        ? `Quick summary: Out of the ${f(hargaJualanSebenar)} actual selling price per ${unitLabel}, ${f(actualVariableCostPerBowl)} covers actual variable costs (${totalOHBActual > 0 ? "materials, labour & variable overhead" : "materials & labour"}), leaving ${f(unitMargin)} toward fixed costs and profit.`
                        : `Ringkasan mudah: Daripada harga jualan sebenar ${f(hargaJualanSebenar)} bagi setiap ${unitLabel}, ${f(actualVariableCostPerBowl)} digunakan untuk kos berubah sebenar (${totalOHBActual > 0 ? "bahan, buruh & overhed berubah" : "bahan & buruh"}), meninggalkan baki ${f(unitMargin)} untuk menampung kos tetap dan untung.`}
                    </span>
                  ) : (
                    <span className="text-rose-700 font-medium">
                      {lang === "en"
                        ? `Quick summary: Actual variable cost (${f(actualVariableCostPerBowl)}) exceeds the ${f(hargaJualanSebenar)} selling price per ${unitLabel} by ${f(Math.abs(unitMargin))} before fixed costs.`
                        : `Ringkasan mudah: Kos berubah sebenar (${f(actualVariableCostPerBowl)}) melebihi harga jualan ${f(hargaJualanSebenar)} bagi setiap ${unitLabel}, iaitu kekurangan ${f(Math.abs(unitMargin))} sebelum menolak kos tetap.`}
                    </span>
                  )}
                </div>
              </>
            );
          })()}
        </div>

        {/* 3. JALUR PRESTASI KEWANGAN SEBENAR (FINANCIAL REVENUE & ACTUAL NET PROFIT) */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 rounded-2xl text-white grid grid-cols-2 lg:grid-cols-4 gap-4 shadow-sm">
          <div>
            <span className="text-[10px] font-mono text-emerald-300 block uppercase font-bold tracking-wider">
              {lang === "en" ? "Actual Revenue" : "Jumlah Hasil Sebenar"}
            </span>
            <span className="text-lg sm:text-xl font-display font-bold font-mono text-white tabular-nums">
              {f(actualRevenue)}
            </span>
            <span className="text-[10px] text-slate-300 block font-mono">
              {fNum(Q_act)} × {f(config.hargaJualanSebenar)}
            </span>
          </div>

          <div className="border-l border-white/15 pl-4">
            <span className="text-[10px] font-mono text-emerald-300 block uppercase font-bold tracking-wider">
              {lang === "en" ? "Total Contribution Margin" : "Jumlah Margin Sumbangan"}
            </span>
            <span className="text-lg sm:text-xl font-display font-bold font-mono text-emerald-300 tabular-nums">
              {f(actualContributionMargin)}
            </span>
            <span className="text-[10px] text-emerald-200/80 block font-mono font-bold">
              {actualMarginPercent.toFixed(1)}% margin
            </span>
          </div>

          <div className="border-l border-white/15 pl-4">
            <span className="text-[10px] font-mono text-sky-200 block uppercase font-bold tracking-wider">
              {lang === "en" ? "Actual Fixed Costs" : "Kos Tetap Sebenar"}
            </span>
            <span className="text-lg sm:text-xl font-display font-bold font-mono text-white tabular-nums">
              {f(totalOHTActual)}
            </span>
            <span className="text-[10px] text-slate-300 block font-mono">
              {lang === "en" ? "Unit burden:" : "Beban seunit:"} {f(actualFixedPerUnit)}
            </span>
          </div>

          <div className="border-l border-white/15 pl-4">
            <span className="text-[10px] font-mono text-amber-300 block uppercase font-bold tracking-wider">
              {lang === "en" ? "Actual Net Profit" : "Untung Bersih Sebenar"}
            </span>
            <span className={`text-lg sm:text-xl font-display font-bold font-mono tabular-nums ${actualNetProfit >= 0 ? 'text-amber-300' : 'text-rose-300'}`}>
              {f(actualNetProfit)}
            </span>
            <span className="text-[10px] text-slate-300 block">
              {lang === "en" ? "Net weekly realized" : "Untung bersih mingguan"}
            </span>
          </div>
        </div>

      </div>

      {/* Quick Setup / Smooth Onboarding Banner */}
      <div className="bg-emerald-600/5 border border-emerald-600/15 rounded-2xl p-5 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-2xs">
        <div className="flex items-start gap-3">
          <div className="p-2 bg-emerald-600/10 rounded-lg text-emerald-600 shrink-0 mt-0.5">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h4 className="font-bold text-slate-800 text-sm">
              {lang === "en" ? "Quick 1-Click Actual Data Fill" : "Kemudahan Mengisi Data Sebenar (1-Click)"}
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === "en"
                ? `Click this button to automatically populate actual fields based on standard targets (for ${Q_act} ${unitLabel} sold). Then simply adjust whatever differed this week!`
                : `Klik butang di sebelah untuk mengisi semua lajur sebenar secara automatik berasaskan sasaran piawai anda (mengikut jualan ${Q_act} ${unitLabel}). Selepas itu, anda cuma perlu selaraskan apa yang berbeza sahaja untuk minggu ini. Amat jimat masa!`}
            </p>
          </div>
        </div>
        <button
          onClick={salinStandardKeSebenar}
          className="flex items-center gap-1.5 px-4.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer whitespace-nowrap active:scale-95"
        >
          {copiedNotification ? (
            <>
              <Check className="w-4 h-4 animate-ping" /> {lang === "en" ? "Successfully Copied!" : "Berjaya Disalin!"}
            </>
          ) : (
            <>
              <Copy className="w-4 h-4" /> {t.actualSheet.copyFromStd}
            </>
          )}
        </button>
      </div>

      {/* SECTION 1: BAHAN MENTAH LANGSUNG SEBENAR */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
          <h3 className="font-display font-bold text-slate-800 flex items-center gap-2">
            <Utensils className="w-5 h-5 text-emerald-600" />
            {t.actualSheet.materialTitle}
          </h3>
          <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 rounded-full font-mono font-bold text-xs">
            {t.common.total}: {f(totalBahanActual)}
          </span>
        </div>

        {/* Desktop Table View (>= 640px) */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[950px]">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-mono text-slate-400 uppercase bg-slate-50/20">
                <th className="py-3 px-5 font-semibold min-w-[280px]">{t.actualSheet.matName}</th>
                <th className="py-3 px-4 font-semibold w-24">{t.common.unit}</th>
                <th className="py-3 px-4 font-semibold w-40 text-right">{lang === "en" ? "Std Quantity" : "Kuantiti Piawai"}</th>
                <th className="py-3 px-4 font-semibold w-44 text-right">{t.actualSheet.actualQty}</th>
                <th className="py-3 px-4 font-semibold w-44 text-right">{t.actualSheet.actualPrice} ({config.currency})</th>
                <th className="py-3 px-4 font-semibold w-36 text-right">{t.actualSheet.actualTotal}</th>
                <th className="py-3 px-4 text-center w-16">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bahanMentah.map((item, index) => {
                const isBatchPurchase = item.entryMode === "batch_total";
                const stdMat = resolveStandardMaterialBatchCost(item);
                const actMat = resolveActualMaterialItem(item, batchQtyStd, batchQtyAct, Q_act, hasExplicitActualBatch);
                const stdPerUnitQty = batchQtyStd > 0 ? decDiv(stdMat.batchQtyUsed, batchQtyStd) : stdMat.batchQtyUsed;
                const actPerUnitQty = batchQtyAct > 0 ? decDiv(actMat.batchQtyInStdUnit, batchQtyAct) : actMat.batchQtyInStdUnit;
                const stdAllowedDisplay = batchQtyStd > 1 || batchQtyAct > 1 ? stdMat.batchQtyUsed : stdPerUnitQty * Q_act;

                // Live variance analysis
                const qtyDiff = decSub(actPerUnitQty, stdPerUnitQty);
                const qtyPercentDiff = stdPerUnitQty > 0 ? (qtyDiff / stdPerUnitQty) * 100 : 0;
                const priceDiff = decSub(actMat.unitPriceActual, stdMat.unitPrice);

                return (
                  <tr key={item.id} className="text-sm hover:bg-slate-50/40 transition-colors">
                    <td className="py-3.5 px-5 font-medium text-slate-800 space-y-1">
                      <input
                        type="text"
                        value={item.nama}
                        disabled={isReadOnly}
                        onChange={(e) => updateBahan(index, "nama", e.target.value)}
                        onKeyDown={(e) => handleInputEnterKey(e)}
                        className="w-full min-w-[240px] bg-transparent border-b border-transparent focus:border-emerald-500 font-medium text-slate-800 outline-hidden focus:px-1 py-0.5 text-sm"
                      />
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => updateBahan(index, "entryMode", isBatchPurchase ? "unit_rate" : "batch_total")}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold border cursor-pointer ${
                            isBatchPurchase
                              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                              : "bg-slate-100 text-slate-600 border-slate-200"
                          }`}
                        >
                          {isBatchPurchase
                            ? (lang === "en" ? "Batch Purchase" : "Belian Pukal")
                            : (lang === "en" ? "Unit Rate" : "Kadar Seunit")}
                        </button>
                        {isBatchPurchase && (
                          <span className="text-[10px] font-mono text-emerald-700">
                            {f(actMat.unitPriceActual)}/{item.unit} · {f(actMat.perUnitCost)}/{batchUnit}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-600">
                      <input
                        type="text"
                        value={item.unit}
                        disabled={isReadOnly}
                        onChange={(e) => updateBahan(index, "unit", e.target.value)}
                        onKeyDown={(e) => handleInputEnterKey(e)}
                        className="w-full bg-transparent border-b border-transparent focus:border-emerald-500 font-mono text-slate-600 outline-hidden focus:px-1 py-0.5 text-sm"
                      />
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-700 text-xs text-right">
                      <span className="font-semibold text-slate-800 tabular-nums">{fNum(stdMat.batchQtyUsed)} {item.unit}</span>
                      {(batchQtyStd > 1 || Q_act > 1) && (
                        <span className="block text-[10px] text-slate-400 font-normal tabular-nums">
                          {batchQtyStd > 1
                            ? `${fNum(stdPerUnitQty)} ${item.unit}/${batchUnit}`
                            : `${lang === "en" ? "Total:" : "Jumlah:"} ${fNum(stdAllowedDisplay)} ${item.unit}`}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-col gap-1 max-w-[150px] ml-auto">
                        <div className="flex items-center gap-1.5">
                          <DecimalNumberInput
                            min={0}
                            step="any"
                            emptyWhenZero
                            disabled={isReadOnly}
                            value={isBatchPurchase ? (item.sebenarBelianKuantiti ?? item.sebenarKuantitiJumlah) : item.sebenarKuantitiJumlah}
                            onChangeValue={(val) =>
                              updateBahan(index, isBatchPurchase ? "sebenarBelianKuantiti" : "sebenarKuantitiJumlah", val)
                            }
                            onKeyDown={(e) => handleInputEnterKey(e)}
                            className="w-full bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 rounded-lg px-2.5 py-1.5 font-mono font-semibold text-slate-800 text-xs transition-all outline-hidden focus:ring-2 focus:ring-emerald-500/10 text-right tabular-nums"
                          />
                          <span className="text-slate-400 text-xs font-mono">{item.unit}</span>
                        </div>
                        {/* Live variance tag */}
                        <div className="flex items-center justify-between text-[9px] px-1 font-mono">
                          <span className="text-slate-400">{t.actualSheet.stdLabel} {fNum(stdPerUnitQty)}/{batchUnit}</span>
                          {qtyDiff > 0.00001 ? (
                            <span className="text-rose-600 font-bold whitespace-nowrap">+{qtyPercentDiff.toFixed(0)}%</span>
                          ) : qtyDiff < -0.00001 ? (
                            <span className="text-emerald-600 font-bold whitespace-nowrap">-{Math.abs(qtyPercentDiff).toFixed(0)}%</span>
                          ) : (
                            <span className="text-slate-400">{lang === "en" ? "Equal" : "Sama"}</span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-col gap-1 max-w-[150px] ml-auto">
                        <div className="relative">
                          <span className="absolute inset-y-0 left-0 flex items-center pl-2.5 text-slate-400 font-mono text-xs">{config.currency}</span>
                          <DecimalNumberInput
                            min={0}
                            step="any"
                            fixedDecimals={2}
                            emptyWhenZero
                            disabled={isReadOnly}
                            value={isBatchPurchase ? (item.sebenarJumlahHarga ?? actMat.batchCost) : item.sebenarHargaPerUnit}
                            onChangeValue={(val) =>
                              updateBahan(index, isBatchPurchase ? "sebenarJumlahHarga" : "sebenarHargaPerUnit", val)
                            }
                            onKeyDown={(e) => handleInputEnterKey(e)}
                            className="w-full pl-8 pr-2 py-1.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 rounded-lg font-mono font-semibold text-slate-800 text-xs transition-all outline-hidden focus:ring-2 focus:ring-emerald-500/10 text-right tabular-nums"
                          />
                        </div>
                        <div className="flex items-center justify-between text-[9px] px-1 font-mono">
                          <span className="text-slate-400 whitespace-nowrap">
                            {isBatchPurchase ? (lang === "en" ? "Total paid" : "Jumlah belian") : `${t.actualSheet.stdLabel} ${f(stdMat.unitPrice)}`}
                          </span>
                          {priceDiff > 0.00001 ? (
                            <span className="text-rose-600 font-bold whitespace-nowrap">+{f(priceDiff)}</span>
                          ) : priceDiff < -0.00001 ? (
                            <span className="text-emerald-600 font-bold whitespace-nowrap">-{f(Math.abs(priceDiff))}</span>
                          ) : (
                            <span className="text-slate-400">{lang === "en" ? "Equal" : "Sama"}</span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-950 bg-slate-50/10 text-xs text-right tabular-nums whitespace-nowrap">
                      <div>{f(actMat.batchCost)}</div>
                      {batchQtyAct > 1 && (
                        <span className="text-[10px] font-normal text-slate-500 block">
                          {f(actMat.perUnitCost)} / {batchUnit}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => deleteBahan(item.id)}
                          className="text-slate-400 hover:text-rose-600 p-2 rounded-md transition-colors cursor-pointer inline-flex items-center justify-center min-h-[36px] min-w-[36px]"
                          title={lang === "en" ? "Delete Material" : "Padam Bahan Sebenar"}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}

              {/* Add New Row dengan Templat Pantas (Desktop) */}
              {!isReadOnly && (
                <tr className="bg-slate-50/20 text-sm">
                  <td className="py-3 px-5">
                    <input
                      type="text"
                      placeholder={lang === "en" ? "e.g. Fresh Kangkung" : "Contoh: Sayur Kangkung Segar"}
                      value={newBahan.nama}
                      onChange={(e) => setNewBahan({ ...newBahan, nama: e.target.value })}
                      onKeyDown={(e) => handleInputEnterKey(e)}
                      className="w-full min-w-[260px] bg-white border border-slate-200 focus:border-emerald-500 rounded-lg px-3 py-2 font-medium outline-hidden text-sm"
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
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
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
                          onClick={() => {
                            setNewBahan({
                              ...newBahan,
                              nama: p.nama,
                              unit: p.unit,
                              entryMode: "unit_rate",
                              stdKuantitiPerUnit: p.stdKuantitiPerUnit,
                              stdHargaPerUnit: p.stdHargaPerUnit,
                              sebenarKuantitiJumlah: p.stdKuantitiPerUnit,
                              sebenarHargaPerUnit: p.stdHargaPerUnit,
                            });
                          }}
                          className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 hover:text-emerald-700 text-slate-600 text-[10px] rounded-md transition-all font-sans cursor-pointer whitespace-nowrap"
                        >
                          {p.nama.split(" ")[0]}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <input
                      type="text"
                      placeholder="kg"
                      value={newBahan.unit}
                      onChange={(e) => setNewBahan({ ...newBahan, unit: e.target.value })}
                      onKeyDown={(e) => handleInputEnterKey(e)}
                      className="w-full bg-white border border-slate-200 focus:border-emerald-500 rounded-lg px-2.5 py-1.5 font-mono outline-hidden text-sm"
                    />
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-500 text-right">
                    {newBahan.stdKuantitiPerUnit > 0 ? (
                      <span className="tabular-nums">{fNum(newBahan.stdKuantitiPerUnit)} {newBahan.unit}</span>
                    ) : (
                      <span className="text-slate-300">-</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <DecimalNumberInput
                      min={0}
                      step="any"
                      emptyWhenZero
                      placeholder="0.00"
                      value={newBahan.entryMode === "batch_total" ? newBahan.sebenarBelianKuantiti : newBahan.sebenarKuantitiJumlah}
                      onChangeValue={(val) =>
                        setNewBahan(
                          newBahan.entryMode === "batch_total"
                            ? { ...newBahan, sebenarBelianKuantiti: val }
                            : { ...newBahan, sebenarKuantitiJumlah: val }
                        )
                      }
                      onKeyDown={(e) => handleInputEnterKey(e)}
                      className="w-full bg-white border border-slate-200 focus:border-emerald-500 rounded-lg px-2.5 py-1.5 font-mono outline-hidden text-right tabular-nums text-sm"
                    />
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="relative">
                      <span className="absolute inset-y-0 left-0 flex items-center pl-2.5 text-slate-400 font-mono text-xs">{config.currency}</span>
                      <DecimalNumberInput
                        min={0}
                        step="any"
                        fixedDecimals={2}
                        emptyWhenZero
                        placeholder="0.00"
                        value={newBahan.entryMode === "batch_total" ? newBahan.sebenarJumlahHarga : newBahan.sebenarHargaPerUnit}
                        onChangeValue={(val) =>
                          setNewBahan(
                            newBahan.entryMode === "batch_total"
                              ? { ...newBahan, sebenarJumlahHarga: val }
                              : { ...newBahan, sebenarHargaPerUnit: val }
                          )
                        }
                        onKeyDown={(e) => handleInputEnterKey(e, addBahan)}
                        className="w-full pl-8 pr-2 py-1.5 bg-white border border-slate-200 focus:border-emerald-500 rounded-lg font-mono outline-hidden text-right tabular-nums text-sm"
                      />
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono font-bold text-slate-500 bg-slate-50/10 text-xs text-right tabular-nums whitespace-nowrap">
                    {newBahan.entryMode === "batch_total"
                      ? f(newBahan.sebenarJumlahHarga)
                      : f(calculateMaterialCost(newBahan.sebenarKuantitiJumlah, newBahan.unit, newBahan.sebenarHargaPerUnit))}
                  </td>
                  <td className="py-3 px-4 text-center">
                    <button
                      type="button"
                      onClick={addBahan}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white p-2 rounded-lg shadow-sm transition-all cursor-pointer inline-flex items-center justify-center min-h-[36px] min-w-[36px] active:scale-95"
                      title={lang === "en" ? "Add Material" : "Tambah Bahan Sebenar"}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Stacked Card View for Bahan Mentah Sebenar (< 640px) */}
        <div className="block sm:hidden p-3.5 space-y-3.5">
          {bahanMentah.map((item, index) => {
            const isBatchPurchase = item.entryMode === "batch_total";
            const stdMat = resolveStandardMaterialBatchCost(item);
            const actMat = resolveActualMaterialItem(item, batchQtyStd, batchQtyAct, Q_act, hasExplicitActualBatch);
            const stdPerUnitQty = batchQtyStd > 0 ? decDiv(stdMat.batchQtyUsed, batchQtyStd) : stdMat.batchQtyUsed;
            const actPerUnitQty = batchQtyAct > 0 ? decDiv(actMat.batchQtyInStdUnit, batchQtyAct) : actMat.batchQtyInStdUnit;
            const qtyDiff = decSub(actPerUnitQty, stdPerUnitQty);
            const qtyPercentDiff = stdPerUnitQty > 0 ? (qtyDiff / stdPerUnitQty) * 100 : 0;
            const priceDiff = decSub(actMat.unitPriceActual, stdMat.unitPrice);

            return (
              <div key={item.id} className="p-3.5 bg-slate-50/70 dark:bg-[#101c30] rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex-1">
                    <input
                      type="text"
                      value={item.nama}
                      disabled={isReadOnly}
                      onChange={(e) => updateBahan(index, "nama", e.target.value)}
                      className="w-full font-semibold text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent focus:border-emerald-500 text-[16px] py-1 outline-hidden"
                      placeholder={t.actualSheet.matName}
                    />
                    <div className="text-[11px] text-slate-500 font-mono flex items-center gap-1.5 mt-0.5">
                      <span>{t.actualSheet.stdLabel} {fNum(stdMat.batchQtyUsed)} {item.unit}</span>
                      <span>·</span>
                      <span>{f(stdMat.unitPrice)}/{item.unit}</span>
                    </div>
                  </div>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => deleteBahan(item.id)}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-rose-600 active:scale-95 transition-all cursor-pointer rounded-xl bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 shadow-2xs"
                      title={t.common.delete}
                    >
                      <Trash2 className="w-4 h-4 text-rose-500" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] font-mono font-bold text-slate-500 uppercase text-left">
                        {t.actualSheet.actualQty} ({item.unit})
                      </label>
                      {qtyDiff > 0.00001 ? (
                        <span className="text-rose-600 font-bold text-[9px] font-mono">+{qtyPercentDiff.toFixed(0)}%</span>
                      ) : qtyDiff < -0.00001 ? (
                        <span className="text-emerald-600 font-bold text-[9px] font-mono">-{Math.abs(qtyPercentDiff).toFixed(0)}%</span>
                      ) : null}
                    </div>
                    <DecimalNumberInput
                      min={0}
                      step="any"
                      emptyWhenZero
                      disabled={isReadOnly}
                      value={isBatchPurchase ? (item.sebenarBelianKuantiti ?? item.sebenarKuantitiJumlah) : item.sebenarKuantitiJumlah}
                      onChangeValue={(val) =>
                        updateBahan(index, isBatchPurchase ? "sebenarBelianKuantiti" : "sebenarKuantitiJumlah", val)
                      }
                      className="w-full bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono font-semibold text-[16px] text-slate-800 dark:text-slate-100 tabular-nums outline-hidden focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] font-mono font-bold text-slate-500 uppercase text-left">
                        {isBatchPurchase ? (lang === "en" ? "Total Paid" : "Jumlah Belian") : t.common.price} ({config.currency})
                      </label>
                      {priceDiff > 0.00001 ? (
                        <span className="text-rose-600 font-bold text-[9px] font-mono">+{f(priceDiff)}</span>
                      ) : priceDiff < -0.00001 ? (
                        <span className="text-emerald-600 font-bold text-[9px] font-mono">-{f(Math.abs(priceDiff))}</span>
                      ) : null}
                    </div>
                    <DecimalNumberInput
                      min={0}
                      step="any"
                      fixedDecimals={2}
                      emptyWhenZero
                      disabled={isReadOnly}
                      value={isBatchPurchase ? (item.sebenarJumlahHarga ?? actMat.batchCost) : item.sebenarHargaPerUnit}
                      onChangeValue={(val) =>
                        updateBahan(index, isBatchPurchase ? "sebenarJumlahHarga" : "sebenarHargaPerUnit", val)
                      }
                      className="w-full bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono font-semibold text-[16px] text-slate-800 dark:text-slate-100 tabular-nums outline-hidden focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2.5 border-t border-slate-200/60 dark:border-slate-800">
                  <span className="text-xs text-slate-500 font-medium">{t.actualSheet.actualTotal}</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums text-sm whitespace-nowrap">
                    {f(actMat.batchCost)}
                  </span>
                </div>
              </div>
            );
          })}

          {/* Add Item Card Mobile */}
          {!isReadOnly && (
            <div className="p-4 bg-white dark:bg-[#132238] rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 space-y-3">
              <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider block text-left">
                + {lang === "en" ? "Record Actual Ingredient" : "Tambah Bahan Sebenar"}
              </span>

              <div>
                <label className="text-[10px] font-mono text-slate-500 font-bold uppercase block mb-1 text-left">{t.actualSheet.matName}</label>
                <input
                  type="text"
                  placeholder={lang === "en" ? "e.g. Flour / Seasoning" : "Contoh: Kulit Popia / Minyak Masak"}
                  value={newBahan.nama}
                  onChange={(e) => setNewBahan({ ...newBahan, nama: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-[16px] text-slate-900 dark:text-slate-100 outline-hidden focus:border-emerald-500"
                />
              </div>

              <div className="flex flex-wrap gap-1.5 items-center">
                <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">{t.common.quickTemplates}:</span>
                {presetsBahan.map((p) => (
                  <button
                    key={p.nama}
                    type="button"
                    onClick={() => {
                      setNewBahan({
                        ...newBahan,
                        nama: p.nama,
                        unit: p.unit,
                        entryMode: "unit_rate",
                        stdKuantitiPerUnit: p.stdKuantitiPerUnit,
                        stdHargaPerUnit: p.stdHargaPerUnit,
                        sebenarKuantitiJumlah: p.stdKuantitiPerUnit,
                        sebenarHargaPerUnit: p.stdHargaPerUnit,
                      });
                    }}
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
                    placeholder="0.00"
                    value={newBahan.sebenarKuantitiJumlah}
                    onChangeValue={(val) => setNewBahan({ ...newBahan, sebenarKuantitiJumlah: val })}
                    className="w-full bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono text-[16px] text-slate-900 dark:text-slate-100 tabular-nums outline-hidden"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono text-slate-500 font-bold uppercase block mb-1 text-left">{t.common.price} ({config.currency || "RM"})</label>
                  <DecimalNumberInput
                    min={0}
                    step="any"
                    fixedDecimals={2}
                    emptyWhenZero
                    placeholder="0.00"
                    value={newBahan.sebenarHargaPerUnit}
                    onChangeValue={(val) => setNewBahan({ ...newBahan, sebenarHargaPerUnit: val })}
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
                <span>{lang === "en" ? "Add Material" : "Tambah Bahan Sebenar"}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* SECTION 2: BURUH SEBENAR */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden">
          <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
            <h3 className="font-display font-bold text-slate-800 flex items-center gap-2">
              <HardHat className="w-5 h-5 text-emerald-600" />
              {t.actualSheet.laborTitle}
            </h3>
            <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 rounded-full font-mono font-bold text-xs">
              {t.common.total}: {f(totalBuruhActual)}
            </span>
          </div>

          {/* Desktop Table View */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[550px]">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-mono text-slate-400 uppercase bg-slate-50/20">
                  <th className="py-3 px-4 font-semibold min-w-[200px] text-left">{t.actualSheet.laborTask}</th>
                  <th className="py-3 px-3 font-semibold w-28 text-right">{lang === "en" ? "Std Hours" : "Jam Piawai"}</th>
                  <th className="py-3 px-3 font-semibold w-32 text-right">{t.actualSheet.actualHours}</th>
                  <th className="py-3 px-3 font-semibold w-32 text-right">{t.actualSheet.actualRate}</th>
                  <th className="py-3 px-3 font-semibold w-24 text-right">{t.common.total}</th>
                  <th className="py-3 px-3 text-center w-12">{t.common.delete}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {buruhLangsung.map((item, index) => {
                  const isCrewMode = item.modKira === "pekerja_harian";
                  const stdLab = resolveStandardLaborEntry(item);
                  const actLab = resolveActualLaborItem(item, batchQtyStd, batchQtyAct, Q_act, hasExplicitActualBatch);
                  const stdHoursPerUnit = batchQtyStd > 0 ? decDiv(stdLab.totalHours, batchQtyStd) : stdLab.totalHours;
                  const actHoursPerUnit = batchQtyAct > 0 ? decDiv(actLab.batchHours, batchQtyAct) : actLab.batchHours;
                  const jamDiff = decSub(actHoursPerUnit, stdHoursPerUnit);
                  const jamPercentDiff = stdHoursPerUnit > 0 ? (jamDiff / stdHoursPerUnit) * 100 : 0;
                  const rateDiff = decSub(actLab.hourlyRateActual, stdLab.hourlyRate);

                  return (
                    <tr key={item.id} className="text-xs hover:bg-slate-50/40 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-4 font-medium text-slate-800 dark:text-slate-200 space-y-1">
                        <input
                          type="text"
                          value={item.nama}
                          disabled={isReadOnly}
                          onChange={(e) => updateBuruh(index, "nama", e.target.value)}
                          onKeyDown={(e) => handleInputEnterKey(e)}
                          className="w-full min-w-[180px] bg-transparent border-b border-transparent focus:border-emerald-500 font-medium text-slate-800 dark:text-slate-200 outline-hidden focus:px-1 py-0.5"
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
                                value={item.sebenarBilanganPekerja ?? item.stdBilanganPekerja ?? 1}
                                onChangeValue={(val) => updateBuruh(index, "sebenarBilanganPekerja", val)}
                                className="w-10 bg-amber-50/60 border border-amber-200 rounded px-1 py-0.5 text-right tabular-nums"
                              />
                              <span>{lang === "en" ? "pax ×" : "org ×"}</span>
                              <DecimalNumberInput
                                min={0}
                                step="any"
                                disabled={isReadOnly}
                                value={item.sebenarUpahHarian ?? item.stdUpahHarian ?? 0}
                                onChangeValue={(val) => updateBuruh(index, "sebenarUpahHarian", val)}
                                className="w-14 bg-amber-50/60 border border-amber-200 rounded px-1 py-0.5 text-right tabular-nums"
                              />
                              <span>/{lang === "en" ? "d ×" : "hr ×"}</span>
                              <DecimalNumberInput
                                min={0}
                                step="any"
                                disabled={isReadOnly}
                                value={item.sebenarBilanganHari ?? item.stdBilanganHari ?? 1}
                                onChangeValue={(val) => updateBuruh(index, "sebenarBilanganHari", val)}
                                className="w-10 bg-amber-50/60 border border-amber-200 rounded px-1 py-0.5 text-right tabular-nums"
                              />
                              <span>{lang === "en" ? "d @" : "h @"}</span>
                              <DecimalNumberInput
                                min={0}
                                step="any"
                                disabled={isReadOnly}
                                value={item.sebenarJamSehari ?? item.stdJamSehari ?? 8}
                                onChangeValue={(val) => updateBuruh(index, "sebenarJamSehari", val)}
                                className="w-10 bg-amber-50/60 border border-amber-200 rounded px-1 py-0.5 text-right tabular-nums"
                              />
                              <span>h/d</span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 font-mono text-slate-700 dark:text-slate-300 text-[11px] text-right tabular-nums">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{fNum(stdLab.totalHours)}{t.common.hourShort}</span>
                        {(batchQtyStd > 1 || Q_act > 1) && (
                          <span className="block text-[9px] text-slate-400 font-normal">
                            {batchQtyStd > 1
                              ? `${fNum(stdHoursPerUnit)}${t.common.hourShort}/${batchUnit}`
                              : `${lang === "en" ? "Total:" : "Jumlah:"} ${fNum(stdHoursPerUnit * Q_act)}${t.common.hourShort}`}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="flex flex-col gap-1 max-w-[130px] ml-auto">
                          {isCrewMode ? (
                            <span className="font-mono font-semibold text-slate-800 dark:text-slate-100 text-xs text-right tabular-nums py-1">
                              {roundToPrecision(actLab.batchHours, 2)} {t.common.hourShort}
                            </span>
                          ) : (
                            <DecimalNumberInput
                              min={0}
                              step="any"
                              emptyWhenZero
                              disabled={isReadOnly}
                              value={item.sebenarJamJumlah}
                              onChangeValue={(val) => updateBuruh(index, "sebenarJamJumlah", val)}
                              onKeyDown={(e) => handleInputEnterKey(e)}
                              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:bg-white focus:border-emerald-500 rounded-lg px-2.5 py-1.5 font-mono font-semibold text-slate-800 dark:text-slate-100 text-xs text-right tabular-nums transition-all outline-hidden focus:ring-2 focus:ring-emerald-500/10"
                            />
                          )}
                          <div className="flex items-center justify-between text-[9px] px-1 font-mono text-slate-400">
                            <span>{t.actualSheet.stdLabel} {fNum(stdHoursPerUnit)}{t.common.hourShort}</span>
                            {jamDiff > 0.00001 ? (
                              <span className="text-rose-600 font-bold">+{jamPercentDiff.toFixed(0)}%</span>
                            ) : jamDiff < -0.00001 ? (
                              <span className="text-emerald-600 font-bold">-{Math.abs(jamPercentDiff).toFixed(0)}%</span>
                            ) : (
                              <span>{lang === "en" ? "Equal" : "Sama"}</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="flex flex-col gap-1 max-w-[130px] ml-auto">
                          {isCrewMode ? (
                            <span className="font-mono font-semibold text-amber-800 text-xs text-right tabular-nums py-1">
                              {f(actLab.hourlyRateActual)}/{t.common.hourShort}
                            </span>
                          ) : (
                            <div className="flex items-center gap-1">
                              <span className="text-slate-400 font-mono text-xs">{config.currency}</span>
                              <DecimalNumberInput
                                min={0}
                                step="any"
                                emptyWhenZero
                                disabled={isReadOnly}
                                value={item.sebenarKadarPerJam}
                                onChangeValue={(val) => updateBuruh(index, "sebenarKadarPerJam", val)}
                                onKeyDown={(e) => handleInputEnterKey(e)}
                                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:bg-white focus:border-emerald-500 rounded-lg px-2.5 py-1.5 font-mono font-semibold text-slate-800 dark:text-slate-100 text-xs text-right tabular-nums transition-all outline-hidden focus:ring-2 focus:ring-emerald-500/10"
                              />
                            </div>
                          )}
                          <div className="flex items-center justify-between text-[9px] px-1 font-mono text-slate-400">
                            <span>{t.actualSheet.stdLabel} {f(stdLab.hourlyRate)}</span>
                            {rateDiff > 0.00001 ? (
                              <span className="text-rose-600 font-bold">+{f(rateDiff)}</span>
                            ) : rateDiff < -0.00001 ? (
                              <span className="text-emerald-600 font-bold">-{f(Math.abs(rateDiff))}</span>
                            ) : (
                              <span>{lang === "en" ? "Equal" : "Sama"}</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 font-mono font-bold text-slate-900 dark:text-slate-100 text-right tabular-nums whitespace-nowrap">
                        <div>{f(actLab.batchCost)}</div>
                        {batchQtyAct > 1 && (
                          <span className="text-[10px] font-normal text-slate-500 block">
                            {f(actLab.perUnitCost)} / {batchUnit}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() => deleteBuruh(item.id)}
                            className="text-slate-400 hover:text-rose-600 p-1.5 rounded-md transition-colors cursor-pointer inline-flex items-center"
                            title={lang === "en" ? "Delete Labour" : "Padam Buruh Sebenar"}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}

                {!isReadOnly && (
                  <tr className="bg-slate-50/20 text-xs">
                    <td className="py-2.5 px-4 space-y-1.5">
                      <input
                        type="text"
                        placeholder={lang === "en" ? "e.g. Kitchen helper / Crew" : "Contoh: Pembantu dapur / Kru"}
                        value={newBuruh.nama}
                        onChange={(e) => setNewBuruh({ ...newBuruh, nama: e.target.value })}
                        onKeyDown={(e) => handleInputEnterKey(e)}
                        className="w-full min-w-[190px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:border-emerald-500 rounded-md px-2.5 py-1.5 outline-hidden font-medium text-xs sm:text-sm"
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
                              value={newBuruh.sebenarBilanganPekerja}
                              onChangeValue={(val) => setNewBuruh({ ...newBuruh, sebenarBilanganPekerja: val })}
                              className="w-10 bg-white border border-amber-200 rounded px-1 py-0.5 text-right tabular-nums"
                            />
                            <span>{lang === "en" ? "pax × RM" : "org × RM"}</span>
                            <DecimalNumberInput
                              min={0}
                              step="any"
                              value={newBuruh.sebenarUpahHarian}
                              onChangeValue={(val) => setNewBuruh({ ...newBuruh, sebenarUpahHarian: val })}
                              className="w-14 bg-white border border-amber-200 rounded px-1 py-0.5 text-right tabular-nums"
                            />
                            <span>×</span>
                            <DecimalNumberInput
                              min={0}
                              step="any"
                              value={newBuruh.sebenarBilanganHari}
                              onChangeValue={(val) => setNewBuruh({ ...newBuruh, sebenarBilanganHari: val })}
                              className="w-10 bg-white border border-amber-200 rounded px-1 py-0.5 text-right tabular-nums"
                            />
                            <span>{lang === "en" ? "d @" : "h @"}</span>
                            <DecimalNumberInput
                              min={0}
                              step="any"
                              value={newBuruh.sebenarJamSehari}
                              onChangeValue={(val) => setNewBuruh({ ...newBuruh, sebenarJamSehari: val })}
                              className="w-10 bg-white border border-amber-200 rounded px-1 py-0.5 text-right tabular-nums"
                            />
                            <span>h</span>
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1 items-center">
                        <span className="text-[8px] text-slate-400 font-bold uppercase tracking-wider">{t.common.quickAdd}:</span>
                        {presetsBuruh.map((p) => (
                          <button
                            key={p.nama}
                            type="button"
                            onClick={() => {
                              setNewBuruh({
                                ...newBuruh,
                                modKira: "jam",
                                nama: p.nama,
                                stdJamPerUnit: p.stdJamPerUnit,
                                stdKadarPerJam: p.stdKadarPerJam,
                                sebenarJamJumlah: p.stdJamPerUnit,
                                sebenarKadarPerJam: p.stdKadarPerJam,
                              });
                            }}
                            className="px-1 py-0.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 text-slate-600 dark:text-slate-200 text-[9px] rounded-md transition-all font-sans cursor-pointer whitespace-nowrap"
                          >
                            {p.nama.split(" ")[0]}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 text-right tabular-nums">
                      {newBuruh.stdJamPerUnit > 0 ? `${fNum(newBuruh.stdJamPerUnit)}${t.common.hourShort}` : "-"}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {newBuruh.modKira === "pekerja_harian" ? (
                        <span className="text-slate-600 font-semibold">
                          {roundToPrecision(
                            calculateCrewLaborCost(
                              newBuruh.sebenarBilanganPekerja,
                              newBuruh.sebenarUpahHarian,
                              newBuruh.sebenarJamSehari,
                              newBuruh.sebenarBilanganHari
                            ).totalHours,
                            2
                          )}{" "}
                          {t.common.hourShort}
                        </span>
                      ) : (
                        <DecimalNumberInput
                          min={0}
                          step="any"
                          emptyWhenZero
                          placeholder="0.0"
                          value={newBuruh.sebenarJamJumlah}
                          onChangeValue={(val) => setNewBuruh({ ...newBuruh, sebenarJamJumlah: val })}
                          onKeyDown={(e) => handleInputEnterKey(e)}
                          className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:border-emerald-500 rounded-md px-2 py-1 outline-hidden font-mono text-xs text-right tabular-nums"
                        />
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {newBuruh.modKira === "pekerja_harian" ? (
                        <span className="text-amber-700 font-semibold">
                          {f(
                            calculateCrewLaborCost(
                              newBuruh.sebenarBilanganPekerja,
                              newBuruh.sebenarUpahHarian,
                              newBuruh.sebenarJamSehari,
                              newBuruh.sebenarBilanganHari
                            ).effectiveHourlyRate
                          )}
                          /{t.common.hourShort}
                        </span>
                      ) : (
                        <div className="flex items-center gap-1">
                          <span className="text-slate-400 font-mono text-xs">{config.currency}</span>
                          <DecimalNumberInput
                            min={0}
                            step="any"
                            emptyWhenZero
                            placeholder="0.00"
                            value={newBuruh.sebenarKadarPerJam}
                            onChangeValue={(val) => setNewBuruh({ ...newBuruh, sebenarKadarPerJam: val })}
                            onKeyDown={(e) => handleInputEnterKey(e, addBuruh)}
                            className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:border-emerald-500 rounded-md px-2 py-1 outline-hidden font-mono text-xs text-right tabular-nums"
                          />
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-500 text-xs text-right tabular-nums whitespace-nowrap">
                      {newBuruh.modKira === "pekerja_harian"
                        ? f(
                            calculateCrewLaborCost(
                              newBuruh.sebenarBilanganPekerja,
                              newBuruh.sebenarUpahHarian,
                              newBuruh.sebenarJamSehari,
                              newBuruh.sebenarBilanganHari
                            ).totalCost
                          )
                        : f(calculateLaborCost(newBuruh.sebenarJamJumlah, "jam", newBuruh.sebenarKadarPerJam))}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={addBuruh}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white p-1 rounded-md shadow-sm transition-all cursor-pointer inline-flex items-center active:scale-95"
                        title={lang === "en" ? "Add Labour" : "Tambah Buruh Sebenar"}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Card View for Buruh Sebenar (< 640px) */}
          <div className="block sm:hidden p-3.5 space-y-3.5">
            {buruhLangsung.map((item, index) => {
              const stdLab = resolveStandardLaborEntry(item);
              const actLab = resolveActualLaborItem(item, batchQtyStd, batchQtyAct, Q_act, hasExplicitActualBatch);
              const stdHoursPerUnit = batchQtyStd > 0 ? decDiv(stdLab.totalHours, batchQtyStd) : stdLab.totalHours;
              const actHoursPerUnit = batchQtyAct > 0 ? decDiv(actLab.batchHours, batchQtyAct) : actLab.batchHours;
              const jamDiff = decSub(actHoursPerUnit, stdHoursPerUnit);
              const jamPercentDiff = stdHoursPerUnit > 0 ? (jamDiff / stdHoursPerUnit) * 100 : 0;
              const rateDiff = decSub(actLab.hourlyRateActual, stdLab.hourlyRate);

              return (
                <div key={item.id} className="p-3.5 bg-slate-50/70 dark:bg-[#101c30] rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex-1">
                      <input
                        type="text"
                        value={item.nama}
                        disabled={isReadOnly}
                        onChange={(e) => updateBuruh(index, "nama", e.target.value)}
                        className="w-full font-semibold text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent focus:border-emerald-500 text-[16px] py-1 outline-hidden"
                        placeholder={t.actualSheet.laborTask}
                      />
                      <div className="text-[11px] text-slate-500 font-mono flex items-center gap-1.5 mt-0.5">
                        <span>{t.actualSheet.stdLabel} {fNum(stdLab.totalHours)}{t.common.hourShort}</span>
                        <span>·</span>
                        <span>{f(stdLab.hourlyRate)}/{t.common.hourShort}</span>
                      </div>
                    </div>
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() => deleteBuruh(item.id)}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-rose-600 active:scale-95 transition-all cursor-pointer rounded-xl bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 shadow-2xs"
                        title={t.common.delete}
                      >
                        <Trash2 className="w-4 h-4 text-rose-500" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[10px] font-mono font-bold text-slate-500 uppercase text-left">
                          {t.actualSheet.actualHours} ({t.common.hourShort})
                        </label>
                        {jamDiff > 0.00001 ? (
                          <span className="text-rose-600 font-bold text-[9px] font-mono">+{jamPercentDiff.toFixed(0)}%</span>
                        ) : jamDiff < -0.00001 ? (
                          <span className="text-emerald-600 font-bold text-[9px] font-mono">-{Math.abs(jamPercentDiff).toFixed(0)}%</span>
                        ) : null}
                      </div>
                      <DecimalNumberInput
                        min={0}
                        step="any"
                        emptyWhenZero
                        disabled={isReadOnly || item.modKira === "pekerja_harian"}
                        value={actLab.batchHours}
                        onChangeValue={(val) => updateBuruh(index, "sebenarJamJumlah", val)}
                        className="w-full bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono font-semibold text-[16px] text-slate-800 dark:text-slate-100 tabular-nums outline-hidden focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[10px] font-mono font-bold text-slate-500 uppercase text-left">
                          {t.common.rate} ({config.currency}/{t.common.hourShort})
                        </label>
                        {rateDiff > 0.00001 ? (
                          <span className="text-rose-600 font-bold text-[9px] font-mono">+{f(rateDiff)}</span>
                        ) : rateDiff < -0.00001 ? (
                          <span className="text-emerald-600 font-bold text-[9px] font-mono">-{f(Math.abs(rateDiff))}</span>
                        ) : null}
                      </div>
                      <DecimalNumberInput
                        min={0}
                        step="any"
                        emptyWhenZero
                        disabled={isReadOnly || item.modKira === "pekerja_harian"}
                        value={actLab.hourlyRateActual}
                        onChangeValue={(val) => updateBuruh(index, "sebenarKadarPerJam", val)}
                        className="w-full bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono font-semibold text-[16px] text-slate-800 dark:text-slate-100 tabular-nums outline-hidden focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2.5 border-t border-slate-200/60 dark:border-slate-800">
                    <span className="text-xs text-slate-500 font-medium">{t.actualSheet.totalLabel} {t.common.directLabor}</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums text-sm whitespace-nowrap">
                      {f(actLab.batchCost)}
                    </span>
                  </div>
                </div>
              );
            })}

            {!isReadOnly && (
              <div className="p-4 bg-white dark:bg-[#132238] rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 space-y-3">
                <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider block text-left">
                  + {lang === "en" ? "Record Actual Labour" : "Tambah Buruh Sebenar"}
                </span>

                <div>
                  <label className="text-[10px] font-mono text-slate-500 font-bold uppercase block mb-1 text-left">{t.actualSheet.laborTask}</label>
                  <input
                    type="text"
                    placeholder={lang === "en" ? "e.g. Cook / Packaging helper" : "Contoh: Tukang Masak / Pembungkus"}
                    value={newBuruh.nama}
                    onChange={(e) => setNewBuruh({ ...newBuruh, nama: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-[16px] text-slate-900 dark:text-slate-100 outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-mono text-slate-500 font-bold uppercase block mb-1 text-left">{t.actualSheet.actualHours}</label>
                    <DecimalNumberInput
                      min={0}
                      step="any"
                      emptyWhenZero
                      placeholder="0.0"
                      value={newBuruh.sebenarJamJumlah}
                      onChangeValue={(val) => setNewBuruh({ ...newBuruh, sebenarJamJumlah: val })}
                      className="w-full bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono text-[16px] text-slate-900 dark:text-slate-100 tabular-nums outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-mono text-slate-500 font-bold uppercase block mb-1 text-left">{t.common.rate} ({config.currency || "RM"}/{t.common.hourShort})</label>
                    <DecimalNumberInput
                      min={0}
                      step="any"
                      emptyWhenZero
                      placeholder="0.00"
                      value={newBuruh.sebenarKadarPerJam}
                      onChangeValue={(val) => setNewBuruh({ ...newBuruh, sebenarKadarPerJam: val })}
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
                  <span>{lang === "en" ? "Add Labour" : "Tambah Buruh Sebenar"}</span>
                </button>
              </div>
            )}
          </div>
        </div>

      {/* SECTION 2B: OVERHED PENGELUARAN SEBENAR (ACTUAL MOH) */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-slate-800 flex items-center gap-2">
              <Zap className="w-5 h-5 text-emerald-600" />
              <span>{lang === "en" ? "Actual Manufacturing Overhead" : "Overhed Pengeluaran Sebenar"}</span>
            </h3>
            <p className="text-xs text-slate-500 font-mono mt-0.5">
              {lang === "en"
                ? "Actual electricity, water, cooking gas, and equipment costs incurred per batch, unit, or labour hour."
                : "Kos sebenar elektrik, air, gas memasak dan peralatan mengikut batch, seunit atau jam buruh."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 rounded-full font-mono font-bold text-xs">
              {lang === "en" ? "Batch Overhead:" : "Overhed Kelompok:"} {f(totalOHBActual)}
            </span>
            <span className="px-2.5 py-0.5 bg-slate-100 text-slate-700 rounded-full font-mono font-semibold text-xs">
              {f(actualOHBPerUnit)} / {batchUnit}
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
                <th className="py-3 px-3 font-semibold w-32 text-right">{lang === "en" ? "Actual Input" : "Kos Sebenar"}</th>
                <th className="py-3 px-3 font-semibold w-32 text-right">{lang === "en" ? "Batch Cost" : "Kos Batch"}</th>
                <th className="py-3 px-4 text-center w-14">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {overheadBerubah.map((item, index) => {
                const actOHB = resolveActualOverheadItem(
                  item,
                  batchQtyStd,
                  batchQtyAct,
                  Q_act,
                  totalActHoursBatch,
                  hasExplicitActualBatch
                );
                return (
                  <tr key={item.id} className="hover:bg-slate-50/40 transition-colors">
                    <td className="py-3 px-4">
                      <input
                        type="text"
                        value={item.nama}
                        disabled={isReadOnly}
                        onChange={(e) => updateOHB(index, "nama", e.target.value)}
                        className="w-full bg-transparent border-b border-transparent focus:border-emerald-500 font-medium text-slate-800 outline-hidden py-0.5 text-sm"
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
                          value={item.sebenarKosJumlah}
                          onChangeValue={(val) => updateOHB(index, "sebenarKosJumlah", val)}
                          className="w-20 bg-transparent border-b border-transparent focus:border-emerald-500 font-semibold text-slate-800 text-right tabular-nums outline-hidden"
                        />
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-slate-800 text-right tabular-nums whitespace-nowrap">
                      <div>{f(actOHB.batchCost)}</div>
                      {batchQtyAct > 1 && (
                        <span className="text-[10px] font-normal text-slate-400 block">
                          {f(actOHB.perUnitCost)} / {batchUnit}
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
                      className="w-full bg-white border border-slate-200 focus:border-emerald-500 rounded-md px-2.5 py-1.5 font-medium outline-hidden text-xs"
                    />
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
                      value={newOHB.sebenarKosJumlah}
                      onChangeValue={(val) => setNewOHB({ ...newOHB, sebenarKosJumlah: val })}
                      onKeyDown={(e) => handleInputEnterKey(e, addOHB)}
                      className="w-20 ml-auto bg-white border border-slate-200 rounded-md px-2 py-1.5 font-mono text-right tabular-nums text-xs outline-hidden"
                    />
                  </td>
                  <td className="py-2.5 px-3 font-mono font-bold text-slate-400 text-right tabular-nums">
                    {f(newOHB.sebenarKosJumlah)}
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

      {/* SECTION 3: KOS TETAP SEBENAR */}
      <div className="bg-white dark:bg-[#0c182b] rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-[#101c30] flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Building className="w-5 h-5 text-emerald-600" />
            {t.actualSheet.fixedOhTitle}
          </h3>
          <span className="px-2.5 py-0.5 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 rounded-full font-mono font-bold text-xs whitespace-nowrap tabular-nums">
            {t.common.total}: {f(totalOHTActual)}
          </span>
        </div>

        {/* Desktop Table View */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[920px]">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-mono text-slate-400 uppercase bg-slate-50/20">
                <th className="py-3 px-5 font-semibold min-w-[230px] text-left">{t.actualSheet.fixedOhItem}</th>
                <th className="py-3 px-4 font-semibold w-40 text-right">{lang === "en" ? "Estimated Std Cost" : "Kos Piawai Dianggar"}</th>
                <th className="py-3 px-4 font-semibold w-48 text-right">{lang === "en" ? "Actual Cost This Week" : "Kos Sebenar Minggu Ini"}</th>
                <th className="py-3 px-4 font-semibold w-36 text-right">{lang === "en" ? "Actual Sales" : "Jualan Sebenar"}</th>
                <th className="py-3 px-4 font-semibold w-48 text-right">{lang === "en" ? "Unit Burden (vs Std)" : "Beban Seunit (lwn. Piawai)"}</th>
                <th className="py-3 px-4 text-center w-16">{t.common.delete}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {overheadTetap.map((item, index) => {
                const ohtDiff = item.sebenarKosJumlah - item.stdKosMingguan;
                const ohtPercentDiff = item.stdKosMingguan > 0 ? (ohtDiff / item.stdKosMingguan) * 100 : 0;
                const itemActPerUnit = Q_act > 0 ? roundToPrecision(item.sebenarKosJumlah / Q_act, 6) : 0;
                const itemStdPerUnit = Q_std > 0 ? roundToPrecision(item.stdKosMingguan / Q_std, 6) : 0;
                return (
                  <tr key={item.id} className="text-sm hover:bg-slate-50/40 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3.5 px-5 font-medium text-slate-800 dark:text-slate-200">
                      <input
                        type="text"
                        value={item.nama}
                        disabled={isReadOnly}
                        onChange={(e) => updateOHT(index, "nama", e.target.value)}
                        onKeyDown={(e) => handleInputEnterKey(e)}
                        className="w-full min-w-[210px] bg-transparent border-b border-transparent focus:border-emerald-500 font-medium text-slate-800 dark:text-slate-200 outline-hidden focus:px-1 py-0.5"
                      />
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-500 dark:text-slate-400 text-right tabular-nums">
                      {f(item.stdKosMingguan)}
                    </td>
                    <td className="py-3.5 px-4 font-mono">
                      <div className="flex flex-col gap-1 max-w-[180px] ml-auto">
                        <div className="flex items-center gap-1">
                          <span className="text-slate-400">{config.currency}</span>
                          <DecimalNumberInput
                            min={0}
                            step="any"
                            emptyWhenZero
                            disabled={isReadOnly}
                            value={item.sebenarKosJumlah}
                            onChangeValue={(val) => updateOHT(index, "sebenarKosJumlah", val)}
                            onKeyDown={(e) => handleInputEnterKey(e)}
                            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:bg-white focus:border-emerald-500 rounded-lg px-2.5 py-1.5 font-mono font-semibold text-slate-800 dark:text-slate-100 text-xs text-right tabular-nums transition-all outline-hidden focus:ring-2 focus:ring-emerald-500/10"
                          />
                        </div>
                        <div className="flex items-center justify-between text-[9px] px-1 font-mono text-slate-400">
                          <span>{t.actualSheet.stdLabel} {f(item.stdKosMingguan)}</span>
                          {ohtDiff > 0.00001 ? (
                            <span className="text-rose-600 font-bold">+{ohtPercentDiff.toFixed(0)}% ⚠️</span>
                          ) : ohtDiff < -0.00001 ? (
                            <span className="text-emerald-600 font-bold">-{Math.abs(ohtPercentDiff).toFixed(0)}% ✨</span>
                          ) : (
                            <span>{lang === "en" ? "Equal" : "Sama"}</span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-right text-xs tabular-nums">
                      {Q_act > 0 ? (
                        <div>
                          <span className="font-semibold text-slate-800 dark:text-slate-100">{fNum(Q_act)} {unitLabel}</span>
                          {Q_std > 0 && (
                            <span className="block text-[10px] text-slate-400">
                              {lang === "en" ? "Est:" : "Angg:"} {fNum(Q_std)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-right text-xs tabular-nums">
                      {Q_act > 0 ? (
                        <div>
                          <span className="font-bold text-emerald-700 dark:text-emerald-400">
                            {f(itemActPerUnit)} / {unitLabel}
                          </span>
                          {Q_std > 0 && (
                            <span className="block text-[10px] text-slate-400">
                              {t.actualSheet.stdLabel} {f(itemStdPerUnit)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => deleteOHT(item.id)}
                          className="text-slate-400 hover:text-rose-600 p-1.5 rounded-md transition-colors cursor-pointer inline-flex items-center"
                          title={lang === "en" ? "Delete Fixed Overhead" : "Padam Kos Tetap Sebenar"}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}

              {!isReadOnly && (
                <tr className="bg-slate-50/20 text-sm">
                  <td className="py-3 px-5">
                    <input
                      type="text"
                      placeholder={lang === "en" ? "e.g. Stall Rental / Council License" : "Contoh: Sewa Tapak / Lesen Majlis"}
                      value={newOHT.nama}
                      onChange={(e) => setNewOHT({ ...newOHT, nama: e.target.value })}
                      onKeyDown={(e) => handleInputEnterKey(e)}
                      className="w-full min-w-[210px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:border-emerald-500 rounded-lg px-3 py-2 font-medium outline-hidden text-sm"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1 items-center">
                      <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">{t.common.quickAdd}:</span>
                      {presetsOHT.map((p) => (
                        <button
                          key={p.nama}
                          type="button"
                          onClick={() => {
                            setNewOHT({
                              nama: p.nama,
                              stdKosMingguan: p.stdKosMingguan,
                              sebenarKosJumlah: p.stdKosMingguan,
                            });
                          }}
                          className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 text-slate-600 dark:text-slate-200 text-[10px] rounded-md transition-all font-sans cursor-pointer whitespace-nowrap"
                        >
                          {p.nama.split(" ")[0]}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-500 text-right tabular-nums">
                    {newOHT.stdKosMingguan > 0 ? f(newOHT.stdKosMingguan) : "-"}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-1">
                      <span className="text-slate-400 text-xs font-mono">{config.currency}</span>
                      <DecimalNumberInput
                        min={0}
                        step="any"
                        emptyWhenZero
                        placeholder="0.00"
                        value={newOHT.sebenarKosJumlah}
                        onChangeValue={(val) => setNewOHT({ ...newOHT, sebenarKosJumlah: val })}
                        onKeyDown={(e) => handleInputEnterKey(e, addOHT)}
                        className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:border-emerald-500 rounded-lg px-2.5 py-1.5 font-mono outline-hidden text-xs text-right tabular-nums"
                      />
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-right text-xs text-slate-400">
                    {Q_act > 0 ? `${fNum(Q_act)} ${unitLabel}` : "—"}
                  </td>
                  <td className="py-3 px-4 font-mono text-right text-xs text-slate-500">
                    {Q_act > 0 && newOHT.sebenarKosJumlah > 0
                      ? f(roundToPrecision(newOHT.sebenarKosJumlah / Q_act, 6))
                      : "—"}
                  </td>
                  <td className="py-3 px-4 text-center">
                    <button
                      type="button"
                      onClick={addOHT}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white p-1.5 rounded-lg shadow-sm transition-all cursor-pointer inline-flex items-center active:scale-95"
                      title={lang === "en" ? "Add Fixed Overhead" : "Tambah Kos Tetap Sebenar"}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#101c30] text-xs font-mono">
                <td className="py-3 px-5 font-bold text-slate-700 dark:text-slate-200 uppercase">
                  {lang === "en" ? "Total Fixed Overhead & Unit Burden" : "Jumlah Kos Tetap & Beban Seunit"}
                </td>
                <td className="py-3 px-4 text-right font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                  {f(totalOHTStd)}
                </td>
                <td className="py-3 px-4 text-right font-bold text-slate-900 dark:text-white tabular-nums">
                  {f(totalOHTActual)}
                </td>
                <td className="py-3 px-4 text-right font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                  {Q_act > 0 ? `${fNum(Q_act)} ${unitLabel}` : "0"}
                </td>
                <td className="py-3 px-4 text-right font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {Q_act > 0 ? `${f(actualFixedPerUnit)} / ${unitLabel}` : f(0)}
                </td>
                <td className="py-3 px-4" />
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Mobile Stacked Card View for Kos Tetap Sebenar (< 640px) */}
        <div className="block sm:hidden p-3.5 space-y-3.5">
          {overheadTetap.map((item, index) => {
            const ohtDiff = item.sebenarKosJumlah - item.stdKosMingguan;
            const ohtPercentDiff = item.stdKosMingguan > 0 ? (ohtDiff / item.stdKosMingguan) * 100 : 0;
            const itemActPerUnit = Q_act > 0 ? roundToPrecision(item.sebenarKosJumlah / Q_act, 6) : 0;
            const itemStdPerUnit = Q_std > 0 ? roundToPrecision(item.stdKosMingguan / Q_std, 6) : 0;

            return (
              <div key={item.id} className="p-3.5 bg-slate-50/70 dark:bg-[#101c30] rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex-1">
                    <input
                      type="text"
                      value={item.nama}
                      disabled={isReadOnly}
                      onChange={(e) => updateOHT(index, "nama", e.target.value)}
                      className="w-full font-semibold text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent focus:border-emerald-500 text-[16px] py-1 outline-hidden"
                      placeholder={t.actualSheet.fixedOhItem}
                    />
                    <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                      {t.actualSheet.stdWeeklyLabel} {f(item.stdKosMingguan)}
                    </div>
                  </div>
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
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[10px] font-mono font-bold text-slate-500 uppercase text-left">
                      {t.actualSheet.fixedOhActCost} ({config.currency})
                    </label>
                    {ohtDiff > 0.00001 ? (
                      <span className="text-rose-600 font-bold text-[9px] font-mono">+{ohtPercentDiff.toFixed(0)}% ⚠️</span>
                    ) : ohtDiff < -0.00001 ? (
                      <span className="text-emerald-600 font-bold text-[9px] font-mono">-{Math.abs(ohtPercentDiff).toFixed(0)}% ✨</span>
                    ) : null}
                  </div>
                  <DecimalNumberInput
                    min={0}
                    step="any"
                    emptyWhenZero
                    disabled={isReadOnly}
                    value={item.sebenarKosJumlah}
                    onChangeValue={(val) => updateOHT(index, "sebenarKosJumlah", val)}
                    className="w-full bg-white dark:bg-[#132238] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono font-semibold text-[16px] text-slate-800 dark:text-slate-100 tabular-nums outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between text-xs font-mono">
                  <span className="text-slate-500">
                    {lang === "en" ? "Actual:" : "Jualan:"} <strong>{fNum(Q_act)} {unitLabel}</strong>
                  </span>
                  <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                    {Q_act > 0 ? `${f(itemActPerUnit)}/${unitLabel}` : "—"}
                    {Q_std > 0 && <span className="text-slate-400 font-normal ml-1">(Std {f(itemStdPerUnit)})</span>}
                  </span>
                </div>
              </div>
            );
          })}

          {!isReadOnly && (
            <div className="p-4 bg-white dark:bg-[#132238] rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 space-y-3">
              <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider block text-left">
                + {lang === "en" ? "Record Actual Fixed Overhead" : "Tambah Kos Tetap Sebenar"}
              </span>

              <div>
                <label className="text-[10px] font-mono text-slate-500 font-bold uppercase block mb-1 text-left">{t.actualSheet.fixedOhItem}</label>
                <input
                  type="text"
                  placeholder={lang === "en" ? "e.g. Stall Rental / License" : "Contoh: Sewa Tapak / Lesen"}
                  value={newOHT.nama}
                  onChange={(e) => setNewOHT({ ...newOHT, nama: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-[#101c30] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-[16px] text-slate-900 dark:text-slate-100 outline-hidden focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono text-slate-500 font-bold uppercase block mb-1 text-left">{t.actualSheet.fixedOhActCost} ({config.currency})</label>
                <DecimalNumberInput
                  min={0}
                  step="any"
                  emptyWhenZero
                  placeholder="0.00"
                  value={newOHT.sebenarKosJumlah}
                  onChangeValue={(val) => setNewOHT({ ...newOHT, sebenarKosJumlah: val })}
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
          mode="actual"
          config={config}
          unitLabel={unitLabel}
          lang={lang}
          isReadOnly={isReadOnly}
          stdVarCostPerUnit={stdVarCostPerUnit}
          actVarCostPerUnit={actualVariableCostPerBowl}
          totalOHTStd={totalOHTStd}
          totalOHTActual={totalOHTActual}
          onUpdateSalesConfig={onUpdateSalesConfig}
        />
      </div>

      {/* SECTION 5: RUMUSAN PRESTASI KOS SEBENAR (ACTUAL COST REVIEW CARD) */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-100 shrink-0">
              <Info className="w-4 h-4" />
            </div>
            <div>
              <h4 className="font-display font-bold text-slate-900 text-sm sm:text-base">
                {lang === "en" ? "Actual Expenditure & Profit Realization Summary" : "Rumusan Realisasi Kos & Keuntungan Sebenar"}
              </h4>
              <p className="text-xs text-slate-500">
                {Q_act > 0
                  ? (lang === "en"
                      ? `Weekly performance review for ${config.namaProduk} (${fNum(Q_act)} ${unitLabel} sold)`
                      : `Semakan prestasi mingguan bagi ${config.namaProduk} (${fNum(Q_act)} ${unitLabel} dijual)`)
                  : (lang === "en"
                      ? `Weekly performance review for ${config.namaProduk} (Enter Actual Sales under Fixed Overhead)`
                      : `Semakan prestasi mingguan bagi ${config.namaProduk} (Masukkan Jualan Sebenar di bawah Kos Tetap)`)}
              </p>
            </div>
          </div>
          <span className={`text-xs font-mono font-bold px-3 py-1 rounded-full border self-start sm:self-auto ${
            isCostFavorable ? "text-emerald-800 bg-emerald-50 border-emerald-200/80" : "text-rose-800 bg-rose-50 border-rose-200/80"
          }`}>
            {isCostFavorable 
              ? (lang === "en" ? "Variance: Favourable (Saved)" : "Varians Kos: Menguntungkan") 
              : (lang === "en" ? "Variance: Unfavourable (Over Budget)" : "Varians Kos: Tidak Menguntungkan")}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-mono">
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/60 space-y-1">
            <span className="text-slate-500 text-[10px] font-bold uppercase block">{lang === "en" ? "Actual Variable Cost per Unit" : "Kos Berubah Sebenar Seunit"}</span>
            <div className="text-slate-800 text-xs font-semibold">
              {f(totalVariableActual)} ÷ {fNum(batchQtyAct)} = <strong className="text-emerald-700">{f(actualVariableCostPerBowl)}</strong>
            </div>
            <span className="text-slate-400 text-[10px] block font-sans">
              {lang === "en" ? `Standard baseline: ${f(stdVarCostPerUnit)}/unit` : `Kos piawai: ${f(stdVarCostPerUnit)}/unit`}
            </span>
          </div>

          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/60 space-y-1">
            <span className="text-slate-500 text-[10px] font-bold uppercase block">{lang === "en" ? "Actual Fixed Cost Burden per Unit" : "Beban Kos Tetap Sebenar Seunit"}</span>
            <div className="text-slate-800 text-xs font-semibold">
              {Q_act > 0 ? (
                <>
                  {f(totalOHTActual)} ÷ {fNum(Q_act)} = <strong className="text-slate-900">{f(actualFixedPerUnit)}</strong>
                </>
              ) : (
                <>
                  {f(totalOHTActual)} ÷ — = <strong className="text-slate-900">{f(0)}</strong>
                </>
              )}
            </div>
            <span className="text-slate-400 text-[10px] block font-sans">
              {Q_act > 0 && Q_std > 0
                ? (lang === "en"
                    ? `vs Std ${f(stdFixedPerUnit)} (${fixedPerUnitDiff <= 0 ? "-" : "+"}${f(Math.abs(fixedPerUnitDiff))})`
                    : `lwn. Piawai ${f(stdFixedPerUnit)} (${fixedPerUnitDiff <= 0 ? "-" : "+"}${f(Math.abs(fixedPerUnitDiff))})`)
                : (lang === "en" ? "Enter Actual Sales under Fixed Overhead to compute unit burden" : "Masukkan Jualan Sebenar di bahagian Kos Tetap")}
            </span>
          </div>

          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/60 space-y-1">
            <span className="text-slate-500 text-[10px] font-bold uppercase block">{lang === "en" ? "Actual Full Cost per Unit" : "Kos Penuh Sebenar Seunit"}</span>
            <div className="text-slate-800 text-xs font-semibold">
              {f(actualVariableCostPerBowl)} + {f(actualFixedPerUnit)} = <strong className="text-[#0b3c7a]">{f(actualCostPerUnit)}</strong>
            </div>
            <span className="text-slate-500 text-[10px] block font-sans">
              {lang === "en" ? "Actual Variable + Actual Fixed Burden per Unit" : "Kos Berubah Sebenar + Beban Kos Tetap Sebenar Seunit"}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 pt-1">
          <div className="p-3.5 bg-emerald-50/50 rounded-xl border border-emerald-200/70 space-y-1.5">
            <label
              htmlFor="act-rumusan-selling-price-input"
              className="text-[10px] font-mono font-bold uppercase text-emerald-800 block"
            >
              {lang === "en" ? "Actual Selling Price / Unit" : "Harga Jualan Sebenar Seunit"}
            </label>
            <div className="flex items-center gap-1.5 bg-white border border-emerald-200 focus-within:border-emerald-500 rounded-lg px-2.5 py-1.5">
              <span className="text-xs font-mono font-bold text-slate-400">{config.currency || "RM"}</span>
              <DecimalNumberInput
                id="act-rumusan-selling-price-input"
                min={0}
                step="any"
                fixedDecimals={2}
                disabled={isReadOnly}
                placeholder="7.00"
                value={hargaJualanSebenar}
                onChangeValue={(val) => onUpdateSalesConfig?.({ hargaJualanSebenar: val })}
                onKeyDown={(e) => handleInputEnterKey(e)}
                className="w-full bg-transparent font-mono font-bold text-slate-900 text-sm text-right outline-hidden tabular-nums"
              />
            </div>
            <span className="text-[10px] text-slate-500 block font-mono">
              {lang === "en" ? "Units sold:" : "Unit jualan:"} {fNum(Q_act)} {unitLabel}
            </span>
          </div>

          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/70 space-y-1">
            <span className="text-[10px] font-mono font-bold uppercase text-slate-500 block">
              {lang === "en" ? "Unit Margin & Net Profit" : "Margin & Untung Bersih Seunit"}
            </span>
            <div className={`text-sm font-mono font-extrabold tabular-nums ${actualNetProfitPerUnit >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
              {f(actualNetProfitPerUnit)} <span className="text-[10px] font-normal text-slate-500">/ {unitLabel}</span>
            </div>
            <span className="text-[10px] text-slate-500 block font-mono">
              {lang === "en" ? "Margin/unit:" : "Margin seunit:"} <strong className="text-slate-800">{f(actualMarginSeunit)}</strong> ({actualMarginPercent.toFixed(1)}%)
            </span>
          </div>

          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/70 space-y-1">
            <span className="text-[10px] font-mono font-bold uppercase text-slate-500 block">
              {lang === "en" ? "Actual Weekly Revenue" : "Jumlah Hasil Jualan Sebenar"}
            </span>
            <div className="text-sm font-mono font-extrabold text-slate-900 tabular-nums">
              {f(actualRevenue)}
            </div>
            <span className="text-[10px] text-slate-500 block font-mono">
              {fNum(Q_act)} × {f(hargaJualanSebenar)}
            </span>
          </div>

          <div className={`p-3.5 rounded-xl border space-y-1 ${actualNetProfit >= 0 ? "bg-emerald-50/70 border-emerald-200/80" : "bg-rose-50/70 border-rose-200/80"}`}>
            <span className={`text-[10px] font-mono font-bold uppercase block ${actualNetProfit >= 0 ? "text-emerald-800" : "text-rose-800"}`}>
              {lang === "en" ? "Weekly Net Profit / Loss" : "Untung / Rugi Bersih Mingguan"}
            </span>
            <div className={`text-sm font-mono font-extrabold tabular-nums ${actualNetProfit >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
              {f(actualNetProfit)}
            </div>
            <span className="text-[10px] text-slate-600 block font-mono">
              {actualNetMarginPercent.toFixed(1)}% {lang === "en" ? "net margin" : "margin bersih"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
