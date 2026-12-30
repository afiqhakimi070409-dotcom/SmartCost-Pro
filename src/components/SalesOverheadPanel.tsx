/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import { Target } from "lucide-react";
import { KonfigurasiSistem } from "../types";
import { formatCurrencyRM, roundToPrecision } from "../utils/costCalculations";
import { Language, formatLocalizedNumber } from "../utils/i18n";
import { handleInputEnterKey } from "../utils/inputNavigation";
import DecimalNumberInput from "./DecimalNumberInput";

interface SalesOverheadPanelProps {
  mode: "standard" | "actual";
  config: KonfigurasiSistem;
  unitLabel: string;
  lang: Language;
  isReadOnly?: boolean;
  stdVarCostPerUnit: number;
  actVarCostPerUnit: number;
  totalOHTStd: number;
  totalOHTActual: number;
  onUpdateSalesConfig?: (
    partial: Partial<
      Pick<
        KonfigurasiSistem,
        | "sasaranKuantitiStandard"
        | "kuantitiSebenarDijual"
        | "hargaJualanStandard"
        | "hargaJualanSebenar"
      >
    >
  ) => void;
}

export default function SalesOverheadPanel({
  mode,
  config,
  unitLabel,
  lang,
  isReadOnly = false,
  stdVarCostPerUnit,
  actVarCostPerUnit,
  totalOHTStd,
  totalOHTActual,
  onUpdateSalesConfig,
}: SalesOverheadPanelProps) {
  const currency = config.currency || "RM";
  const f = (val: number) => formatCurrencyRM(val, currency);
  const fNum = (val: number) =>
    formatLocalizedNumber(roundToPrecision(val, 6), lang, { maximumFractionDigits: 4 });

  // Standard Cost (Kos Piawai) metrics
  const qStd = Math.max(0, config.sasaranKuantitiStandard || 0);
  const priceStd = Math.max(0, config.hargaJualanStandard || 0);
  const stdFixedPerUnit = qStd > 0 ? roundToPrecision(totalOHTStd / qStd, 6) : 0;
  const stdFullUnitCost = roundToPrecision(stdVarCostPerUnit + stdFixedPerUnit, 6);
  const stdRevenue = roundToPrecision(qStd * priceStd, 6);
  const stdTotalVarCost = roundToPrecision(stdVarCostPerUnit * qStd, 6);
  const stdProfit = roundToPrecision(stdRevenue - stdTotalVarCost - totalOHTStd, 6);
  const stdProfitMarginPct = stdRevenue > 0 ? roundToPrecision((stdProfit / stdRevenue) * 100, 2) : 0;

  // Actual Cost (Kos Sebenar) metrics
  const qAct = Math.max(0, config.kuantitiSebenarDijual || 0);
  const priceAct = Math.max(0, config.hargaJualanSebenar || 0);
  const actFixedPerUnit = qAct > 0 ? roundToPrecision(totalOHTActual / qAct, 6) : 0;
  const actFullUnitCost = roundToPrecision(actVarCostPerUnit + actFixedPerUnit, 6);
  const actRevenue = roundToPrecision(qAct * priceAct, 6);
  const actTotalVarCost = roundToPrecision(actVarCostPerUnit * qAct, 6);
  const actProfit = roundToPrecision(actRevenue - actTotalVarCost - totalOHTActual, 6);
  const actProfitMarginPct = actRevenue > 0 ? roundToPrecision((actProfit / actRevenue) * 100, 2) : 0;

  const stdQtyInputId = mode === "standard" ? "std-estimated-sales-input" : `${mode}-panel-std-sales-input`;
  const stdPriceInputId = `${mode}-panel-std-price-input`;
  const actQtyInputId = mode === "actual" ? "act-actual-sales-input" : `${mode}-panel-act-sales-input`;
  const actPriceInputId = `${mode}-panel-act-price-input`;

  return (
    <div className="p-4 sm:p-5 bg-slate-50/70 dark:bg-[#0c1a30] border-t border-slate-200/80 dark:border-slate-800 space-y-4">
      {/* Header Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div
            className={`text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 ${
              mode === "standard"
                ? "text-[#0b3c7a] dark:text-sky-300"
                : "text-emerald-700 dark:text-emerald-400"
            }`}
          >
            <Target className="w-3.5 h-3.5 shrink-0" />
            <span>
              {mode === "standard"
                ? lang === "en"
                  ? "Standard Sales Volume, Selling Price & Fixed Cost Allocation"
                  : "Anggaran Jualan, Harga Jualan & Agihan Kos Tetap (Kos Piawai)"
                : lang === "en"
                  ? "Actual Sales Volume, Selling Price & Fixed Cost Allocation"
                  : "Jualan Sebenar, Harga Jualan & Agihan Kos Tetap (Kos Sebenar)"}
            </span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            {mode === "standard"
              ? lang === "en"
                ? `Enter Standard Sales Units (${unitLabel}/week) and Selling Price (${currency}) to compute unit fixed cost burden, total revenue, full unit cost, and estimated profit.`
                : `Masukkan Unit Jualan (${unitLabel}/minggu) dan Harga Jualan Seunit (${currency}) bagi Kos Piawai untuk mengira beban kos tetap seunit, jumlah hasil, kos seunit penuh, dan anggaran untung.`
              : lang === "en"
                ? `Enter Actual Sales Units (${unitLabel}/week) and Selling Price (${currency}) to compute unit fixed cost burden, total revenue, full unit cost, and actual profit.`
                : `Masukkan Unit Jualan (${unitLabel}/minggu) dan Harga Jualan Seunit (${currency}) bagi Kos Sebenar untuk mengira beban kos tetap seunit, jumlah hasil, kos seunit penuh, dan untung sebenar.`}
          </p>
        </div>
      </div>

      {/* Mode-Scoped Section: KOS PIAWAI (Standard) OR KOS SEBENAR (Actual) */}
      <div className="grid grid-cols-1 gap-4">
        {mode === "standard" ? (
          /* BLOCK 1: KOS PIAWAI (STANDARD COST) */
          <div className="rounded-2xl bg-white dark:bg-[#132238] border border-[#0b3c7a]/35 dark:border-sky-500/35 ring-1 ring-[#0b3c7a]/10 p-4 sm:p-5 space-y-4 shadow-2xs transition-colors">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-md bg-[#0b3c7a] text-white text-[10px] font-mono font-bold uppercase tracking-wider">
                  {lang === "en" ? "Standard Cost" : "Kos Piawai"}
                </span>
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {lang === "en" ? "Weekly Budget Baseline" : "Anggaran Piawai Mingguan"}
                </span>
              </div>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {lang === "en" ? "Fixed:" : "Kos Tetap:"}{" "}
                <strong className="text-slate-800 dark:text-slate-100">{f(totalOHTStd)}</strong>
              </span>
            </div>

            {/* Standard Cost Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 scroll-mt-28">
                <label
                  htmlFor={stdQtyInputId}
                  className="text-[10px] font-mono font-bold uppercase text-slate-500 dark:text-slate-400 block"
                >
                  {lang === "en" ? "Sales Units (Standard)" : "Unit Jualan (Kos Piawai)"}
                </label>
                <div className="flex items-center gap-2 bg-slate-50 dark:bg-[#0f1c30] border border-slate-200 dark:border-slate-700 focus-within:border-[#0b3c7a] focus-within:bg-white dark:focus-within:bg-[#132238] focus-within:ring-2 focus-within:ring-blue-500/15 rounded-xl px-3 py-2">
                  <DecimalNumberInput
                    id={stdQtyInputId}
                    min={0}
                    step="any"
                    disabled={isReadOnly}
                    placeholder="250"
                    value={qStd}
                    onChangeValue={(val) => onUpdateSalesConfig?.({ sasaranKuantitiStandard: val })}
                    onKeyDown={(e) => handleInputEnterKey(e)}
                    className="scroll-mt-28 w-full bg-transparent font-mono font-bold text-slate-900 dark:text-white text-sm text-right outline-hidden tabular-nums"
                  />
                  <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {unitLabel}/{lang === "en" ? "wk" : "minggu"}
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={stdPriceInputId}
                  className="text-[10px] font-mono font-bold uppercase text-slate-500 dark:text-slate-400 block"
                >
                  {lang === "en" ? "Selling Price / Unit" : "Harga Jualan Seunit"} ({currency})
                </label>
                <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-[#0f1c30] border border-slate-200 dark:border-slate-700 focus-within:border-[#0b3c7a] focus-within:bg-white dark:focus-within:bg-[#132238] focus-within:ring-2 focus-within:ring-blue-500/15 rounded-xl px-3 py-2">
                  <span className="text-xs font-mono font-bold text-slate-400">{currency}</span>
                  <DecimalNumberInput
                    id={stdPriceInputId}
                    min={0}
                    step="any"
                    fixedDecimals={2}
                    disabled={isReadOnly}
                    placeholder="7.00"
                    value={priceStd}
                    onChangeValue={(val) => onUpdateSalesConfig?.({ hargaJualanStandard: val })}
                    onKeyDown={(e) => handleInputEnterKey(e)}
                    className="w-full bg-transparent font-mono font-bold text-slate-900 dark:text-white text-sm text-right outline-hidden tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Standard Cost Calculated Outputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono">
              <div className="p-3 rounded-xl bg-blue-50/50 dark:bg-[#0f1c30] border border-blue-100/80 dark:border-slate-800 space-y-0.5">
                <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                  {lang === "en" ? "Fixed Burden / Unit" : "Beban Kos Tetap Seunit"}
                </span>
                <div className="text-sm font-extrabold text-[#0b3c7a] dark:text-sky-300 tabular-nums">
                  {qStd > 0 ? f(stdFixedPerUnit) : f(0)}
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                  {qStd > 0
                    ? `${f(totalOHTStd)} ÷ ${fNum(qStd)}`
                    : lang === "en"
                      ? "Enter sales units"
                      : "Masukkan unit jualan"}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0f1c30] border border-slate-200/70 dark:border-slate-800 space-y-0.5">
                <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                  {lang === "en" ? "Total Sales / Revenue" : "Jumlah Jualan / Hasil"}
                </span>
                <div className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {f(stdRevenue)}
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                  {fNum(qStd)} × {f(priceStd)}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0f1c30] border border-slate-200/70 dark:border-slate-800 space-y-0.5">
                <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                  {lang === "en" ? "Full Cost per Unit" : "Kos Seunit (Penuh)"}
                </span>
                <div className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {f(stdFullUnitCost)}
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                  {f(stdVarCostPerUnit)} + {f(stdFixedPerUnit)}
                </span>
              </div>

              <div
                className={`p-3 rounded-xl border space-y-0.5 ${
                  stdProfit >= 0
                    ? "bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-200/70 dark:border-emerald-800/60"
                    : "bg-rose-50/60 dark:bg-rose-950/30 border-rose-200/70 dark:border-rose-800/60"
                }`}
              >
                <span
                  className={`text-[10px] font-bold uppercase block ${
                    stdProfit >= 0
                      ? "text-emerald-800 dark:text-emerald-300"
                      : "text-rose-800 dark:text-rose-300"
                  }`}
                >
                  {lang === "en" ? "Estimated Profit" : "Anggaran Untung"}
                </span>
                <div
                  className={`text-sm font-extrabold tabular-nums ${
                    stdProfit >= 0
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-rose-700 dark:text-rose-300"
                  }`}
                >
                  {f(stdProfit)}
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                  {stdProfitMarginPct.toFixed(1)}% {lang === "en" ? "net margin" : "margin bersih"}
                </span>
              </div>
            </div>
          </div>
        ) : (
          /* BLOCK 2: KOS SEBENAR (ACTUAL COST) */
          <div className="rounded-2xl bg-white dark:bg-[#132238] border border-emerald-600/40 dark:border-emerald-500/40 ring-1 ring-emerald-500/10 p-4 sm:p-5 space-y-4 shadow-2xs transition-colors">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-md bg-emerald-700 text-white text-[10px] font-mono font-bold uppercase tracking-wider">
                  {lang === "en" ? "Actual Cost" : "Kos Sebenar"}
                </span>
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {lang === "en" ? "Actual Realized Weekly" : "Prestasi Sebenar Mingguan"}
                </span>
              </div>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {lang === "en" ? "Fixed:" : "Kos Tetap:"}{" "}
                <strong className="text-slate-800 dark:text-slate-100">{f(totalOHTActual)}</strong>
              </span>
            </div>

            {/* Actual Cost Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor={actQtyInputId}
                  className="text-[10px] font-mono font-bold uppercase text-slate-500 dark:text-slate-400 block"
                >
                  {lang === "en" ? "Sales Units (Actual)" : "Unit Jualan (Kos Sebenar)"}
                </label>
                <div className="flex items-center gap-2 bg-slate-50 dark:bg-[#0f1c30] border border-slate-200 dark:border-slate-700 focus-within:border-emerald-600 focus-within:bg-white dark:focus-within:bg-[#132238] focus-within:ring-2 focus-within:ring-emerald-500/15 rounded-xl px-3 py-2">
                  <DecimalNumberInput
                    id={actQtyInputId}
                    min={0}
                    step="any"
                    disabled={isReadOnly}
                    placeholder="250"
                    value={qAct}
                    onChangeValue={(val) => onUpdateSalesConfig?.({ kuantitiSebenarDijual: val })}
                    onKeyDown={(e) => handleInputEnterKey(e)}
                    className="w-full bg-transparent font-mono font-bold text-slate-900 dark:text-white text-sm text-right outline-hidden tabular-nums"
                  />
                  <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {unitLabel}/{lang === "en" ? "wk" : "minggu"}
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={actPriceInputId}
                  className="text-[10px] font-mono font-bold uppercase text-slate-500 dark:text-slate-400 block"
                >
                  {lang === "en" ? "Selling Price / Unit" : "Harga Jualan Seunit"} ({currency})
                </label>
                <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-[#0f1c30] border border-slate-200 dark:border-slate-700 focus-within:border-emerald-600 focus-within:bg-white dark:focus-within:bg-[#132238] focus-within:ring-2 focus-within:ring-emerald-500/15 rounded-xl px-3 py-2">
                  <span className="text-xs font-mono font-bold text-slate-400">{currency}</span>
                  <DecimalNumberInput
                    id={actPriceInputId}
                    min={0}
                    step="any"
                    fixedDecimals={2}
                    disabled={isReadOnly}
                    placeholder="7.00"
                    value={priceAct}
                    onChangeValue={(val) => onUpdateSalesConfig?.({ hargaJualanSebenar: val })}
                    onKeyDown={(e) => handleInputEnterKey(e)}
                    className="w-full bg-transparent font-mono font-bold text-slate-900 dark:text-white text-sm text-right outline-hidden tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Actual Cost Calculated Outputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono">
              <div className="p-3 rounded-xl bg-emerald-50/40 dark:bg-[#0f1c30] border border-emerald-100/80 dark:border-slate-800 space-y-0.5">
                <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                  {lang === "en" ? "Fixed Burden / Unit" : "Beban Kos Tetap Seunit"}
                </span>
                <div className="text-sm font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {qAct > 0 ? f(actFixedPerUnit) : f(0)}
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                  {qAct > 0
                    ? `${f(totalOHTActual)} ÷ ${fNum(qAct)}`
                    : lang === "en"
                      ? "Enter actual sales"
                      : "Masukkan unit jualan"}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0f1c30] border border-slate-200/70 dark:border-slate-800 space-y-0.5">
                <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                  {lang === "en" ? "Total Sales / Revenue" : "Jumlah Jualan / Hasil"}
                </span>
                <div className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {f(actRevenue)}
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                  {fNum(qAct)} × {f(priceAct)}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0f1c30] border border-slate-200/70 dark:border-slate-800 space-y-0.5">
                <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                  {lang === "en" ? "Full Cost per Unit" : "Kos Seunit (Penuh)"}
                </span>
                <div className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {f(actFullUnitCost)}
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                  {f(actVarCostPerUnit)} + {f(actFixedPerUnit)}
                </span>
              </div>

              <div
                className={`p-3 rounded-xl border space-y-0.5 ${
                  actProfit >= 0
                    ? "bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-200/70 dark:border-emerald-800/60"
                    : "bg-rose-50/60 dark:bg-rose-950/30 border-rose-200/70 dark:border-rose-800/60"
                }`}
              >
                <span
                  className={`text-[10px] font-bold uppercase block ${
                    actProfit >= 0
                      ? "text-emerald-800 dark:text-emerald-300"
                      : "text-rose-800 dark:text-rose-300"
                  }`}
                >
                  {lang === "en" ? "Actual Profit" : "Untung Sebenar"}
                </span>
                <div
                  className={`text-sm font-extrabold tabular-nums ${
                    actProfit >= 0
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-rose-700 dark:text-rose-300"
                  }`}
                >
                  {f(actProfit)}
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                  {actProfitMarginPct.toFixed(1)}% {lang === "en" ? "net margin" : "margin bersih"}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
