/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import { RingkasanKos } from "../utils/costCalculations";
import { KonfigurasiSistem, BahanMentah, BuruhLangsung, OverheadBerubah, OverheadTetap } from "../types";
import { 
  DollarSign, 
  TrendingUp, 
  Layers, 
  UtensilsCrossed, 
  CheckCircle, 
  Percent, 
  AlertTriangle,
  ChevronRight,
  Target,
  Sparkles,
  Scale,
  Calculator
} from "lucide-react";
import { Language, getTranslation, getStoredLanguage, formatLocalizedNumber, formatUnitLabel } from "../utils/i18n";
import { 
  FINANCIAL_COLORS, 
  getProfitStatus, 
  getVarianceStatus, 
  getMarginStatus, 
  formatCurrencyRM
} from "../utils/financialColors";

interface DashboardOverviewProps {
  config: KonfigurasiSistem;
  stdSummary: RingkasanKos;
  actSummary: RingkasanKos;
  onNavigate: (tabId: string, focusElementId?: string) => void;
  systemLang?: Language;
  bahanMentah?: BahanMentah[];
  buruhLangsung?: BuruhLangsung[];
  overheadBerubah?: OverheadBerubah[];
  overheadTetap?: OverheadTetap[];
  onApplySimulation?: (updatedConfig: Partial<KonfigurasiSistem>) => void;
}

export default function DashboardOverview({
  config,
  stdSummary,
  actSummary,
  onNavigate,
  systemLang,
}: DashboardOverviewProps) {
  const lang: Language = systemLang || config.language || getStoredLanguage();
  const t = getTranslation(lang);

  // Format currency using standardized Malaysian Ringgit formatter (with commas & RM prefix)
  const f = (val: number) => formatCurrencyRM(val, config.currency || "RM");
  const fNum = (val: number) => formatLocalizedNumber(val, lang, { maximumFractionDigits: 0 });
  const unitLabel = formatUnitLabel(config.unitProduk, lang);

  // Dynamic Financial Status evaluations
  const costVarianceStatus = getVarianceStatus(
    actSummary.jumlahKosBerubahSemangkuk,
    stdSummary.jumlahKosBerubahSemangkuk
  );
  const costDiff = actSummary.jumlahKosBerubahSemangkuk - stdSummary.jumlahKosBerubahSemangkuk;
  const isCostFavorable = costDiff < -0.00001;
  const isCostNeutral = Math.abs(costDiff) <= 0.00001;

  const profitStatus = getProfitStatus(actSummary.untungBersihMingguan);

  const marginStd = config.hargaJualanStandard > 0
    ? ((config.hargaJualanStandard - stdSummary.jumlahKosBerubahSemangkuk) / config.hargaJualanStandard) * 100
    : 0;
  const marginAct = config.hargaJualanSebenar > 0
    ? ((config.hargaJualanSebenar - actSummary.jumlahKosBerubahSemangkuk) / config.hargaJualanSebenar) * 100
    : 0;
  const marginStatus = getMarginStatus(marginAct);

  // Attainment percentage
  const attainmentPercent = config.sasaranKuantitiStandard > 0
    ? Math.min(Math.round((config.kuantitiSebenarDijual / config.sasaranKuantitiStandard) * 100), 999)
    : 0;

  return (
    <div className="space-y-6 sm:space-y-8 animate-fadeIn">
      {/* 1. EXECUTIVE HEADER BANNER */}
      <div className="rounded-[10px] bg-gradient-to-r from-[#061833] via-[#0b2853] to-[#0e3b79] p-5 sm:p-6 text-white border border-white/10">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="screen-title text-white tracking-tight">
              {config.namaSyarikat || "SmartCost"}
            </h2>
            <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed max-w-xl">
              {lang === "en"
                ? `Cost overview, profit margins, and weekly production goals for ${config.namaProduk}.`
                : `Ringkasan kos produk, margin untung dan sasaran jualan mingguan bagi ${config.namaProduk}.`}
            </p>
          </div>

          {/* Single Primary Action Button: Mula kira kos produk */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              id="btn-primary-start-costing"
              onClick={() => onNavigate("standard")}
              className="min-h-[44px] px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm rounded-[10px] transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm active:scale-95"
            >
              <Calculator className="w-4 h-4" />
              <span>{lang === "en" ? "Start Costing Product" : "Mula kira kos produk"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. FOUR FINANCIAL KPI CARDS (STANDARDIZED SIZE, 10px RADIUS, BORDER 1px) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        
        {/* CARD 1: KOS PRODUK SEUNIT */}
        <button
          id="btn-nav-standard"
          onClick={() => onNavigate("standard")}
          className="group text-left p-4 sm:p-5 bg-white dark:bg-[#132238] border border-slate-200/90 dark:border-slate-800 rounded-[10px] hover:bg-slate-50/80 dark:hover:bg-[#182a44] transition-all focus:outline-hidden cursor-pointer flex flex-col justify-between min-h-[156px]"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {lang === "en" ? "Product cost per unit" : "Kos seunit produk"}
            </span>
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
          </div>

          <div className="my-2">
            <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
              {f(actSummary.jumlahKosBerubahSemangkuk)}
            </h3>
            <span className="text-xs text-slate-400 block mt-0.5">
              {lang === "en" ? `per unit (${unitLabel})` : `seunit (${unitLabel})`}
            </span>
            <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400 mt-1">
              {lang === "en"
                ? "Variable cost per unit (materials, labour & variable overhead; excludes fixed costs)."
                : "Kos berubah seunit (bahan, buruh & overhed berubah; belum termasuk kos tetap)."}
            </p>
          </div>
          
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{lang === "en" ? "Standard:" : "Piawai:"} {f(stdSummary.jumlahKosBerubahSemangkuk)}</span>
            <span 
              style={{ color: costVarianceStatus.colorHex }}
              className="font-bold tabular-nums"
            >
              {Math.abs(costDiff) <= 0.00001 ? '' : costDiff < 0 ? '-' : '+'}{f(Math.abs(costDiff))}
            </span>
          </div>
        </button>

        {/* CARD 2: HARGA JUALAN */}
        <button
          id="btn-nav-sebenar"
          onClick={() => onNavigate("sebenar", "act-selling-price-input")}
          className="group text-left p-4 sm:p-5 bg-white dark:bg-[#132238] border border-slate-200/90 dark:border-slate-800 rounded-[10px] hover:bg-slate-50/80 dark:hover:bg-[#182a44] transition-all focus:outline-hidden cursor-pointer flex flex-col justify-between min-h-[156px]"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {lang === "en" ? "Selling price" : "Harga jualan seunit"}
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>

          <div className="my-2">
            <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
              {f(config.hargaJualanSebenar)}
            </h3>
            <span className="text-xs text-slate-400 block mt-0.5">
              {lang === "en" ? "current selling price" : "harga jualan semasa"}
            </span>
          </div>
          
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{lang === "en" ? "Target:" : "Piawai:"} {f(config.hargaJualanStandard)}</span>
            <span className="text-[#0b3c7a] dark:text-sky-400 font-medium">
              {lang === "en" ? "Edit price →" : "Ubah harga →"}
            </span>
          </div>
        </button>

        {/* CARD 3: MARGIN CARUMAN */}
        <button
          id="btn-nav-bep"
          onClick={() => onNavigate("bep")}
          className="group text-left p-4 sm:p-5 bg-white dark:bg-[#132238] border border-slate-200/90 dark:border-slate-800 rounded-[10px] hover:bg-slate-50/80 dark:hover:bg-[#182a44] transition-all focus:outline-hidden cursor-pointer flex flex-col justify-between min-h-[156px]"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {lang === "en" ? "Contribution margin" : "Margin sumbangan"}
            </span>
            <div 
              style={{
                backgroundColor: marginStatus.status === "profit" ? "rgba(22, 163, 74, 0.1)" : marginStatus.status === "moderate" ? "rgba(217, 119, 6, 0.1)" : "rgba(220, 38, 38, 0.1)",
                color: marginStatus.colorHex,
              }}
              className="w-8 h-8 rounded-lg flex items-center justify-center"
            >
              <Percent className="w-4 h-4" />
            </div>
          </div>

          <div className="my-2">
            <h3 
              style={{ color: marginStatus.colorHex }}
              className="text-xl sm:text-2xl font-bold tabular-nums whitespace-nowrap"
            >
              {marginAct.toFixed(1)}%
            </h3>
            <span className="text-xs text-slate-400 block mt-0.5">
              {f(config.hargaJualanSebenar - actSummary.jumlahKosBerubahSemangkuk)} {lang === "en" ? "/ unit" : "/ unit"}
            </span>
            <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400 mt-1">
              {lang === "en"
                ? "Balance left after subtracting variable costs (materials, labour & variable overhead)."
                : "Baki harga jualan selepas tolak kos berubah (bahan, buruh & overhed berubah)."}
            </p>
          </div>
          
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{lang === "en" ? "Target margin:" : "Margin sasaran:"} {marginStd.toFixed(1)}%</span>
            <span className="text-sky-700 dark:text-sky-400 font-medium">
              {lang === "en" ? "Check Break-Even Point →" : "Semak Titik Pulang Modal →"}
            </span>
          </div>
        </button>

        {/* CARD 4: UNTUNG BERSIH */}
        <button
          id="btn-nav-statement"
          onClick={() => onNavigate("statement")}
          className="group text-left p-4 sm:p-5 bg-white dark:bg-[#132238] border border-slate-200/90 dark:border-slate-800 rounded-[10px] hover:bg-slate-50/80 dark:hover:bg-[#182a44] transition-all focus:outline-hidden cursor-pointer flex flex-col justify-between min-h-[156px]"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {lang === "en" ? "Weekly net profit" : "Untung bersih mingguan"}
            </span>
            <div 
              style={{
                backgroundColor: profitStatus.status === "profit" ? "rgba(22, 163, 74, 0.1)" : profitStatus.status === "moderate" ? "rgba(217, 119, 6, 0.1)" : "rgba(220, 38, 38, 0.1)",
                color: profitStatus.colorHex,
              }}
              className="w-8 h-8 rounded-lg flex items-center justify-center"
            >
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>

          <div className="my-2">
            <h3 
              style={{ color: profitStatus.colorHex }}
              className="text-xl sm:text-2xl font-bold tabular-nums whitespace-nowrap"
            >
              {f(actSummary.untungBersihMingguan)}
            </h3>
            <span className="text-xs text-slate-400 block mt-0.5">
              {profitStatus.status === "profit" 
                ? (lang === "en" ? "Profitable after fixed costs" : "Untung bersih selepas kos tetap")
                : profitStatus.status === "moderate"
                ? (lang === "en" ? "Break-even (Zero net profit)" : "Pulang modal (Untung bersih sifar)")
                : (lang === "en" ? "Operating at a loss" : "Mengalami kerugian operasi")}
            </span>
          </div>
          
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{lang === "en" ? "Standard:" : "Piawai:"} {f(stdSummary.untungBersihMingguan)}</span>
            <span 
              style={{ color: profitStatus.colorHex }}
              className="font-medium"
            >
              {profitStatus.status === "profit" 
                ? (lang === "en" ? "Profit →" : "Untung →") 
                : profitStatus.status === "moderate"
                ? (lang === "en" ? "Break-Even →" : "Pulang Modal →")
                : (lang === "en" ? "Loss →" : "Rugi →")}
            </span>
          </div>
        </button>

      </div>

      {/* 3. OPERATIONAL BUSINESS PERFORMANCE INSIGHTS (FULL WIDTH) */}
      <div className="w-full bg-white dark:bg-[#132238] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-6 sm:p-7 shadow-xs space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <UtensilsCrossed className="w-4 h-4 text-[#0b3c7a] dark:text-sky-400 shrink-0" />
            <span>{t.dashboard.businessInsightTitle} {config.namaSyarikat}</span>
          </h3>
          <span className="text-xs text-slate-400 dark:text-slate-400 font-mono">
            {lang === "en" ? "Performance Audited" : "Prestasi Diaudit"}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 items-stretch">
          {/* Status 1: Sales Performance */}
          <div className="h-full p-5 bg-slate-50/80 dark:bg-[#101c30] rounded-2xl border border-slate-200/60 dark:border-slate-700/60 flex flex-col justify-between gap-4">
            <div className="space-y-3 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">
                  {t.dashboard.salesPerf}
                </span>
                <span className="px-2.5 py-0.5 bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 text-[10px] rounded-full font-mono font-bold shrink-0">
                  {t.dashboard.volume}
                </span>
              </div>
              <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed">
                {lang === "en" ? (
                  <>
                    Sold <strong className="text-slate-900 dark:text-white font-mono tabular-nums">{fNum(config.kuantitiSebenarDijual)}</strong> {unitLabel}, attaining <strong className="text-sky-800 dark:text-sky-300 font-mono">{attainmentPercent}%</strong> of budgeted volume ({fNum(config.sasaranKuantitiStandard)} {unitLabel}).
                  </>
                ) : (
                  <>
                    Perniagaan menjual <strong className="text-slate-900 dark:text-white font-mono tabular-nums">{fNum(config.kuantitiSebenarDijual)}</strong> {unitLabel}, iaitu <strong className="text-sky-800 dark:text-sky-300 font-mono">{attainmentPercent}%</strong> daripada sasaran ({fNum(config.sasaranKuantitiStandard)} {unitLabel}).
                  </>
                )}
              </p>
            </div>
            <div className="text-[11px] text-sky-700 dark:text-sky-400 font-bold flex items-center gap-1.5 pt-3 border-t border-slate-200/60 dark:border-slate-700/60">
              <Target className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === "en" ? "Sales Quantity Attainment" : "Pencapaian Kuantiti Jualan"}</span>
            </div>
          </div>

          {/* Status 2: Cost Control */}
          <div className="h-full p-5 bg-slate-50/80 dark:bg-[#101c30] rounded-2xl border border-slate-200/60 dark:border-slate-700/60 flex flex-col justify-between gap-4">
            <div className="space-y-3 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">
                  {t.dashboard.varianceAnalysis}
                </span>
                <span
                  className={`px-2.5 py-0.5 text-[10px] rounded-full font-mono font-bold uppercase shrink-0 ${
                    isCostFavorable
                      ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300"
                      : isCostNeutral
                      ? "bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300"
                      : "bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300"
                  }`}
                >
                  {isCostFavorable
                    ? lang === "en"
                      ? "Favourable"
                      : "Menguntungkan"
                    : isCostNeutral
                    ? lang === "en"
                      ? "On Budget"
                      : "Menepati Bajet"
                    : lang === "en"
                    ? "Unfavourable"
                    : "Tidak Menguntungkan"}
                </span>
              </div>
              <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed">
                {isCostFavorable
                  ? lang === "en"
                    ? `Favourable cost variance achieved! Actual variable cost per ${unitLabel} is lower than budgeted standard.`
                    : `Varians kos menguntungkan! Kos berubah sebenar bagi setiap ${unitLabel} lebih rendah daripada kos piawai.`
                  : isCostNeutral
                  ? lang === "en"
                    ? `Zero cost variance! Actual variable cost per ${unitLabel} matches the budgeted standard.`
                    : `Tiada varians kos! Kos berubah sebenar bagi setiap ${unitLabel} menepati kos piawai.`
                  : lang === "en"
                  ? `Unfavourable variance of ${f(Math.abs(costDiff))} per ${unitLabel} observed. Check raw ingredient and procurement rates.`
                  : `Varians kos tidak menguntungkan sebanyak ${f(Math.abs(costDiff))} bagi setiap ${unitLabel} dikesan. Sila semak semula harga pembelian bahan mentah.`}
              </p>
            </div>
            <div
              className={`text-[11px] font-bold flex items-center gap-1.5 pt-3 border-t border-slate-200/60 dark:border-slate-700/60 ${
                isCostFavorable
                  ? "text-emerald-700 dark:text-emerald-400"
                  : isCostNeutral
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-rose-700 dark:text-rose-400"
              }`}
            >
              {isCostFavorable || isCostNeutral ? (
                <CheckCircle className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                {isCostFavorable
                  ? lang === "en"
                    ? "Favourable Status"
                    : "Status Menguntungkan"
                  : isCostNeutral
                  ? lang === "en"
                    ? "On Budget Status"
                    : "Menepati Bajet"
                  : lang === "en"
                  ? "Action Required"
                  : "Tindakan Diperlukan"}
              </span>
            </div>
          </div>

          {/* Status 3: Net Operating Income */}
          <div className="h-full p-5 bg-slate-50/80 dark:bg-[#101c30] rounded-2xl border border-slate-200/60 dark:border-slate-700/60 flex flex-col justify-between gap-4">
            <div className="space-y-3 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">
                  {t.dashboard.bepTitle}
                </span>
                <span
                  style={{
                    backgroundColor:
                      profitStatus.status === "profit"
                        ? "rgba(22, 163, 74, 0.15)"
                        : profitStatus.status === "moderate"
                        ? "rgba(217, 119, 6, 0.15)"
                        : "rgba(220, 38, 38, 0.15)",
                    color: profitStatus.colorHex,
                  }}
                  className="px-2.5 py-0.5 text-[10px] rounded-full font-mono font-bold uppercase shrink-0"
                >
                  {profitStatus.status === "profit"
                    ? lang === "en"
                      ? "Profitable"
                      : "Untung"
                    : profitStatus.status === "moderate"
                    ? lang === "en"
                      ? "Break-Even"
                      : "Pulang Modal"
                    : lang === "en"
                    ? "Deficit"
                    : "Rugi"}
                </span>
              </div>
              <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed">
                {profitStatus.status === "profit" ? (
                  lang === "en" ? (
                    <>
                      Weekly net income recorded at <strong style={{ color: FINANCIAL_COLORS.GREEN }} className="font-mono tabular-nums">{f(actSummary.untungBersihMingguan)}</strong>, successfully clearing all operational fixed overheads.
                    </>
                  ) : (
                    <>
                      Syarikat mencatat untung bersih <strong style={{ color: FINANCIAL_COLORS.GREEN }} className="font-mono tabular-nums">{f(actSummary.untungBersihMingguan)}</strong>, melepasi Titik Pulang Modal mingguan.
                    </>
                  )
                ) : profitStatus.status === "moderate" ? (
                  lang === "en" ? (
                    <>
                      Break-even achieved at <strong style={{ color: FINANCIAL_COLORS.AMBER }} className="font-mono tabular-nums">{f(actSummary.untungBersihMingguan)}</strong>. Revenues exactly match expenses.
                    </>
                  ) : (
                    <>
                      Mencapai Titik Pulang Modal pada <strong style={{ color: FINANCIAL_COLORS.AMBER }} className="font-mono tabular-nums">{f(actSummary.untungBersihMingguan)}</strong>. Jumlah hasil menyamai kos.
                    </>
                  )
                ) : lang === "en" ? (
                  <>
                    Operating deficit of <strong style={{ color: FINANCIAL_COLORS.RED }} className="font-mono tabular-nums">{f(actSummary.untungBersihMingguan)}</strong> recorded. Fixed overheads exceed gross contribution.
                  </>
                ) : (
                  <>
                    Mengalami kerugian operasi sebanyak <strong style={{ color: FINANCIAL_COLORS.RED }} className="font-mono tabular-nums">{f(actSummary.untungBersihMingguan)}</strong>. Kos tetap melebihi margin sumbangan.
                  </>
                )}
              </p>
            </div>
            <div
              style={{ color: profitStatus.colorHex }}
              className="text-[11px] font-bold flex items-center gap-1.5 pt-3 border-t border-slate-200/60 dark:border-slate-700/60"
            >
              <Scale className="w-3.5 h-3.5 shrink-0" />
              <span>
                {profitStatus.status === "profit"
                  ? lang === "en"
                    ? "Net Profitability Safe"
                    : "Keuntungan Bersih Terjamin"
                  : profitStatus.status === "moderate"
                  ? lang === "en"
                    ? "Break-Even State"
                    : "Keadaan Pulang Modal"
                  : lang === "en"
                  ? "Loss Deficit Warning"
                  : "Amaran Defisit Rugi"}
              </span>
            </div>
          </div>
        </div>

        <div className="p-3.5 bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900/50 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-blue-900 dark:text-blue-200">
            <Sparkles className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
            <span>
              {lang === "en"
                ? "Need actionable recommendations to optimize recipe costs and pricing?"
                : "Perlukan cadangan bernas untuk mengoptimumkan kos resipi dan harga jualan?"}
            </span>
          </div>
          <button
            onClick={() => onNavigate("mrcost")}
            className="px-3.5 py-1.5 bg-[#0b3c7a] hover:bg-[#082d5a] text-white rounded-xl font-bold font-mono text-[11px] flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer"
          >
            <span>{lang === "en" ? "Consult Mr. Cost AI" : "Rujuk Mr. Cost AI"}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
