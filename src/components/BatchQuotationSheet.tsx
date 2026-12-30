/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from "react";
import { KonfigurasiSistem, BahanMentah, BuruhLangsung, OverheadBerubah, OverheadTetap } from "../types";
import {
  RingkasanKos,
  formatCurrencyRM,
  roundToPrecision,
  resolveStandardMaterialBatchCost,
  resolveStandardLaborEntry,
  decDiv,
  decMul,
} from "../utils/costCalculations";
import { handleInputEnterKey } from "../utils/inputNavigation";
import { generateFormalPdfReport, PdfReportRow, PdfReportTable } from "../utils/pdfReport";
import DecimalNumberInput from "./DecimalNumberInput";
import { 
  Calculator, 
  Copy, 
  Check, 
  Download, 
  Sparkles, 
  Utensils, 
  Clock, 
  DollarSign, 
  Building2, 
  FileText,
  X
} from "lucide-react";
import { Language, getTranslation, getStoredLanguage, formatLocalizedNumber, formatLocalizedDate, formatUnitLabel } from "../utils/i18n";

interface BatchQuotationSheetProps {
  config: KonfigurasiSistem;
  bahanMentah: BahanMentah[];
  buruhLangsung: BuruhLangsung[];
  overheadBerubah: OverheadBerubah[];
  overheadTetap: OverheadTetap[];
  stdSummary: RingkasanKos;
  actSummary: RingkasanKos;
  systemLang?: Language;
  onClose?: () => void;
}

export default function BatchQuotationSheet({
  config,
  bahanMentah,
  buruhLangsung,
  overheadBerubah,
  overheadTetap,
  stdSummary,
  actSummary,
  systemLang,
  onClose,
}: BatchQuotationSheetProps) {
  const lang: Language = systemLang || config.language || getStoredLanguage();
  const t = getTranslation(lang);
  const f = (val: number) => formatCurrencyRM(val, config.currency);
  const fNum = (val: number) => formatLocalizedNumber(val, lang, { maximumFractionDigits: 0 });
  const unitLabel = formatUnitLabel(config.unitProduk, lang);

  const defaultNoteEn = "Payment terms: 50% deposit upon order confirmation, 50% upon delivery.";
  const defaultNoteMs = "Terma bayaran: Deposit 50% semasa tempahan, baki 50% semasa penghantaran.";
  const defaultClientEn = getTranslation("en").batchQuotation.defaultClient;
  const defaultClientMs = getTranslation("ms").batchQuotation.defaultClient;

  // Quotation form state
  const [clientName, setClientName] = useState<string>(t.batchQuotation.defaultClient);
  const [orderQty, setOrderQty] = useState<number>(300);
  const [targetMarginPct, setTargetMarginPct] = useState<number>(40);
  const [deliveryFee, setDeliveryFee] = useState<number>(50);
  const [customPackagingFee, setCustomPackagingFee] = useState<number>(30);
  const [expeditedFee, setExpeditedFee] = useState<number>(0);
  const [quotationNotes, setQuotationNotes] = useState<string>(
    lang === "en" ? defaultNoteEn : defaultNoteMs
  );

  useEffect(() => {
    setClientName((prev) =>
      prev === defaultClientEn || prev === defaultClientMs ? t.batchQuotation.defaultClient : prev
    );
    setQuotationNotes((prev) =>
      prev === defaultNoteEn || prev === defaultNoteMs ? (lang === "en" ? defaultNoteEn : defaultNoteMs) : prev
    );
  }, [lang, t.batchQuotation.defaultClient, defaultClientEn, defaultClientMs]);
  const [copied, setCopied] = useState<boolean>(false);
  const [savedSuccessMsg, setSavedSuccessMsg] = useState<string>("");
  const [showSavedDrawer, setShowSavedDrawer] = useState<boolean>(false);

  const [savedQuotes, setSavedQuotes] = useState<Array<{
    id: string;
    clientName: string;
    productName: string;
    quantity: number;
    unitPrice: number;
    grandTotal: number;
    marginPct: number;
    date: string;
    deliveryFee: number;
    packagingFee: number;
  }>>(() => {
    try {
      const stored = localStorage.getItem(`pengekosan_quotes_${config.namaSyarikat}`);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  // Unit costs from actual/standard data
  const unitMatCost = actSummary.bahanMentahSemangkuk > 0 ? actSummary.bahanMentahSemangkuk : stdSummary.bahanMentahSemangkuk;
  const unitLabCost = actSummary.buruhLangsungSemangkuk > 0 ? actSummary.buruhLangsungSemangkuk : stdSummary.buruhLangsungSemangkuk;
  const unitVohCost = actSummary.overheadBerubahSemangkuk > 0 ? actSummary.overheadBerubahSemangkuk : stdSummary.overheadBerubahSemangkuk;
  const unitVarCost = unitMatCost + unitLabCost + unitVohCost;

  // Batch Direct Calculations
  const validQty = Math.max(0.01, orderQty);
  const batchMaterialCost = roundToPrecision(unitMatCost * validQty, 6);
  const batchLaborCost = roundToPrecision(unitLabCost * validQty, 6);
  const batchVohCost = roundToPrecision(unitVohCost * validQty, 6);
  const batchDirectCost = roundToPrecision(batchMaterialCost + batchLaborCost + batchVohCost, 6);

  // Fixed Overhead Share Allocation (no silent 1000 fallback when target volume is 0/empty)
  const rawSalesTarget = Number(config.sasaranKuantitiStandard);
  const rawBatchBase = Number(config.kuantitiPengeluaranPiawai);
  const fixedAllocBase =
    Number.isFinite(rawSalesTarget) && rawSalesTarget > 0
      ? rawSalesTarget
      : Number.isFinite(rawBatchBase) && rawBatchBase > 0
      ? rawBatchBase
      : 0;
  const weeklyFixedPool =
    actSummary.jumlahKosTetapMingguan > 0
      ? actSummary.jumlahKosTetapMingguan
      : stdSummary.jumlahKosTetapMingguan;
  const allocatedFixedCost =
    fixedAllocBase > 0 ? roundToPrecision(weeklyFixedPool * (validQty / fixedAllocBase), 6) : 0;
  
  const totalProductionCost = roundToPrecision(batchDirectCost + allocatedFixedCost, 6);
  const unitProductionCost = roundToPrecision(totalProductionCost / validQty, 6);

  // Pricing based on target margin: Price = Cost / (1 - Margin%)
  const marginDecimal = Math.min(Math.max(targetMarginPct, 5), 85) / 100;
  const recommendedUnitPrice = roundToPrecision(unitProductionCost / (1 - marginDecimal), 6);
  const regularRetailPrice = config.hargaJualanSebenar > 0 ? config.hargaJualanSebenar : config.hargaJualanStandard;

  const subtotalProducts = roundToPrecision(recommendedUnitPrice * validQty, 6);
  const additionalFees = roundToPrecision(deliveryFee + customPackagingFee + expeditedFee, 6);
  const grandTotalQuote = roundToPrecision(subtotalProducts + additionalFees, 6);

  const projectedGrossProfit = roundToPrecision(grandTotalQuote - totalProductionCost, 6);
  const effectiveMarginPct = grandTotalQuote > 0 ? roundToPrecision((projectedGrossProfit / grandTotalQuote) * 100, 4) : 0;

  // Bill of Materials scaling (divided by standard batch output so per-batch recipes scale accurately)
  const stdBatchQty = Math.max(1, stdSummary.kuantitiKelompok || config.kuantitiPengeluaranPiawai || 1);
  const batchBOM = bahanMentah.map((item) => {
    const resolved = resolveStandardMaterialBatchCost(item);
    const perUnitQty = decDiv(resolved.batchQtyUsed, stdBatchQty);
    const requiredQty = roundToPrecision(decMul(perUnitQty, validQty), 4);
    const perUnitCost = decDiv(resolved.batchCost, stdBatchQty);
    const itemCost = roundToPrecision(decMul(perUnitCost, validQty), 6);
    return {
      id: item.id,
      nama: item.nama,
      unit: item.unit,
      requiredQty,
      rate: resolved.unitPrice,
      itemCost,
    };
  });

  // Direct Labor scaling
  const batchLabor = buruhLangsung.map((item) => {
    const resolved = resolveStandardLaborEntry(item);
    const perUnitHours = decDiv(resolved.totalHours, stdBatchQty);
    const requiredHours = roundToPrecision(decMul(perUnitHours, validQty), 4);
    const perUnitCost = decDiv(resolved.totalCost, stdBatchQty);
    const itemCost = roundToPrecision(decMul(perUnitCost, validQty), 6);
    return {
      id: item.id,
      nama: item.nama,
      requiredHours,
      rate: resolved.hourlyRate,
      itemCost,
    };
  });

  // Copy Quotation to Clipboard
  const handleCopyQuotation = () => {
    const formattedDate = formatLocalizedDate(new Date(), lang);
    const quoteText =
      lang === "en"
        ? `================================================
OFFICIAL COMMERCIAL QUOTATION
${config.namaSyarikat || "SMARTCOST ENTERPRISE"}
================================================
Date: ${formattedDate}
Client: ${clientName}
Product: ${config.namaProduk}
Quantity: ${validQty} ${unitLabel}

PRICING BREAKDOWN:
- Unit Price: ${f(recommendedUnitPrice)} / ${unitLabel} (Retail: ${f(regularRetailPrice)})
- Product Subtotal: ${f(subtotalProducts)}
- Delivery / Logistics: ${f(deliveryFee)}
- Custom Event Packaging: ${f(customPackagingFee)}
${expeditedFee > 0 ? `- Rush Order Surcharge: ${f(expeditedFee)}\n` : ""}- GRAND TOTAL QUOTE: ${f(grandTotalQuote)}

TERMS & NOTES:
${quotationNotes}
================================================
SmartCost Commercial Accounting Engine`
        : `================================================
SEBUT HARGA RASMI KOMERSIAL
${config.namaSyarikat || "SMARTCOST ENTERPRISE"}
================================================
Tarikh: ${formattedDate}
Pelanggan: ${clientName}
Produk: ${config.namaProduk}
Kuantiti: ${validQty} ${unitLabel}

PECAHAN HARGA:
- Harga Seunit: ${f(recommendedUnitPrice)} / ${unitLabel} (Runcit: ${f(regularRetailPrice)})
- Subjumlah Produk: ${f(subtotalProducts)}
- Penghantaran / Logistik: ${f(deliveryFee)}
- Pembungkusan Khas Acara: ${f(customPackagingFee)}
${expeditedFee > 0 ? `- Caj Pesanan Segera: ${f(expeditedFee)}\n` : ""}- JUMLAH KESELURUHAN SEBUT HARGA: ${f(grandTotalQuote)}

TERMA & NOTA:
${quotationNotes}
================================================
Enjin Perakaunan Komersial SmartCost`;

    navigator.clipboard.writeText(quoteText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  // Save quotation to local history
  const handleSaveQuotation = () => {
    const newQuote = {
      id: "quote-" + Date.now(),
      clientName: clientName.trim() || (lang === "en" ? "Valued Client" : "Pelanggan"),
      productName: config.namaProduk,
      quantity: validQty,
      unitPrice: recommendedUnitPrice,
      grandTotal: grandTotalQuote,
      marginPct: targetMarginPct,
      date: formatLocalizedDate(new Date(), lang),
      deliveryFee,
      packagingFee: customPackagingFee,
    };
    const updated = [newQuote, ...savedQuotes.slice(0, 19)];
    setSavedQuotes(updated);
    try {
      localStorage.setItem(`pengekosan_quotes_${config.namaSyarikat}`, JSON.stringify(updated));
    } catch {}
    setSavedSuccessMsg(lang === "en" ? "Quotation saved to history!" : "Sebut harga berjaya disimpan ke rekod!");
    setTimeout(() => setSavedSuccessMsg(""), 3500);
  };

  const handleLoadSavedQuote = (q: typeof savedQuotes[0]) => {
    setClientName(q.clientName);
    setOrderQty(q.quantity);
    setTargetMarginPct(q.marginPct);
    setDeliveryFee(q.deliveryFee || 0);
    setCustomPackagingFee(q.packagingFee || 0);
    setShowSavedDrawer(false);
  };

  const handleDeleteSavedQuote = (id: string) => {
    const updated = savedQuotes.filter((q) => q.id !== id);
    setSavedQuotes(updated);
    try {
      localStorage.setItem(`pengekosan_quotes_${config.namaSyarikat}`, JSON.stringify(updated));
    } catch {}
  };

  // Download Bill of Materials & Quotation Summary as formal B&W A4 PDF
  const handleDownloadBOM = () => {
    const isEn = lang === "en";
    const totalMaterialCost = batchBOM.reduce((sum, b) => sum + b.itemCost, 0);
    const totalLaborCost = batchLabor.reduce((sum, l) => sum + l.itemCost, 0);

    const companyAddress = [
      config.generalSetup?.addressLine1,
      config.generalSetup?.addressLine2,
      config.generalSetup?.addressLine3,
      config.generalSetup?.addressLine4,
    ].filter(Boolean).join(", ");

    const companySubtitleParts = [
      config.generalSetup?.businessRegNo
        ? `${isEn ? "Registration No." : "Nombor Pendaftaran"}: ${config.generalSetup.businessRegNo}`
        : "",
      companyAddress,
    ].filter(Boolean);

    const materialRows: PdfReportRow[] = batchBOM.map((b, idx) => ({
      kind: "data",
      cells: [
        idx + 1,
        b.nama || "-",
        b.requiredQty.toFixed(b.requiredQty % 1 === 0 ? 0 : 2),
        b.unit || "-",
        f(b.rate),
        f(b.itemCost),
      ],
    }));

    materialRows.push({
      kind: "total",
      cells: [
        "",
        isEn ? "Total Direct Material Cost" : "Jumlah Kos Bahan Langsung",
        "",
        "",
        "",
        f(totalMaterialCost),
      ],
    });

    const tables: PdfReportTable[] = [
      {
        title: isEn ? "1. Required Direct Materials" : "1. Senarai Bahan Langsung Diperlukan",
        columns: [
          { header: isEn ? "No." : "Bil.", align: "center", widthWeight: 0.55 },
          { header: isEn ? "Direct Material" : "Bahan Langsung", align: "left", widthWeight: 2.6 },
          { header: isEn ? "Required Quantity" : "Kuantiti Diperlukan", align: "right", widthWeight: 1.35 },
          { header: isEn ? "Unit" : "Unit", align: "center", widthWeight: 0.9 },
          { header: isEn ? "Unit Price" : "Harga Seunit", align: "right", widthWeight: 1.3 },
          { header: isEn ? "Total Cost" : "Jumlah Kos", align: "right", widthWeight: 1.35 },
        ],
        rows: materialRows,
      },
    ];

    if (batchLabor.length > 0) {
      const laborRows: PdfReportRow[] = batchLabor.map((l, idx) => ({
        kind: "data",
        cells: [
          idx + 1,
          l.nama || "-",
          l.requiredHours.toFixed(2),
          f(l.rate),
          f(l.itemCost),
        ],
      }));
      laborRows.push({
        kind: "total",
        cells: [
          "",
          isEn ? "Total Direct Labour Cost" : "Jumlah Kos Buruh Langsung",
          "",
          "",
          f(totalLaborCost),
        ],
      });
      tables.push({
        title: isEn ? "2. Direct Labour Allocation" : "2. Agihan Buruh Langsung",
        columns: [
          { header: isEn ? "No." : "Bil.", align: "center", widthWeight: 0.55 },
          { header: isEn ? "Labour Task" : "Tugasan Buruh", align: "left", widthWeight: 3.0 },
          { header: isEn ? "Required Hours" : "Jam Diperlukan", align: "right", widthWeight: 1.4 },
          { header: isEn ? "Hourly Rate" : "Kadar Sejam", align: "right", widthWeight: 1.4 },
          { header: isEn ? "Total Cost" : "Jumlah Kos", align: "right", widthWeight: 1.5 },
        ],
        rows: laborRows,
      });
    }

    const summaryRows: PdfReportRow[] = [
      {
        kind: "data" as const,
        cells: [
          isEn ? "Recommended Unit Selling Price" : "Harga Jualan Seunit Dicadangkan",
          f(recommendedUnitPrice),
        ],
      },
      {
        kind: "data" as const,
        cells: [
          isEn ? `Product Subtotal (${validQty} ${unitLabel})` : `Subjumlah Produk (${validQty} ${unitLabel})`,
          f(subtotalProducts),
        ],
      },
      {
        kind: "data" as const,
        cells: [isEn ? "Delivery / Logistics Fee" : "Kos Penghantaran / Logistik", f(deliveryFee)],
      },
      {
        kind: "data" as const,
        cells: [isEn ? "Custom Event Packaging" : "Pembungkusan Khas Acara", f(customPackagingFee)],
      },
      ...(expeditedFee > 0
        ? [
            {
              kind: "data" as const,
              cells: [isEn ? "Rush Order Surcharge" : "Caj Pesanan Segera", f(expeditedFee)],
            },
          ]
        : []),
      {
        kind: "total" as const,
        cells: [
          isEn ? "GRAND TOTAL QUOTATION" : "JUMLAH KESELURUHAN SEBUT HARGA",
          f(grandTotalQuote),
        ],
      },
      {
        kind: "subtotal" as const,
        cells: [
          isEn ? "Estimated Production Cost" : "Anggaran Kos Pengeluaran",
          f(totalProductionCost),
        ],
      },
      {
        kind: "subtotal" as const,
        cells: [
          isEn ? "Projected Gross Profit" : "Anggaran Untung Kasar",
          `${f(projectedGrossProfit)} (${effectiveMarginPct.toFixed(1)}%)`,
        ],
      },
    ];

    tables.push({
      title: isEn
        ? `${batchLabor.length > 0 ? "3" : "2"}. Quotation Financial Summary`
        : `${batchLabor.length > 0 ? "3" : "2"}. Ringkasan Kewangan Sebut Harga`,
      columns: [
        { header: isEn ? "Item" : "Butiran", align: "left" as const, widthWeight: 3.4 },
        { header: isEn ? "Amount" : "Jumlah", align: "right" as const, widthWeight: 1.6 },
      ],
      rows: summaryRows,
    });

    generateFormalPdfReport({
      lang: isEn ? "en" : "ms",
      companyName: config.namaSyarikat || "SmartCost",
      companySubtitle: companySubtitleParts.join("  •  "),
      reportTitle: isEn
        ? "Bulk Order Materials & Quotation Report"
        : "Laporan Senarai Bahan & Sebut Harga Pesanan Pukal",
      reportSubtitle: quotationNotes ? `${isEn ? "Notes:" : "Nota:"} ${quotationNotes}` : undefined,
      filenamePrefix: isEn
        ? "bulk-order-quotation"
        : "laporan-sebut-harga-pesanan",
      orientation: "portrait",
      metadata: [
        { label: isEn ? "Client" : "Pelanggan", value: clientName || "-" },
        { label: isEn ? "Product" : "Produk", value: config.namaProduk || "-" },
        { label: isEn ? "Order Quantity" : "Kuantiti Pesanan", value: `${validQty} ${unitLabel}` },
        { label: isEn ? "Date" : "Tarikh", value: formatLocalizedDate(new Date(), lang) },
      ],
      tables,
      footerNote: isEn
        ? "Calculated directly from active SmartCost recipe standards and quotation settings."
        : "Dijana secara terus daripada rekod resipi piawai dan tetapan sebut harga aktif SmartCost.",
    });
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Save Success Banner */}
      {savedSuccessMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-xl text-xs font-bold flex items-center gap-2 animate-fadeIn">
          <Check className="w-4 h-4 text-emerald-600" />
          <span>{savedSuccessMsg}</span>
        </div>
      )}

      {/* 1. EXECUTIVE HEADER BANNER */}
      <section className="bg-white rounded-xl p-5 sm:p-6 border border-slate-200/90 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[11px] font-mono font-bold text-slate-500 uppercase tracking-wider">
            <Calculator className="w-3.5 h-3.5 text-blue-600" />
            <span>{lang === "en" ? "B2B Bulk Quotation & Wholesale Contract Engine" : "Kalkulator Sebut Harga Pukal B2B & Kontrak Borong"}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-display font-extrabold text-slate-900 tracking-tight">
            {lang === "en" ? "B2B Bulk Order & Wholesale Quotation Calculator" : "Sebut Harga & Pengiraan Pesanan Pukal Korporat"}
          </h2>
          <p className="text-xs text-slate-500 max-w-2xl leading-relaxed">
            {lang === "en"
              ? "Accurately compute batch contract pricing based on live ingredient yield, labour allocation, and targeted operating margins."
              : "Jana sebut harga menguntungkan untuk pesanan katering, kontrak borong, dan majlis korporat berpandukan kos bahan langsung, waktu buruh, dan sasaran margin."}
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={handleSaveQuotation}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
            title={lang === "en" ? "Save quotation to company history" : "Simpan sebut harga ke rekod syarikat"}
          >
            <span>{lang === "en" ? "Save Quote" : "Simpan Draf"}</span>
          </button>

          {savedQuotes.length > 0 && (
            <button
              onClick={() => setShowSavedDrawer(!showSavedDrawer)}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold border border-slate-200 flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
            >
              <span>{lang === "en" ? `History (${savedQuotes.length})` : `Rekod (${savedQuotes.length})`}</span>
            </button>
          )}

          <button
            onClick={handleCopyQuotation}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer shadow-2xs"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-sky-400" />}
            <span>{copied ? (lang === "en" ? "Copied" : "Disalin") : (lang === "en" ? "Copy Quote" : "Salin Sebut Harga")}</span>
          </button>
          
          <button
            onClick={handleDownloadBOM}
            disabled={orderQty <= 0}
            title={
              orderQty <= 0
                ? lang === "en"
                  ? "Enter an order quantity greater than 0 to export PDF"
                  : "Masukkan kuantiti pesanan melebihi 0 untuk memuat turun PDF"
                : undefined
            }
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold border flex items-center gap-2 transition-all shadow-2xs ${
              orderQty <= 0
                ? "bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed"
                : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200 cursor-pointer"
            }`}
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>{lang === "en" ? "Download PDF" : "Muat Turun PDF"}</span>
          </button>

          <button
            onClick={() => window.print()}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold border border-slate-200 flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
            title={lang === "en" ? "Print or save as PDF" : "Cetak atau simpan sebagai PDF"}
          >
            <span>{lang === "en" ? "Print" : "Cetak"}</span>
          </button>

          {onClose && (
            <button
              onClick={onClose}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
              title={lang === "en" ? "Close" : "Tutup"}
            >
              <X className="w-4 h-4 text-slate-300" />
              <span>{lang === "en" ? "Close" : "Tutup"}</span>
            </button>
          )}
        </div>
      </section>

      {(orderQty <= 0 || fixedAllocBase <= 0 || bahanMentah.length === 0) && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 text-xs sm:text-sm text-amber-900 dark:text-amber-200 space-y-1">
          {orderQty <= 0 && (
            <p>
              {lang === "en"
                ? "Order quantity is 0 or empty. Enter a quantity greater than 0 to compute totals and download a valid PDF quotation."
                : "Kuantiti pesanan kini 0 atau kosong. Masukkan kuantiti melebihi 0 untuk mengira jumlah dan memuat turun sebut harga PDF yang lengkap."}
            </p>
          )}
          {fixedAllocBase <= 0 && (
            <p>
              {lang === "en"
                ? "Fixed overhead allocation is currently RM 0.00 because standard sales volume and batch output are 0. Enter a target volume in Standard Costing to include fixed cost share."
                : "Agihan kos tetap kini RM 0.00 kerana anggaran jualan dan saiz kelompok piawai ialah 0. Isi sasaran jualan pada tab Kos Piawai untuk memasukkan bahagian kos tetap."}
            </p>
          )}
          {bahanMentah.length === 0 && (
            <p>
              {lang === "en"
                ? "No recipe ingredients found for this product yet. Add raw materials in Standard Costing to generate a full bill of materials."
                : "Tiada bahan resipi direkodkan bagi produk ini lagi. Tambah bahan mentah pada tab Kos Piawai untuk menjana senarai bahan lengkap."}
            </p>
          )}
        </div>
      )}

      {/* Saved Quotes Drawer / Modal View */}
      {showSavedDrawer && (
        <section className="bg-slate-50 border border-slate-200 rounded-xl p-4 shadow-xs space-y-3 animate-fadeIn">
          <div className="flex items-center justify-between pb-2 border-b border-slate-200">
            <span className="text-xs font-bold font-mono text-slate-700 uppercase">
              {lang === "en" ? "Saved Commercial Quotations" : "Senarai Sebut Harga Tersimpan"}
            </span>
            <button
              onClick={() => setShowSavedDrawer(false)}
              className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer font-bold"
            >
              ✕
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {savedQuotes.map((q) => (
              <div key={q.id} className="p-3 bg-white rounded-lg border border-slate-200 space-y-2 flex flex-col justify-between shadow-2xs">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-slate-900 truncate max-w-[160px]">{q.clientName}</span>
                    <span className="text-[10px] text-slate-400 font-mono">{q.date}</span>
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    <span>{fNum(q.quantity)} {unitLabel}</span> · <span className="font-mono font-bold text-emerald-700">{f(q.grandTotal)}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <button
                    onClick={() => handleLoadSavedQuote(q)}
                    className="text-[11px] font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                  >
                    {lang === "en" ? "Load Quote" : "Muat Semula"}
                  </button>
                  <button
                    onClick={() => handleDeleteSavedQuote(q.id)}
                    className="text-[11px] text-rose-500 hover:text-rose-700 cursor-pointer"
                  >
                    {lang === "en" ? "Delete" : "Padam"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 2. MAIN 2-COLUMN WORKSPACE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Column: Order Parameters Form (5 Cols) */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-600" />
                <span>{lang === "en" ? "Client & Order Specifications" : "Spesifikasi Pelanggan & Pesanan"}</span>
              </h3>
              <span className="text-[10px] font-mono text-slate-400 uppercase">{t.batchQuotation.inputParams}</span>
            </div>

            {/* Client / Event Name */}
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">
                {lang === "en" ? "Client / Company Name" : "Nama Pelanggan / Syarikat"}
              </label>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                onKeyDown={(e) => handleInputEnterKey(e)}
                placeholder={t.batchQuotation.clientPlaceholder}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-600 rounded-lg text-xs font-medium text-slate-800 outline-hidden transition-all"
              />
            </div>

            {/* Order Quantity & Target Margin */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  {lang === "en" ? "Batch Quantity" : "Kuantiti Pukal"} ({unitLabel})
                </label>
                <DecimalNumberInput
                  min={1}
                  step="any"
                  value={orderQty}
                  onChangeValue={setOrderQty}
                  onKeyDown={(e) => handleInputEnterKey(e)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-600 rounded-lg text-xs font-bold font-mono text-slate-900 outline-hidden transition-all"
                />
                {/* Quick Volume Preset Chips */}
                <div className="flex flex-wrap gap-1 pt-1">
                  {[50, 100, 200, 300, 500, 1000].map((qtyVal) => (
                    <button
                      key={qtyVal}
                      type="button"
                      onClick={() => setOrderQty(qtyVal)}
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold transition-all cursor-pointer ${
                        orderQty === qtyVal
                          ? "bg-[#0b3c7a] text-white shadow-2xs"
                          : "bg-slate-100 hover:bg-slate-200 text-slate-600"
                      }`}
                    >
                      {qtyVal}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  {lang === "en" ? "Target Margin (%)" : "Sasaran Margin (%)"}
                </label>
                <div className="relative">
                  <DecimalNumberInput
                    min={5}
                    max={80}
                    step="any"
                    value={targetMarginPct}
                    onChangeValue={setTargetMarginPct}
                    onKeyDown={(e) => handleInputEnterKey(e)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-600 rounded-lg text-xs font-bold font-mono text-slate-900 outline-hidden transition-all"
                  />
                  <span className="absolute inset-y-0 right-0 flex items-center pr-3 font-mono text-xs text-slate-400 font-bold">
                    %
                  </span>
                </div>
                {/* Quick Margin Preset Chips */}
                <div className="flex flex-wrap gap-1 pt-1">
                  {[30, 35, 40, 45, 50].map((mVal) => (
                    <button
                      key={mVal}
                      type="button"
                      onClick={() => setTargetMarginPct(mVal)}
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold transition-all cursor-pointer ${
                        targetMarginPct === mVal
                          ? "bg-emerald-700 text-white shadow-2xs"
                          : "bg-slate-100 hover:bg-slate-200 text-slate-600"
                      }`}
                    >
                      {mVal}%
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Additional Surcharges Section */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider block">
                {lang === "en" ? "Additional Service Fees & Surcharges" : "Caj Tambahan & Logistik"}
              </span>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-[10px] font-mono text-slate-500 uppercase">{lang === "en" ? "Delivery" : "Logistik"}</label>
                  <DecimalNumberInput
                    min={0}
                    step="any"
                    value={deliveryFee}
                    onChangeValue={setDeliveryFee}
                    onKeyDown={(e) => handleInputEnterKey(e)}
                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono font-bold text-slate-800"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[10px] font-mono text-slate-500 uppercase">{lang === "en" ? "Packaging" : "Kotak Khas"}</label>
                  <DecimalNumberInput
                    min={0}
                    step="any"
                    value={customPackagingFee}
                    onChangeValue={setCustomPackagingFee}
                    onKeyDown={(e) => handleInputEnterKey(e)}
                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono font-bold text-slate-800"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[10px] font-mono text-slate-500 uppercase">{lang === "en" ? "Rush Order" : "Caj Segera"}</label>
                  <DecimalNumberInput
                    min={0}
                    step="any"
                    value={expeditedFee}
                    onChangeValue={setExpeditedFee}
                    onKeyDown={(e) => handleInputEnterKey(e)}
                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono font-bold text-slate-800"
                  />
                </div>
              </div>
            </div>

            {/* Terms & Notes */}
            <div className="space-y-1 pt-2 border-t border-slate-100">
              <label className="block text-xs font-semibold text-slate-700">
                {lang === "en" ? "Quotation Terms & Conditions" : "Terma Sebut Harga & Syarat Pembayaran"}
              </label>
              <textarea
                rows={2}
                value={quotationNotes}
                onChange={(e) => setQuotationNotes(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-600 rounded-lg text-xs text-slate-800 outline-hidden transition-all"
              />
            </div>
          </section>

          {/* Bill of Materials Scaling Checklist */}
          <section className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h4 className="text-xs font-bold text-slate-900 flex items-center gap-2">
                <Utensils className="w-3.5 h-3.5 text-blue-600" />
                <span>
                  {lang === "en"
                    ? `Bill of Materials (BOM) for ${validQty} ${unitLabel}`
                    : `Senarai Bahan (BOM) untuk ${validQty} ${unitLabel}`}
                </span>
              </h4>
              <span className="text-xs font-mono font-bold text-slate-700 tabular-nums">
                {f(batchMaterialCost)}
              </span>
            </div>

            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1 text-xs">
              {batchBOM.map((b) => (
                <div key={b.id} className="flex items-center justify-between p-2 bg-slate-50/80 rounded-lg border border-slate-100">
                  <div className="min-w-0 pr-2">
                    <span className="font-semibold text-slate-800 block truncate">{b.nama}</span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {fNum(b.requiredQty)} {b.unit} @ {f(b.rate)}
                    </span>
                  </div>
                  <span className="font-mono font-bold text-slate-900 tabular-nums shrink-0">
                    {f(b.itemCost)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right Column: Formal Quotation Preview & Financial Return (7 Cols) */}
        <div className="lg:col-span-7 space-y-6">
          
          {/* Formal Commercial Quotation Invoice Card */}
          <section className="bg-white rounded-xl border border-slate-300 p-6 shadow-xs space-y-5">
            {/* Header Lockup */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <span className="text-[10px] font-mono font-bold text-blue-700 tracking-wider uppercase block">
                  {t.batchQuotation.officialHeader}
                </span>
                <h3 className="text-lg font-display font-extrabold text-slate-900 uppercase tracking-tight mt-0.5">
                  {config.namaSyarikat || "SMARTCOST ENTERPRISE"}
                </h3>
                <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                  {t.batchQuotation.refLabel} QT-{Date.now().toString().slice(-6)} · {t.batchQuotation.dateLabel} {formatLocalizedDate(new Date(), lang)}
                </p>
              </div>

              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 sm:text-right shrink-0">
                <span className="text-[10px] font-mono text-slate-400 block uppercase">{t.batchQuotation.recipientLabel}</span>
                <span className="font-bold text-xs text-slate-900 block truncate max-w-[200px]">
                  {clientName || t.batchQuotation.defaultClient}
                </span>
              </div>
            </div>

            {/* Line Items Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] font-mono text-slate-500 uppercase bg-slate-50/60">
                    <th className="py-2 px-3">{t.batchQuotation.itemCol}</th>
                    <th className="py-2 px-3 text-center">{t.batchQuotation.qtyCol}</th>
                    <th className="py-2 px-3 text-right">{t.batchQuotation.unitPriceCol}</th>
                    <th className="py-2 px-3 text-right">{t.batchQuotation.totalCol} ({config.currency})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  <tr>
                    <td className="py-2.5 px-3 font-sans">
                      <div className="font-bold text-slate-900 text-xs">{config.namaProduk}</div>
                      <div className="text-[10px] text-slate-400 font-sans mt-0.5">
                        {t.batchQuotation.quoteNote}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-center text-slate-700 font-bold tabular-nums">
                      {fNum(validQty)} {unitLabel}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-slate-900 tabular-nums">
                      {f(recommendedUnitPrice)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-extrabold text-slate-900 tabular-nums">
                      {f(subtotalProducts)}
                    </td>
                  </tr>

                  {deliveryFee > 0 && (
                    <tr>
                      <td className="py-2 px-3 font-sans text-slate-700 text-xs">
                        {lang === "en" ? "Logistics & Delivery Surcharge" : "Caj Logistik & Penghantaran"}
                      </td>
                      <td className="py-2 px-3 text-center text-slate-500">
                        {t.batchQuotation.oneTrip}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-600 tabular-nums">{f(deliveryFee)}</td>
                      <td className="py-2 px-3 text-right font-bold text-slate-800 tabular-nums">{f(deliveryFee)}</td>
                    </tr>
                  )}

                  {customPackagingFee > 0 && (
                    <tr>
                      <td className="py-2 px-3 font-sans text-slate-700 text-xs">
                        {lang === "en" ? "Custom Packaging & Presentation Boxes" : "Kotak Khas & Pembungkusan Acara"}
                      </td>
                      <td className="py-2 px-3 text-center text-slate-500">
                        {lang === "en" ? "1 Pkg" : "1 Pakej"}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-600 tabular-nums">{f(customPackagingFee)}</td>
                      <td className="py-2 px-3 text-right font-bold text-slate-800 tabular-nums">{f(customPackagingFee)}</td>
                    </tr>
                  )}

                  {expeditedFee > 0 && (
                    <tr>
                      <td className="py-2 px-3 font-sans text-slate-700 text-xs">
                        {lang === "en" ? "Rush Order Priority Fee" : "Caj Pesanan Segera"}
                      </td>
                      <td className="py-2 px-3 text-center text-slate-500">
                        {lang === "en" ? "1 Fee" : "1 Yuran"}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-600 tabular-nums">{f(expeditedFee)}</td>
                      <td className="py-2 px-3 text-right font-bold text-slate-800 tabular-nums">{f(expeditedFee)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Grand Total Box */}
            <div className="bg-slate-900 rounded-lg p-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-mono tracking-wider text-slate-400 uppercase block">
                  {lang === "en" ? "CONTRACT INVOICE GRAND TOTAL" : "JUMLAH KESELURUHAN INVOIS KONTRAK"}
                </span>
                <span className="text-2xl font-display font-extrabold tracking-tight text-white font-mono tabular-nums">
                  {f(grandTotalQuote)}
                </span>
              </div>
              <div className="sm:text-right">
                <span className="text-[10px] font-mono text-sky-400 block uppercase font-bold">
                  {lang === "en" ? "EQUIVALENT RETAIL VALUE" : "NILAI RUNCIT SETARA"}
                </span>
                <span className="text-xs font-mono text-slate-300">
                  {f(regularRetailPrice * validQty)}
                </span>
              </div>
            </div>

            {/* Quotation Footer Notes */}
            <div className="text-xs text-slate-600 pt-2 border-t border-slate-100 space-y-1">
              <span className="font-bold text-slate-800 block text-[10px] font-mono uppercase">
                {lang === "en" ? "Payment & Acceptance Terms:" : "Syarat Pembayaran & Penerimaan:"}
              </span>
              <p className="italic text-[11px] leading-relaxed text-slate-500">{quotationNotes}</p>
            </div>
          </section>

          {/* Internal Profitability & Margin Health Card */}
          <section className="bg-emerald-50/60 border border-emerald-200/90 rounded-xl p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-emerald-950 flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
                <span>
                  {lang === "en" ? "Contract Net Profit & Margin Analysis" : "Analisis Margin & Keuntungan Bersih Kontrak"}
                </span>
              </h4>
              <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 rounded font-mono font-bold text-xs">
                {t.batchQuotation.marginLabel} {effectiveMarginPct.toFixed(1)}%
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono">
              <div className="p-2.5 bg-white rounded-lg border border-emerald-100">
                <span className="text-[10px] text-slate-400 uppercase block">
                  {lang === "en" ? "Variable Cost" : "Kos Berubah"}
                </span>
                <span className="font-bold text-slate-900 tabular-nums">{f(batchDirectCost)}</span>
              </div>

              <div className="p-2.5 bg-white rounded-lg border border-emerald-100">
                <span className="text-[10px] text-slate-400 uppercase block">
                  {lang === "en" ? "Unit Cost" : "Kos Seunit"}
                </span>
                <span className="font-bold text-slate-900 tabular-nums">{f(unitVarCost)}</span>
              </div>

              <div className="p-2.5 bg-white rounded-lg border border-emerald-100">
                <span className="text-[10px] text-slate-400 uppercase block">
                  {lang === "en" ? "Fixed Overhead" : "Kos Tetap"}
                </span>
                <span className="font-bold text-slate-900 tabular-nums">{f(allocatedFixedCost)}</span>
              </div>

              <div className="p-2.5 bg-white rounded-lg border border-emerald-100">
                <span className="text-[10px] text-emerald-700 uppercase block font-bold">
                  {lang === "en" ? "Net Profit" : "Untung Bersih"}
                </span>
                <span className="font-extrabold text-emerald-800 text-xs tabular-nums">{f(projectedGrossProfit)}</span>
              </div>
            </div>

            <p className="text-xs text-emerald-900/80 leading-relaxed">
              {lang === "en" ? (
                <>
                  This order yields a net contribution of <strong className="font-mono">{f(projectedGrossProfit)}</strong> after covering all raw ingredients, direct labour, and fixed overhead absorption.
                </>
              ) : (
                <>
                  Pesanan ini menjana sumbangan bersih sebanyak <strong className="font-mono">{f(projectedGrossProfit)}</strong> setelah menolak keseluruhan kos bahan langsung, kos buruh langsung dan agihan kos tetap.
                </>
              )}
            </p>
          </section>

        </div>

      </div>
    </div>
  );
}
