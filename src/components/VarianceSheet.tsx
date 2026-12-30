/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import {
  BahanMentah,
  BuruhLangsung,
  OverheadBerubah,
  OverheadTetap,
  KonfigurasiSistem,
  VarianceStatusCode,
} from "../types";
import {
  analisisVariansBahan,
  analisisVariansBuruh,
  analisisVariansOverheadBerubah,
  analisisVariansOverheadTetap,
  resolveActualBatchOutput,
  resolveStandardLaborEntry,
  resolveActualLaborItem,
  getVarianceCode,
  decAdd,
  decSub,
  safeNum,
} from "../utils/costCalculations";
import { Flame, ShieldAlert, BadgeCheck, Lightbulb, Layers, Clock, MinusCircle } from "lucide-react";
import { Language, getTranslation, getStoredLanguage, formatUnitLabel } from "../utils/i18n";
import {
  FINANCIAL_COLORS,
  formatCurrencyRM,
  roundToPrecision,
} from "../utils/financialColors";

interface VarianceSheetProps {
  config: KonfigurasiSistem;
  bahanMentah: BahanMentah[];
  buruhLangsung: BuruhLangsung[];
  overheadBerubah: OverheadBerubah[];
  overheadTetap: OverheadTetap[];
  systemLang?: Language;
}

export default function VarianceSheet({
  config,
  bahanMentah,
  buruhLangsung,
  overheadBerubah,
  overheadTetap,
  systemLang,
}: VarianceSheetProps) {
  const lang: Language = systemLang || config.language || getStoredLanguage();
  const t = getTranslation(lang);
  const f = (val: number) => formatCurrencyRM(val, config.currency || "RM");
  const fDiff = (val: number) => {
    if (Math.abs(val) <= 0.00001) return `${config.currency || "RM"} 0.00`;
    if (val > 0) return `+${formatCurrencyRM(val, config.currency || "RM")}`;
    return formatCurrencyRM(val, config.currency || "RM");
  };
  const fMeaning = (val: number) => {
    if (Math.abs(val) <= 0.00001) {
      return lang === "en" ? "Same as budget" : "Sama seperti bajet";
    }
    if (val > 0) {
      return lang === "en" ? `Saved ${f(val)}` : `Jimat ${f(val)}`;
    }
    return lang === "en" ? `More expensive by ${f(Math.abs(val))}` : `Lebih mahal ${f(Math.abs(val))}`;
  };
  const unitLabel = formatUnitLabel(config.unitProduk, lang);

  const Q_act = Math.max(0, safeNum(config.kuantitiSebenarDijual));
  const batchQtyStd = Math.max(1, safeNum(config.kuantitiPengeluaranPiawai ?? 1));
  const { batchQtyAct, hasExplicitActualBatch } = resolveActualBatchOutput(config);

  const totalStdHoursBatch = buruhLangsung.reduce(
    (sum, item) => decAdd(sum, resolveStandardLaborEntry(item).totalHours),
    0
  );
  const totalActHoursBatch = buruhLangsung.reduce(
    (sum, item) =>
      decAdd(
        sum,
        resolveActualLaborItem(item, batchQtyStd, batchQtyAct, Q_act, hasExplicitActualBatch).batchHours
      ),
    0
  );

  // Perform computations (Strict Standard Cost - Actual Cost sign convention: + = F, - = U, 0 = Z)
  const variansBahanList = analisisVariansBahan(
    Q_act,
    bahanMentah,
    batchQtyStd,
    hasExplicitActualBatch ? batchQtyAct : undefined
  );
  const variansBuruhList = analisisVariansBuruh(
    Q_act,
    buruhLangsung,
    batchQtyStd,
    hasExplicitActualBatch ? batchQtyAct : undefined
  );
  const variansOHBList = analisisVariansOverheadBerubah(
    Q_act,
    overheadBerubah,
    batchQtyStd,
    hasExplicitActualBatch ? batchQtyAct : undefined,
    totalStdHoursBatch,
    totalActHoursBatch
  );
  const variansOHTList = analisisVariansOverheadTetap(overheadTetap);

  // Totals for summary cards (Standard - Actual)
  const totalMPV = roundToPrecision(variansBahanList.reduce((sum, item) => decAdd(sum, item.variansHarga), 0), 6);
  const totalMQV = roundToPrecision(variansBahanList.reduce((sum, item) => decAdd(sum, item.variansPenggunaan), 0), 6);
  const totalDMV = roundToPrecision(variansBahanList.reduce((sum, item) => decAdd(sum, item.variansJumlah), 0), 6);

  const totalLRV = roundToPrecision(variansBuruhList.reduce((sum, item) => decAdd(sum, item.variansKadar), 0), 6);
  const totalLEV = roundToPrecision(variansBuruhList.reduce((sum, item) => decAdd(sum, item.variansKecekapan), 0), 6);
  const totalDLV = roundToPrecision(variansBuruhList.reduce((sum, item) => decAdd(sum, item.variansJumlah), 0), 6);

  const totalVOHV = roundToPrecision(variansOHBList.reduce((sum, item) => decAdd(sum, item.variansSimbahan), 0), 6);
  const totalFOHV = roundToPrecision(variansOHTList.reduce((sum, item) => decAdd(sum, item.variansPerbelanjaan), 0), 6);

  // Overarching Net Cost Variance (Standard - Actual)
  const totalNetVariance = roundToPrecision(decAdd(totalDMV, totalDLV, totalVOHV, totalFOHV), 6);

  // Direct Standard vs Actual Cost Comparisons (Variance = Standard - Actual)
  const stdMatCost = roundToPrecision(variansBahanList.reduce((sum, item) => decAdd(sum, item.kosStandardDibenarkan), 0), 6);
  const actMatCost = roundToPrecision(variansBahanList.reduce((sum, item) => decAdd(sum, item.kosSebenar), 0), 6);
  const diffMatCost = roundToPrecision(decSub(stdMatCost, actMatCost), 6);

  const stdLabCost = roundToPrecision(variansBuruhList.reduce((sum, item) => decAdd(sum, item.kosStandardDibenarkan), 0), 6);
  const actLabCost = roundToPrecision(variansBuruhList.reduce((sum, item) => decAdd(sum, item.kosSebenar), 0), 6);
  const diffLabCost = roundToPrecision(decSub(stdLabCost, actLabCost), 6);

  const stdOHBCost = roundToPrecision(variansOHBList.reduce((sum, item) => decAdd(sum, item.kosStandardDibenarkan), 0), 6);
  const actOHBCost = roundToPrecision(variansOHBList.reduce((sum, item) => decAdd(sum, item.kosSebenar), 0), 6);
  const diffOHBCost = roundToPrecision(decSub(stdOHBCost, actOHBCost), 6);

  const stdOHTCost = roundToPrecision(variansOHTList.reduce((sum, item) => decAdd(sum, item.stdKosMingguan), 0), 6);
  const actOHTCost = roundToPrecision(variansOHTList.reduce((sum, item) => decAdd(sum, item.sebenarKosJumlah), 0), 6);
  const diffOHTCost = roundToPrecision(decSub(stdOHTCost, actOHTCost), 6);

  const stdOHCost = roundToPrecision(decAdd(stdOHBCost, stdOHTCost), 6);
  const actOHCost = roundToPrecision(decAdd(actOHBCost, actOHTCost), 6);
  const diffOHCost = roundToPrecision(decSub(stdOHCost, actOHCost), 6);

  const totalStdProdCost = roundToPrecision(decAdd(stdMatCost, stdLabCost, stdOHCost), 6);
  const totalActProdCost = roundToPrecision(decAdd(actMatCost, actLabCost, actOHCost), 6);
  const diffTotalProdCost = roundToPrecision(decSub(totalStdProdCost, totalActProdCost), 6);

  const varTextClass = (val: number) => {
    if (val > 0.00001) return "text-emerald-600 dark:text-emerald-400";
    if (val < -0.00001) return "text-rose-600 dark:text-rose-400";
    return "text-amber-600 dark:text-amber-400";
  };

  const varTextStrongClass = (val: number) => {
    if (val > 0.00001) return "text-emerald-700 dark:text-emerald-400";
    if (val < -0.00001) return "text-rose-700 dark:text-rose-400";
    return "text-amber-700 dark:text-amber-400";
  };

  const varPillClass = (val: number) => {
    if (val > 0.00001) return "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300";
    if (val < -0.00001) return "bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300";
    return "bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300";
  };

  const varCardColor = (val: number) => {
    if (val > 0.00001) return FINANCIAL_COLORS.GREEN;
    if (val < -0.00001) return FINANCIAL_COLORS.RED;
    return FINANCIAL_COLORS.AMBER;
  };

  const Badge = ({ condition }: { condition: VarianceStatusCode }) => {
    if (condition === "F") {
      return (
        <span
          style={{
            color: FINANCIAL_COLORS.GREEN,
            borderColor: "rgba(22, 163, 74, 0.3)",
            backgroundColor: "rgba(22, 163, 74, 0.08)",
          }}
          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono font-bold rounded-md border shadow-2xs whitespace-nowrap"
        >
          <BadgeCheck className="w-3 h-3 shrink-0 text-[#16A34A]" />
          <span>{lang === "en" ? "Favourable" : "Menguntungkan"}</span>
        </span>
      );
    }
    if (condition === "Z") {
      return (
        <span
          style={{
            color: FINANCIAL_COLORS.AMBER,
            borderColor: "rgba(217, 119, 6, 0.3)",
            backgroundColor: "rgba(217, 119, 6, 0.08)",
          }}
          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono font-bold rounded-md border shadow-2xs whitespace-nowrap"
        >
          <MinusCircle className="w-3 h-3 shrink-0 text-[#D97706]" />
          <span>{lang === "en" ? "No Variance" : "Tiada Varians"}</span>
        </span>
      );
    }
    return (
      <span
        style={{
          color: FINANCIAL_COLORS.RED,
          borderColor: "rgba(220, 38, 38, 0.3)",
          backgroundColor: "rgba(220, 38, 38, 0.08)",
        }}
        className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono font-bold rounded-md border shadow-2xs whitespace-nowrap"
      >
        <ShieldAlert className="w-3 h-3 shrink-0 text-[#DC2626]" />
        <span>{lang === "en" ? "Unfavourable" : "Tidak Menguntungkan"}</span>
      </span>
    );
  };

  const isNetFavorable = totalNetVariance > 0.00001;
  const isNetNeutral = Math.abs(totalNetVariance) <= 0.00001;

  return (
    <div className="space-y-5 sm:space-y-6 animate-fadeIn">
      {/* 1. EXECUTIVE HEADER BANNER */}
      <div className="bg-white dark:bg-[#132238] rounded-3xl p-5 sm:p-7 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-1">
          <h2 className="screen-title text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <Flame className="w-5 h-5 text-amber-500" />
            <span>{t.variance.title}</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-2xl leading-relaxed">
            {lang === "en"
              ? `Flexible budget variance analysis for ${Q_act} ${unitLabel}: variable costs compare (Standard Cost per Unit × Actual Units) − Actual Cost, while fixed costs compare Total Weekly Standard − Total Weekly Actual.`
              : `Analisis varians berasaskan bajet fleksibel bagi ${Q_act} ${unitLabel}: kos berubah dibandingkan melalui (Kos Piawai seunit × Unit Sebenar) − Kos Sebenar, manakala kos tetap membandingkan Jumlah Kos Tetap Piawai Mingguan − Jumlah Kos Tetap Sebenar Mingguan.`}
          </p>
        </div>

        {/* Big Overall Cost Status Pill */}
        <div
          style={{
            backgroundColor: isNetFavorable ? "rgba(22, 163, 74, 0.1)" : isNetNeutral ? "rgba(217, 119, 6, 0.1)" : "rgba(220, 38, 38, 0.1)",
            borderColor: isNetFavorable ? "rgba(22, 163, 74, 0.35)" : isNetNeutral ? "rgba(217, 119, 6, 0.35)" : "rgba(220, 38, 38, 0.35)",
          }}
          className="p-5 rounded-2xl border flex items-center gap-5 shrink-0"
        >
          <div>
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 font-bold block uppercase tracking-wider">
              {lang === "en" ? "Net Cost Variance" : "Jumlah Varians Kos"}
            </span>
            <span
              style={{
                color: isNetFavorable ? FINANCIAL_COLORS.GREEN : isNetNeutral ? FINANCIAL_COLORS.AMBER : FINANCIAL_COLORS.RED,
              }}
              className="text-2xl font-display font-extrabold font-mono tabular-nums block"
            >
              {fDiff(totalNetVariance)}
            </span>
            <span
              style={{
                color: isNetFavorable ? FINANCIAL_COLORS.GREEN : isNetNeutral ? FINANCIAL_COLORS.AMBER : FINANCIAL_COLORS.RED,
              }}
              className="text-xs font-semibold block mt-0.5"
            >
              {fMeaning(totalNetVariance)}
            </span>
          </div>
          <div className="border-l border-slate-200 dark:border-slate-700 pl-4">
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 font-bold block uppercase tracking-wider">
              {lang === "en" ? "Overall Status" : "Status keseluruhan"}
            </span>
            <span
              style={{
                color: isNetFavorable ? FINANCIAL_COLORS.GREEN : isNetNeutral ? FINANCIAL_COLORS.AMBER : FINANCIAL_COLORS.RED,
              }}
              className="text-xs font-mono font-bold block uppercase mt-1"
            >
              {isNetFavorable
                ? (lang === "en" ? "FAVOURABLE (SAVINGS)" : "MENGUNTUNGKAN (PENJIMATAN)")
                : isNetNeutral
                ? (lang === "en" ? "NO VARIANCE (ON BUDGET)" : "TIADA VARIANS (MENEPATI BAJET)")
                : (lang === "en" ? "UNFAVOURABLE (OVER BUDGET)" : "TIDAK MENGUNTUNGKAN (LEBIH BAJET)")}
            </span>
          </div>
        </div>
      </div>

      {/* 2. SUMMARY METRIC CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        
        {/* DMV Card */}
        <div className="p-5 bg-white dark:bg-[#132238] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-mono font-bold text-slate-500 dark:text-slate-400 tracking-wider">{t.variance.directMaterialsTitle}</span>
            <Layers className="w-4 h-4 text-blue-600" />
          </div>
          <div
            style={{ color: varCardColor(totalDMV) }}
            className="space-y-0.5"
          >
            <div className="text-xl font-display font-extrabold font-mono tabular-nums">
              {fDiff(totalDMV)}
            </div>
            <div className="text-xs font-semibold">
              {fMeaning(totalDMV)}
            </div>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-col gap-1 font-mono pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span>{lang === "en" ? "Material Price Variance:" : "Varians Harga Bahan:"}</span>
              <span className="tabular-nums whitespace-nowrap">{fDiff(totalMPV)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>{lang === "en" ? "Material Quantity Variance:" : "Varians Kuantiti Bahan:"}</span>
              <span className="tabular-nums whitespace-nowrap">{fDiff(totalMQV)}</span>
            </div>
          </div>
        </div>

        {/* DLV Card */}
        <div className="p-5 bg-white dark:bg-[#132238] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-mono font-bold text-slate-500 dark:text-slate-400 tracking-wider">{t.variance.directLaborTitle}</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div
            style={{ color: varCardColor(totalDLV) }}
            className="space-y-0.5"
          >
            <div className="text-xl font-display font-extrabold font-mono tabular-nums">
              {fDiff(totalDLV)}
            </div>
            <div className="text-xs font-semibold">
              {fMeaning(totalDLV)}
            </div>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-col gap-1 font-mono pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span>{lang === "en" ? "Labour Rate Variance:" : "Varians Kadar Buruh:"}</span>
              <span className="tabular-nums whitespace-nowrap">{fDiff(totalLRV)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>{lang === "en" ? "Labour Efficiency Variance:" : "Varians Kecekapan Buruh:"}</span>
              <span className="tabular-nums whitespace-nowrap">{fDiff(totalLEV)}</span>
            </div>
          </div>
        </div>

        {/* Overhead Card (Variable MOH + Fixed Overhead) */}
        <div className="p-5 bg-white dark:bg-[#132238] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-mono font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {variansOHBList.length > 0
                ? (lang === "en" ? "Overhead (Manufacturing + Fixed)" : "Overhed (Pengeluaran + Tetap)")
                : t.variance.fixedOverheadTitle}
            </span>
            <ShieldAlert className="w-4 h-4 text-sky-600" />
          </div>
          <div
            style={{ color: varCardColor(variansOHBList.length > 0 ? diffOHCost : totalFOHV) }}
            className="space-y-0.5"
          >
            <div className="text-xl font-display font-extrabold font-mono tabular-nums">
              {fDiff(variansOHBList.length > 0 ? diffOHCost : totalFOHV)}
            </div>
            <div className="text-xs font-semibold">
              {fMeaning(variansOHBList.length > 0 ? diffOHCost : totalFOHV)}
            </div>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-1">
            {variansOHBList.length > 0 ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span>{lang === "en" ? "Manufacturing Overhead:" : "Overhed Pengeluaran:"}</span>
                  <span className="tabular-nums whitespace-nowrap">{fDiff(totalVOHV)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>{lang === "en" ? "Fixed Overhead:" : "Overhed Tetap:"}</span>
                  <span className="tabular-nums whitespace-nowrap">{fDiff(totalFOHV)}</span>
                </div>
              </>
            ) : (
              <span>{t.variance.fixedOverheadSub}</span>
            )}
          </div>
        </div>

      </div>

      {/* EXECUTIVE DIRECT COMPARISON TABLE (Standard vs Actual Production Costs) */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 sm:px-5 sm:py-4 border-b border-slate-200/80 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#0b3c7a]"></span>
              <h3 className="font-display font-bold text-slate-900 text-base">
                {lang === "en" ? "Executive Production Cost Variance Summary" : "Ringkasan Analisis Varians Kos Pengeluaran Piawai lwn. Sebenar"}
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === "en"
                ? `Direct comparison of standard budgeted production costs against actual costs incurred for ${Q_act} ${unitLabel}.`
                : `Perbandingan langsung antara kos piawai dengan kos sebenar yang dibelanjakan bagi kuantiti jualan ${Q_act} ${unitLabel}.`}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] font-mono text-slate-500 font-bold uppercase">{lang === "en" ? "Net Status:" : "Status Bersih:"}</span>
            <Badge condition={getVarianceCode(diffTotalProdCost)} />
          </div>
        </div>

        <div className="overflow-x-auto sm:overflow-visible">
          <table className="w-full sm:table-fixed text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-[10px] font-mono text-slate-500 uppercase bg-slate-100/70">
                <th className="py-2.5 pl-4 pr-2 font-bold w-[32%]">{lang === "en" ? "Cost Component" : "Komponen Kos Pengeluaran"}</th>
                <th className="py-2.5 px-2 font-bold text-right w-[15%]">{lang === "en" ? "Standard Cost" : "Kos Piawai"}</th>
                <th className="py-2.5 px-2 font-bold text-right w-[15%]">{lang === "en" ? "Actual Cost" : "Kos Sebenar"}</th>
                <th className="py-2.5 px-2 font-bold text-right w-[20%]">{lang === "en" ? "Cost Variance" : "Varians Kos"}</th>
                <th className="py-2.5 pl-2 pr-4 font-bold text-center w-[18%]">{lang === "en" ? "Status" : "Status"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono text-xs">
              {/* 1. Kos Bahan Mentah */}
              <tr className="hover:bg-slate-50/50 transition-colors">
                <td className="py-2.5 pl-4 pr-2 font-sans font-bold text-slate-800">
                  {lang === "en" ? "Direct Material Cost" : "Kos Bahan Langsung"}
                </td>
                <td className="py-2.5 px-2 text-right tabular-nums text-slate-700 whitespace-nowrap">
                  {f(stdMatCost)}
                </td>
                <td className="py-2.5 px-2 text-right tabular-nums text-slate-900 font-semibold whitespace-nowrap">
                  {f(actMatCost)}
                </td>
                <td className={`py-2.5 px-2 text-right tabular-nums font-bold whitespace-nowrap ${varTextStrongClass(diffMatCost)}`}>
                  {fDiff(diffMatCost)}
                </td>
                <td className="py-2.5 pl-2 pr-4 text-center">
                  <Badge condition={getVarianceCode(diffMatCost)} />
                </td>
              </tr>

              {/* 2. Kos Upah Pekerja / Buruh Langsung */}
              <tr className="hover:bg-slate-50/50 transition-colors">
                <td className="py-2.5 pl-4 pr-2 font-sans font-bold text-slate-800">
                  {lang === "en" ? "Direct Labour Cost" : "Kos Buruh Langsung"}
                </td>
                <td className="py-2.5 px-2 text-right tabular-nums text-slate-700 whitespace-nowrap">
                  {f(stdLabCost)}
                </td>
                <td className="py-2.5 px-2 text-right tabular-nums text-slate-900 font-semibold whitespace-nowrap">
                  {f(actLabCost)}
                </td>
                <td className={`py-2.5 px-2 text-right tabular-nums font-bold whitespace-nowrap ${varTextStrongClass(diffLabCost)}`}>
                  {fDiff(diffLabCost)}
                </td>
                <td className="py-2.5 pl-2 pr-4 text-center">
                  <Badge condition={getVarianceCode(diffLabCost)} />
                </td>
              </tr>

              {/* 3. Kos Overhed */}
              <tr className="hover:bg-slate-50/50 transition-colors">
                <td className="py-2.5 pl-4 pr-2 font-sans font-bold text-slate-800">
                  {variansOHBList.length > 0
                    ? (lang === "en" ? "Manufacturing & Fixed Overhead" : "Overhed Pengeluaran & Kos Tetap")
                    : (lang === "en" ? "Fixed Overhead" : "Kos Tetap")}
                </td>
                <td className="py-2.5 px-2 text-right tabular-nums text-slate-700 whitespace-nowrap">
                  {f(stdOHCost)}
                </td>
                <td className="py-2.5 px-2 text-right tabular-nums text-slate-900 font-semibold whitespace-nowrap">
                  {f(actOHCost)}
                </td>
                <td className={`py-2.5 px-2 text-right tabular-nums font-bold whitespace-nowrap ${varTextStrongClass(diffOHCost)}`}>
                  {fDiff(diffOHCost)}
                </td>
                <td className="py-2.5 pl-2 pr-4 text-center">
                  <Badge condition={getVarianceCode(diffOHCost)} />
                </td>
              </tr>

              {/* 4. Jumlah Kos Pengeluaran */}
              <tr className="bg-slate-100/70 font-bold text-xs border-t-2 border-slate-300">
                <td className="py-3 pl-4 pr-2 font-sans text-slate-950 uppercase tracking-tight">
                  {lang === "en" ? "Total Production Cost" : "Jumlah Kos Pengeluaran"}
                </td>
                <td className="py-3 px-2 text-right tabular-nums text-slate-900 whitespace-nowrap">
                  {f(totalStdProdCost)}
                </td>
                <td className="py-3 px-2 text-right tabular-nums text-slate-950 whitespace-nowrap">
                  {f(totalActProdCost)}
                </td>
                <td className={`py-3 px-2 text-right tabular-nums text-sm whitespace-nowrap ${varTextStrongClass(diffTotalProdCost)}`}>
                  <div>{fDiff(diffTotalProdCost)}</div>
                  <div className="text-[11px] font-sans font-semibold whitespace-normal leading-tight mt-0.5">
                    {fMeaning(diffTotalProdCost)}
                  </div>
                </td>
                <td className="py-3 pl-2 pr-4 text-center">
                  <Badge condition={getVarianceCode(diffTotalProdCost)} />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. SECTION 1: BAHAN MENTAH LANGSUNG VARIANS */}
      <div className="bg-white dark:bg-[#0c182b] rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="p-4 sm:px-5 sm:py-4 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-[#101c30] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-slate-900 dark:text-slate-100 text-base">
              {lang === "en" ? "1. Direct Material Variances" : "1. Varians Kos Bahan Langsung"}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {lang === "en"
                ? `Flexible budget: (Standard material cost per unit × ${Q_act} actual ${unitLabel}) − Actual cost. Measures price and total variance fairly even when sales volume changes.`
                : `Bajet fleksibel: (Kos bahan piawai seunit × ${Q_act} ${unitLabel} sebenar) − Kos sebenar. Perbandingan kekal adil walaupun kuantiti jualan berubah.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="px-2.5 py-1 text-xs font-mono font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#132238] text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
              {lang === "en" ? "Standard Cost:" : "Kos Piawai:"} {f(stdMatCost)}
            </span>
            <span className="px-2.5 py-1 text-xs font-mono font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#132238] text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
              {lang === "en" ? "Actual Cost:" : "Kos Sebenar:"} {f(actMatCost)}
            </span>
            <span className={`px-2.5 py-1 text-xs font-mono font-bold rounded-xl border tabular-nums whitespace-nowrap ${varPillClass(diffMatCost)}`}>
              {lang === "en" ? "Total Variance:" : "Jumlah Varians Bahan:"} {fDiff(diffMatCost)} · {fMeaning(diffMatCost)}
            </span>
          </div>
        </div>

        {/* Desktop Table View — 100% width, zero horizontal scroll */}
        <div className="hidden sm:block overflow-visible">
          <table className="w-full table-fixed text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/80 dark:border-slate-800 text-[10px] leading-tight font-mono text-slate-500 uppercase bg-slate-50/40 dark:bg-slate-800/40">
                <th className="py-2.5 pl-4 pr-2 font-semibold w-[28%]">{lang === "en" ? "Direct Material" : "Bahan Langsung"}</th>
                <th className="py-2.5 px-2 font-semibold text-right w-[13%]">{lang === "en" ? "Flexible Budget (RM)" : "Bajet Fleksibel (RM)"}</th>
                <th className="py-2.5 px-2 font-semibold text-right w-[13%]">{lang === "en" ? "Actual (RM)" : "Kos Sebenar (RM)"}</th>
                <th className="py-2.5 px-2 font-semibold text-center w-[14%]">{lang === "en" ? "Price Var." : "Varians Harga"}</th>
                <th className="py-2.5 px-2 font-semibold text-right w-[15%]">{lang === "en" ? "Total Var. (RM)" : "Jumlah Varians (RM)"}</th>
                <th className="py-2.5 pl-2 pr-4 font-semibold text-center w-[17%]">{t.common.status}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {variansBahanList.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50 transition-colors">
                  <td className="py-1.5 pl-4 pr-2 font-medium text-slate-800 dark:text-slate-200">
                    <div className="font-semibold text-xs text-slate-900 dark:text-slate-100 leading-tight truncate" title={item.nama}>
                      {item.nama}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono leading-tight truncate">
                      {lang === "en" ? "Std:" : "Piawai:"} {f(item.stdHargaPerUnit)} | {lang === "en" ? "Act:" : "Sebenar:"} {f(item.sebenarHargaPerUnit)}
                    </div>
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                    {f(item.kosStandardDibenarkan)}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                    {f(item.kosSebenar)}
                  </td>
                  <td className="py-1.5 px-2 text-center font-mono">
                    <div className={`text-xs font-bold tabular-nums whitespace-nowrap leading-tight ${varTextClass(item.variansHarga)}`}>
                      {fDiff(item.variansHarga)}
                    </div>
                    <div className="text-[10px] text-slate-500 font-sans leading-tight mt-0.5">
                      {lang === "en"
                        ? "(Standard Price − Actual Price) × Actual Quantity"
                        : "(Harga Piawai − Harga Sebenar) × Kuantiti Sebenar"}
                    </div>
                  </td>
                  <td className={`py-1.5 px-2 text-right font-mono text-xs font-extrabold bg-slate-50/30 dark:bg-slate-800/20 tabular-nums whitespace-nowrap ${varTextClass(item.variansJumlah)}`}>
                    {fDiff(item.variansJumlah)}
                  </td>
                  <td className="py-1.5 pl-2 pr-4 text-center">
                    <Badge condition={item.keadaanJumlah} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100/80 dark:bg-slate-800/70 border-t-2 border-slate-200 dark:border-slate-700 font-mono text-xs font-bold">
                <td className="py-2.5 pl-4 pr-2 font-sans text-slate-900 dark:text-white uppercase tracking-tight">
                  {lang === "en" ? "Total Direct Material Cost" : "Jumlah Kos Bahan Langsung"}
                </td>
                <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap text-slate-800 dark:text-slate-200">
                  {f(stdMatCost)}
                </td>
                <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap text-slate-950 dark:text-white">
                  {f(actMatCost)}
                </td>
                <td className={`py-2.5 px-2 text-center tabular-nums whitespace-nowrap ${varTextClass(totalMPV)}`}>
                  {fDiff(totalMPV)}
                </td>
                <td className={`py-2.5 px-2 text-right tabular-nums whitespace-nowrap text-sm font-extrabold ${varTextClass(diffMatCost)}`}>
                  {fDiff(diffMatCost)}
                </td>
                <td className="py-2.5 pl-2 pr-4 text-center">
                  <Badge condition={getVarianceCode(diffMatCost)} />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Mobile Stacked Card View for DMV (< 640px) */}
        <div className="block sm:hidden p-3.5 space-y-3.5">
          {variansBahanList.map((item) => (
            <div key={item.id} className="p-4 bg-slate-50/70 dark:bg-[#101c30] rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">{item.nama}</span>
                <Badge condition={item.keadaanJumlah} />
              </div>
              
              <div className="text-[11px] text-slate-500 font-mono space-y-0.5">
                <div>{t.actualSheet.stdLabel} {item.stdKuantitiPerUnit} {item.unit} · {f(item.stdHargaPerUnit)}/{item.unit}</div>
                <div>{lang === "en" ? "Act:" : "Sebenar:"} {item.sebenarKuantitiJumlah} {item.unit} · {f(item.sebenarHargaPerUnit)}/{item.unit}</div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-center pt-2 border-t border-slate-200/60 dark:border-slate-800">
                <div className="p-2.5 bg-white dark:bg-[#132238] rounded-xl border border-slate-100 dark:border-slate-700/60">
                  <span className="text-[10px] font-mono font-bold text-slate-400 uppercase block">{lang === "en" ? "Standard Cost" : "Kos Piawai"}</span>
                  <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                    {f(item.kosStandardDibenarkan)}
                  </span>
                </div>
                <div className="p-2.5 bg-white dark:bg-[#132238] rounded-xl border border-slate-100 dark:border-slate-700/60">
                  <span className="text-[10px] font-mono font-bold text-slate-400 uppercase block">{lang === "en" ? "Actual Cost" : "Kos Sebenar"}</span>
                  <span className="text-xs font-mono font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                    {f(item.kosSebenar)}
                  </span>
                </div>
              </div>

              <div className="p-2.5 bg-white dark:bg-[#132238] rounded-xl border border-slate-100 dark:border-slate-700/60 flex items-center justify-between">
                <span className="text-[10px] font-mono font-bold text-slate-400 uppercase">{t.variance.mpvLabel}</span>
                <span className={`text-xs font-mono font-bold tabular-nums whitespace-nowrap ${varTextClass(item.variansHarga)}`}>
                  {fDiff(item.variansHarga)}
                </span>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-slate-800">
                <span className="text-xs text-slate-500 font-medium">{lang === "en" ? "Net Material Variance" : "Jumlah Varians"}</span>
                <span className={`font-mono font-extrabold text-sm tabular-nums whitespace-nowrap ${varTextClass(item.variansJumlah)}`}>
                  {fDiff(item.variansJumlah)}
                </span>
              </div>
            </div>
          ))}

          {/* Mobile Totals Card */}
          <div className="p-4 bg-slate-100/90 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-slate-900 dark:text-white">
                {lang === "en" ? "Total Direct Material Cost" : "Jumlah Kos Bahan Langsung"}
              </span>
              <Badge condition={getVarianceCode(diffMatCost)} />
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1 font-mono text-xs">
              <div>
                <span className="text-[10px] text-slate-500 block uppercase">{lang === "en" ? "Standard" : "Kos Piawai"}</span>
                <span className="font-bold text-slate-800 dark:text-slate-200 tabular-nums">{f(stdMatCost)}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block uppercase">{lang === "en" ? "Actual" : "Kos Sebenar"}</span>
                <span className="font-bold text-slate-950 dark:text-white tabular-nums">{f(actMatCost)}</span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-500 block uppercase">{lang === "en" ? "Variance" : "Varians"}</span>
                <span className={`font-extrabold tabular-nums ${varTextClass(diffMatCost)}`}>
                  {fDiff(diffMatCost)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 4. SECTION 2: BURUH LANGSUNG VARIANS */}
      <div className="bg-white dark:bg-[#0c182b] rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="p-4 sm:px-5 sm:py-4 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-[#101c30] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-slate-900 dark:text-slate-100 text-base">
              {lang === "en" ? "2. Direct Labour Variances" : "2. Varians Kos Buruh Langsung"}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {lang === "en"
                ? `Flexible budget: (Standard labour cost per unit × ${Q_act} actual ${unitLabel}) − Actual cost. Splits rate and efficiency deviations fairly for actual volume.`
                : `Bajet fleksibel: (Kos buruh piawai seunit × ${Q_act} ${unitLabel} sebenar) − Kos sebenar. Memisahkan varians kadar upah dan kecekapan masa mengikut keluaran sebenar.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="px-2.5 py-1 text-xs font-mono font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#132238] text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
              {lang === "en" ? "Standard Cost:" : "Kos Piawai:"} {f(stdLabCost)}
            </span>
            <span className="px-2.5 py-1 text-xs font-mono font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#132238] text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
              {lang === "en" ? "Actual Cost:" : "Kos Sebenar:"} {f(actLabCost)}
            </span>
            <span className={`px-2.5 py-1 text-xs font-mono font-bold rounded-xl border whitespace-nowrap tabular-nums ${varPillClass(diffLabCost)}`}>
              {lang === "en" ? "Total Labour Variance:" : "Jumlah Varians Buruh:"} {fDiff(diffLabCost)} · {fMeaning(diffLabCost)}
            </span>
          </div>
        </div>

        {/* Desktop Table View — 100% width, zero horizontal scroll */}
        <div className="hidden sm:block overflow-visible">
          <table className="w-full table-fixed text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/80 dark:border-slate-800 text-[10px] leading-tight font-mono text-slate-500 uppercase bg-slate-50/40 dark:bg-slate-800/40">
                <th className="py-2.5 pl-4 pr-2 font-semibold w-[22%]">{lang === "en" ? "Labour Task" : "Tugasan Buruh"}</th>
                <th className="py-2.5 px-2 font-semibold text-right w-[11%]">{lang === "en" ? "Flexible Budget (RM)" : "Bajet Fleksibel (RM)"}</th>
                <th className="py-2.5 px-2 font-semibold text-right w-[11%]">{lang === "en" ? "Actual (RM)" : "Kos Sebenar (RM)"}</th>
                <th className="py-2.5 px-2 font-semibold text-center w-[13%]">{lang === "en" ? "Rate Var." : "Varians Kadar"}</th>
                <th className="py-2.5 px-2 font-semibold text-center w-[13%]">{lang === "en" ? "Efficiency Var." : "Varians Kecekapan"}</th>
                <th className="py-2.5 px-2 font-semibold text-right w-[13%]">{lang === "en" ? "Total Labour Variance (RM)" : "Jumlah Varians (RM)"}</th>
                <th className="py-2.5 pl-2 pr-4 font-semibold text-center w-[17%]">{t.common.status}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {variansBuruhList.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50 transition-colors">
                  <td className="py-2 pl-4 pr-2 font-medium text-slate-800 dark:text-slate-200">
                    <div className="font-semibold text-xs text-slate-900 dark:text-slate-100 leading-tight truncate" title={item.nama}>
                      {item.nama}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono leading-tight truncate">
                      {lang === "en" ? "Std:" : "Piawai:"} {f(item.stdKadarPerJam)}{t.variance.perHr} | {lang === "en" ? "Act:" : "Sebenar:"} {f(item.sebenarKadarPerJam)}{t.variance.perHr}
                    </div>
                  </td>
                  <td className="py-2 px-2 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                    {f(item.kosStandardDibenarkan)}
                  </td>
                  <td className="py-2 px-2 text-right font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                    {f(item.kosSebenar)}
                  </td>
                  <td className="py-2 px-2 text-center font-mono">
                    <div className={`text-xs font-bold tabular-nums whitespace-nowrap leading-tight ${varTextClass(item.variansKadar)}`}>
                      {fDiff(item.variansKadar)}
                    </div>
                    <div className="text-[10px] text-slate-500 font-sans leading-tight mt-0.5">
                      {lang === "en"
                        ? "(Standard Rate − Actual Rate) × Actual Hours"
                        : "(Kadar Piawai − Kadar Sebenar) × Jam Sebenar"}
                    </div>
                  </td>
                  <td className="py-2 px-2 text-center font-mono">
                    <div className={`text-xs font-bold tabular-nums whitespace-nowrap leading-tight ${varTextClass(item.variansKecekapan)}`}>
                      {fDiff(item.variansKecekapan)}
                    </div>
                    <div className="text-[10px] text-slate-500 font-sans leading-tight mt-0.5">
                      {lang === "en"
                        ? "(Standard Hours − Actual Hours) × Standard Rate"
                        : "(Jam Piawai − Jam Sebenar) × Kadar Piawai"}
                    </div>
                  </td>
                  <td className={`py-2 px-2 text-right font-mono text-xs font-extrabold bg-slate-50/30 dark:bg-slate-800/20 tabular-nums whitespace-nowrap ${varTextClass(item.variansJumlah)}`}>
                    {fDiff(item.variansJumlah)}
                  </td>
                  <td className="py-2 pl-2 pr-4 text-center">
                    <Badge condition={item.keadaanJumlah} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100/80 dark:bg-slate-800/70 border-t-2 border-slate-200 dark:border-slate-700 font-mono text-xs font-bold">
                <td className="py-2.5 pl-4 pr-2 font-sans text-slate-900 dark:text-white uppercase tracking-tight">
                  {lang === "en" ? "Total Direct Labour Cost" : "Jumlah Kos Buruh Langsung"}
                </td>
                <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap text-slate-800 dark:text-slate-200">
                  {f(stdLabCost)}
                </td>
                <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap text-slate-950 dark:text-white">
                  {f(actLabCost)}
                </td>
                <td className={`py-2.5 px-2 text-center tabular-nums whitespace-nowrap ${varTextClass(totalLRV)}`}>
                  {fDiff(totalLRV)}
                </td>
                <td className={`py-2.5 px-2 text-center tabular-nums whitespace-nowrap ${varTextClass(totalLEV)}`}>
                  {fDiff(totalLEV)}
                </td>
                <td className={`py-2.5 px-2 text-right tabular-nums whitespace-nowrap text-sm font-extrabold ${varTextClass(diffLabCost)}`}>
                  {fDiff(diffLabCost)}
                </td>
                <td className="py-2.5 pl-2 pr-4 text-center">
                  <Badge condition={getVarianceCode(diffLabCost)} />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Mobile Stacked Card View for DLV (< 640px) */}
        <div className="block sm:hidden p-3.5 space-y-3.5">
          {variansBuruhList.map((item) => (
            <div key={item.id} className="p-4 bg-slate-50/70 dark:bg-[#101c30] rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">{item.nama}</span>
                <Badge condition={item.keadaanJumlah} />
              </div>
              
              <div className="text-[11px] text-slate-500 font-mono space-y-0.5">
                <div>{t.actualSheet.stdLabel} {item.stdJamPerUnit.toFixed(4)} {t.actualSheet.hourSuffix} · {f(item.stdKadarPerJam)}/{t.actualSheet.hourSuffix}</div>
                <div>{lang === "en" ? "Act:" : "Sebenar:"} {item.sebenarJamJumlah.toFixed(4)} {t.actualSheet.hourSuffix} · {f(item.sebenarKadarPerJam)}/{t.actualSheet.hourSuffix}</div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-center pt-2 border-t border-slate-200/60 dark:border-slate-800">
                <div className="p-2.5 bg-white dark:bg-[#132238] rounded-xl border border-slate-100 dark:border-slate-700/60">
                  <span className="text-[10px] font-mono font-bold text-slate-400 uppercase block">{lang === "en" ? "Standard Cost" : "Kos Piawai"}</span>
                  <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                    {f(item.kosStandardDibenarkan)}
                  </span>
                </div>
                <div className="p-2.5 bg-white dark:bg-[#132238] rounded-xl border border-slate-100 dark:border-slate-700/60">
                  <span className="text-[10px] font-mono font-bold text-slate-400 uppercase block">{lang === "en" ? "Actual Cost" : "Kos Sebenar"}</span>
                  <span className="text-xs font-mono font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                    {f(item.kosSebenar)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="p-2.5 bg-white dark:bg-[#132238] rounded-xl border border-slate-100 dark:border-slate-700/60">
                  <span className="text-[10px] font-mono font-bold text-slate-400 uppercase block">{t.variance.lrvLabel}</span>
                  <span className={`text-xs font-mono font-bold tabular-nums whitespace-nowrap ${varTextClass(item.variansKadar)}`}>
                    {fDiff(item.variansKadar)}
                  </span>
                </div>
                <div className="p-2.5 bg-white dark:bg-[#132238] rounded-xl border border-slate-100 dark:border-slate-700/60">
                  <span className="text-[10px] font-mono font-bold text-slate-400 uppercase block">{t.variance.levLabel}</span>
                  <span className={`text-xs font-mono font-bold tabular-nums whitespace-nowrap ${varTextClass(item.variansKecekapan)}`}>
                    {fDiff(item.variansKecekapan)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-slate-800">
                <span className="text-xs text-slate-500 font-medium">{lang === "en" ? "Net Labour Variance" : "Jumlah Varians"}</span>
                <span className={`font-mono font-extrabold text-sm tabular-nums whitespace-nowrap ${varTextClass(item.variansJumlah)}`}>
                  {fDiff(item.variansJumlah)}
                </span>
              </div>
            </div>
          ))}

          {/* Mobile Totals Card */}
          <div className="p-4 bg-slate-100/90 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-slate-900 dark:text-white">
                {lang === "en" ? "Total Direct Labour Cost" : "Jumlah Kos Buruh Langsung"}
              </span>
              <Badge condition={getVarianceCode(diffLabCost)} />
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1 font-mono text-xs">
              <div>
                <span className="text-[10px] text-slate-500 block uppercase">{lang === "en" ? "Standard" : "Kos Piawai"}</span>
                <span className="font-bold text-slate-800 dark:text-slate-200 tabular-nums">{f(stdLabCost)}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block uppercase">{lang === "en" ? "Actual" : "Kos Sebenar"}</span>
                <span className="font-bold text-slate-950 dark:text-white tabular-nums">{f(actLabCost)}</span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-500 block uppercase">{lang === "en" ? "Variance" : "Varians"}</span>
                <span className={`font-extrabold tabular-nums ${varTextClass(diffLabCost)}`}>
                  {fDiff(diffLabCost)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 2B: OVERHED PENGELUARAN BERUBAH (MOH) VARIANS (when MOH items exist) */}
      {variansOHBList.length > 0 && (
        <div className="bg-white dark:bg-[#0c182b] rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-4 sm:px-5 sm:py-4 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-[#101c30] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="font-display font-bold text-slate-900 dark:text-slate-100 text-sm sm:text-base">
                {lang === "en" ? "2B. Manufacturing Overhead Variance" : "2B. Varians Overhed Pengeluaran"}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {lang === "en"
                  ? `Flexible budget: (Standard variable overhead per unit × ${Q_act} actual ${unitLabel}) − Actual cost for electricity, water, gas, and production overhead.`
                  : `Bajet fleksibel: (Overhed berubah piawai seunit × ${Q_act} ${unitLabel} sebenar) − Kos sebenar bagi elektrik, air, gas, dan overhed pengeluaran.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span className="px-2.5 py-1 text-xs font-mono font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#132238] text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                {lang === "en" ? "Standard Cost:" : "Kos Piawai:"} {f(stdOHBCost)}
              </span>
              <span className="px-2.5 py-1 text-xs font-mono font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#132238] text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                {lang === "en" ? "Actual Cost:" : "Kos Sebenar:"} {f(actOHBCost)}
              </span>
              <span className={`px-2.5 py-1 text-xs font-mono font-bold rounded-xl border whitespace-nowrap tabular-nums ${varPillClass(diffOHBCost)}`}>
                {lang === "en" ? "Total Manufacturing Overhead Variance:" : "Jumlah Varians Overhed Pengeluaran:"} {fDiff(diffOHBCost)} · {fMeaning(diffOHBCost)}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto sm:overflow-visible">
            <table className="w-full sm:table-fixed text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200/80 dark:border-slate-800 text-[10px] leading-tight font-mono text-slate-500 uppercase bg-slate-50/40 dark:bg-slate-800/40">
                  <th className="py-2.5 pl-4 pr-2 font-semibold w-[34%]">{lang === "en" ? "Manufacturing Overhead Item" : "Butiran Overhed Pengeluaran"}</th>
                  <th className="py-2.5 px-2 font-semibold text-right w-[15%]">{lang === "en" ? "Flexible Budget (RM)" : "Bajet Fleksibel (RM)"}</th>
                  <th className="py-2.5 px-2 font-semibold text-right w-[15%]">{lang === "en" ? "Actual (RM)" : "Kos Sebenar (RM)"}</th>
                  <th className="py-2.5 px-2 font-semibold text-right w-[18%]">{lang === "en" ? "Spending Var. (RM)" : "Varians (RM)"}</th>
                  <th className="py-2.5 pl-2 pr-4 font-semibold text-center w-[18%]">{t.common.status}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {variansOHBList.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/40 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-2.5 pl-4 pr-2 font-semibold text-slate-800 dark:text-slate-200 truncate" title={item.nama}>{item.nama}</td>
                    <td className="py-2.5 px-2 text-right font-mono text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                      {f(item.kosStandardDibenarkan)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                      {f(item.kosSebenar)}
                    </td>
                    <td className={`py-2.5 px-2 text-right font-mono font-bold tabular-nums whitespace-nowrap ${varTextClass(item.variansSimbahan)}`}>
                      {fDiff(item.variansSimbahan)}
                    </td>
                    <td className="py-2.5 pl-2 pr-4 text-center">
                      <Badge condition={item.keadaan} />
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100/80 dark:bg-slate-800/70 border-t-2 border-slate-200 dark:border-slate-700 font-mono text-xs font-bold">
                  <td className="py-2.5 pl-4 pr-2 font-sans text-slate-900 dark:text-white uppercase tracking-tight">
                    {lang === "en" ? "Total Manufacturing Overhead" : "Jumlah Overhed Pengeluaran"}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap text-slate-800 dark:text-slate-200">
                    {f(stdOHBCost)}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap text-slate-950 dark:text-white">
                    {f(actOHBCost)}
                  </td>
                  <td className={`py-2.5 px-2 text-right tabular-nums whitespace-nowrap text-sm font-extrabold ${varTextClass(diffOHBCost)}`}>
                    {fDiff(diffOHBCost)}
                  </td>
                  <td className="py-2.5 pl-2 pr-4 text-center">
                    <Badge condition={getVarianceCode(diffOHBCost)} />
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* 5. SECTION 3: OVERHEAD TETAP VARIANS */}
      <div className="bg-white dark:bg-[#0c182b] rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-4 sm:px-5 sm:py-4 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-[#101c30] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="font-display font-bold text-slate-900 dark:text-slate-100 text-sm sm:text-base">
                {lang === "en" ? "3. Fixed Overhead Spending Variance" : "3. Varians Kos Tetap"}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {lang === "en"
                  ? "Static weekly total comparison (not multiplied by actual units): Total Weekly Fixed Standard − Total Weekly Fixed Actual."
                  : "Perbandingan jumlah keseluruhan mingguan (tidak didarab unit sebenar): Jumlah Kos Tetap Piawai − Jumlah Kos Tetap Sebenar."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span className="px-2.5 py-1 text-xs font-mono font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#132238] text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                {lang === "en" ? "Standard Cost:" : "Kos Piawai:"} {f(stdOHTCost)}
              </span>
              <span className="px-2.5 py-1 text-xs font-mono font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#132238] text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                {lang === "en" ? "Actual Cost:" : "Kos Sebenar:"} {f(actOHTCost)}
              </span>
              <span className={`px-2.5 py-1 text-xs font-mono font-bold rounded-xl border whitespace-nowrap tabular-nums ${varPillClass(diffOHTCost)}`}>
                {lang === "en" ? "Total Variance:" : "Jumlah Varians:"} {fDiff(diffOHTCost)} · {fMeaning(diffOHTCost)}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto sm:overflow-visible">
            <table className="w-full sm:table-fixed text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200/80 dark:border-slate-800 text-[10px] leading-tight font-mono text-slate-500 uppercase bg-slate-50/40 dark:bg-slate-800/40">
                  <th className="py-2.5 pl-4 pr-2 font-semibold w-[34%]">{lang === "en" ? "Fixed Overhead Item" : "Perkara Kos Tetap"}</th>
                  <th className="py-2.5 px-2 font-semibold text-right w-[15%]">{lang === "en" ? "Fixed Budget (RM)" : "Bajet Tetap (RM)"}</th>
                  <th className="py-2.5 px-2 font-semibold text-right w-[15%]">{lang === "en" ? "Actual (RM)" : "Kos Sebenar (RM)"}</th>
                  <th className="py-2.5 px-2 font-semibold text-right w-[18%]">{lang === "en" ? "Spending Var. (RM)" : "Varians Perbelanjaan (RM)"}</th>
                  <th className="py-2.5 pl-2 pr-4 font-semibold text-center w-[18%]">{t.common.status}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {variansOHTList.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/40 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-2.5 pl-4 pr-2 font-semibold text-slate-800 dark:text-slate-200 truncate" title={item.nama}>{item.nama}</td>
                    <td className="py-2.5 px-2 text-right font-mono text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                      {f(item.stdKosMingguan)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                      {f(item.sebenarKosJumlah)}
                    </td>
                    <td className={`py-2.5 px-2 text-right font-mono font-bold tabular-nums whitespace-nowrap ${varTextClass(item.variansPerbelanjaan)}`}>
                      {fDiff(item.variansPerbelanjaan)}
                    </td>
                    <td className="py-2.5 pl-2 pr-4 text-center">
                      <Badge condition={item.keadaan} />
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100/80 dark:bg-slate-800/70 border-t-2 border-slate-200 dark:border-slate-700 font-mono text-xs font-bold">
                  <td className="py-2.5 pl-4 pr-2 font-sans text-slate-900 dark:text-white uppercase tracking-tight">
                    {lang === "en" ? "Total Fixed Overhead Cost" : "Jumlah Kos Tetap"}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap text-slate-800 dark:text-slate-200">
                    {f(stdOHTCost)}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap text-slate-950 dark:text-white">
                    {f(actOHTCost)}
                  </td>
                  <td className={`py-2.5 px-2 text-right tabular-nums whitespace-nowrap text-sm font-extrabold ${varTextClass(diffOHTCost)}`}>
                    {fDiff(diffOHTCost)}
                  </td>
                  <td className="py-2.5 pl-2 pr-4 text-center">
                    <Badge condition={getVarianceCode(diffOHTCost)} />
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
      </div>

      {/* 6. INTELLIGENT COST ANALYSIS REPORT CARD */}
      <div className="bg-gradient-to-r from-blue-50/80 via-sky-50/60 to-indigo-50/80 border border-blue-200/80 rounded-3xl p-6 sm:p-7 shadow-xs">
        <h3 className="text-base font-display font-bold text-slate-900 mb-2 flex items-center gap-2">
          <Lightbulb className="w-5 h-5 text-blue-700" />
          <span>
            {lang === "en"
              ? `Operational Variance Advisory for ${config.namaSyarikat || "SCHOOL ENTERPRISE"}`
              : `Rumusan Pengekosan & Cadangan Operasi untuk ${config.namaSyarikat || "SCHOOL ENTERPRISE"}`}
          </span>
        </h3>
        <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
          {isNetNeutral ? (
            <span>
              {lang === "en" ? (
                <>
                  <strong className="text-amber-700">On Budget (Zero Net Variance).</strong> Actual spending matches the standard authorized budget for {Q_act} {unitLabel}. Continue monitoring batch yields and procurement invoices weekly.
                </>
              ) : (
                <>
                  <strong className="text-amber-700">Menepati Bajet (Tiada Varians Kos).</strong> Perbelanjaan sebenar adalah tepat sama dengan kos piawai yang dibenarkan bagi {Q_act} {unitLabel}.
                </>
              )}
            </span>
          ) : isNetFavorable ? (
            <span>
              {lang === "en" ? (
                <>
                  <strong className="text-emerald-800">Favourable Financial Control!</strong> Total actual production spending was <strong className="text-emerald-800 font-mono">{f(totalNetVariance)}</strong> below the standard budgeted baseline. This signals effective ingredient batching and tight labour scheduling. Maintain standardized recipe measurements to lock in these margins.
                </>
              ) : (
                <>
                  <strong className="text-emerald-800">Kawalan Kewangan Cemerlang!</strong> Jumlah kos sebenar adalah lebih rendah berbanding bajet piawai sebanyak <strong className="text-emerald-800 font-mono">{f(totalNetVariance)}</strong>. Ini dipacu oleh penggunaan dapur yang cekap dan disiplin waktu buruh.
                </>
              )}
            </span>
          ) : (
            <span>
              {lang === "en" ? (
                <>
                  <strong className="text-rose-800">Corrective Action Recommended!</strong> An unfavourable cost variance of <strong className="text-rose-800 font-mono">{f(Math.abs(totalNetVariance))}</strong> occurred compared to standard authorized budget.
                  {totalMPV < -0.00001 && " Negative Material Price Variance indicates supplier cost inflation; evaluate bulk order discounts or alternate vendors."}
                  {totalMQV < -0.00001 && " Negative Material Quantity Variance shows recipe portion overrun or lower batch yield; audit prep waste and portioning."}
                </>
              ) : (
                <>
                  <strong className="text-rose-800">Tindakan Pembetulan Diperlukan!</strong> Anda mengalami kos berlebihan sebanyak <strong className="text-rose-800 font-mono">{f(Math.abs(totalNetVariance))}</strong> minggu ini berbanding kos piawai yang dibenarkan.
                  {totalMPV < -0.00001 && " Kenaikan harga pasaran bahan (Varians Harga Bahan negatif) mencadangkan keperluan rundingan pembekal baharu."}
                  {totalMQV < -0.00001 && " Pembaziran bahan mentah atau hasil kelompok lebih rendah (Varians Kuantiti Bahan negatif) dikesan; semak semula sukatan resipi semasa penyediaan."}
                </>
              )}
            </span>
          )}
        </p>
      </div>

    </div>
  );
}
