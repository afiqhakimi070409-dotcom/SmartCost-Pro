/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Formal Black & White A4 PDF Report Generator for SmartCost
 * - Pure vector jsPDF output (crisp print quality, zero oklch/CSS parsing issues)
 * - Automatic portrait/landscape selection based on column width
 * - Repeats table header cleanly across multi-page reports
 * - Standardized kebab-case filenames with active company name and YYYY-MM-DD date
 */

import jsPDF from "jspdf";
import { Language, formatLocalizedDateTime } from "./i18n";

export interface PdfReportColumn {
  header: string;
  align?: "left" | "center" | "right";
  widthWeight?: number;
}

export type PdfReportRowKind = "data" | "subtotal" | "total" | "section";

export interface PdfReportRow {
  cells: Array<string | number>;
  kind?: PdfReportRowKind;
}

export interface PdfReportTable {
  title?: string;
  columns: PdfReportColumn[];
  rows: PdfReportRow[];
}

export interface PdfReportMetaItem {
  label: string;
  value: string;
}

export interface PdfReportOptions {
  lang: Language;
  companyName: string;
  companySubtitle?: string;
  reportTitle: string;
  reportSubtitle?: string;
  filenamePrefix: string;
  orientation?: "auto" | "portrait" | "landscape";
  metadata?: PdfReportMetaItem[];
  tables: PdfReportTable[];
  footerNote?: string;
  generatedAt?: Date;
}

function slugifyPart(input: string): string {
  return (input || "syarikat")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "syarikat";
}

function sanitizePdfCellText(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return "-";
    return Object.is(raw, -0) ? "0" : String(raw);
  }
  const str = String(raw);
  if (!str) return "";
  if (/^(?:nan|infinity|-infinity|undefined|null)$/i.test(str.trim())) {
    return "-";
  }
  return str
    .replace(/\b(?:NaN|Infinity|-Infinity|undefined)\b/g, "-")
    .replace(/(^|[\s(])-0(\.0+)\b/g, "$10$2")
    .replace(/([A-Za-z]+)\s*-0(\.0+)\b/g, "$1 0$2")
    .replace(/-\s*([A-Za-z]+)\s+0(\.0+)\b/g, "$1 0$2");
}

function formatIsoDateLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function buildPdfFilename(
  reportPrefix: string,
  companyName: string,
  date: Date = new Date()
): string {
  const safePrefix = slugifyPart(reportPrefix);
  const safeCompany = slugifyPart(companyName);
  const datePart = formatIsoDateLocal(date);
  return `${safePrefix}-${safeCompany}-${datePart}.pdf`;
}

export function generateFormalPdfReport(options: PdfReportOptions): void {
  const {
    lang,
    companyName,
    companySubtitle,
    reportTitle,
    reportSubtitle,
    filenamePrefix,
    orientation = "auto",
    metadata = [],
    tables,
    footerNote,
    generatedAt = new Date(),
  } = options;

  const isEn = lang === "en";
  const maxCols = tables.reduce((acc, tbl) => Math.max(acc, tbl.columns.length), 0);
  const resolvedOrientation: "portrait" | "landscape" =
    orientation === "auto"
      ? maxCols >= 6
        ? "landscape"
        : "portrait"
      : orientation;

  const doc = new jsPDF({
    orientation: resolvedOrientation,
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const marginTop = 14;
  const marginBottom = 16;
  const contentWidth = pageWidth - marginX * 2;
  const usableBottom = pageHeight - marginBottom;

  const generatedLabel = isEn ? "Generated:" : "Tarikh & Masa Dijana:";
  const generatedText = formatLocalizedDateTime(generatedAt, lang, {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const safeCompanyName = (companyName || "SmartCost").trim();

  // Draw crisp monochrome report header on page 1
  let y = marginTop;

  // Heavy top ink rule
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.7);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 5.5;

  // Company name (left) & generated timestamp (right)
  doc.setTextColor(0, 0, 0);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  const companyLines = doc.splitTextToSize(safeCompanyName.toUpperCase(), contentWidth * 0.62);
  doc.text(companyLines, marginX, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(60, 60, 60);
  doc.text(`${generatedLabel} ${generatedText}`, pageWidth - marginX, y - 0.5, { align: "right" });

  y += companyLines.length * 4.8;

  if (companySubtitle && companySubtitle.trim()) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(55, 55, 55);
    const subLines = doc.splitTextToSize(companySubtitle.trim(), contentWidth);
    doc.text(subLines, marginX, y);
    y += subLines.length * 3.8;
  }

  y += 1.5;

  // Report Title
  doc.setTextColor(0, 0, 0);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  const titleLines = doc.splitTextToSize(reportTitle, contentWidth);
  doc.text(titleLines, marginX, y);
  y += titleLines.length * 4.6;

  if (reportSubtitle && reportSubtitle.trim()) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(55, 55, 55);
    const rSubLines = doc.splitTextToSize(reportSubtitle.trim(), contentWidth);
    doc.text(rSubLines, marginX, y);
    y += rSubLines.length * 3.8;
  }

  // Thin divider under header
  y += 1;
  doc.setDrawColor(40, 40, 40);
  doc.setLineWidth(0.35);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 4.5;

  // Optional metadata box (2-column compact monochrome grid)
  if (metadata.length > 0) {
    const colCount = resolvedOrientation === "landscape" ? 3 : 2;
    const cellW = contentWidth / colCount;
    const rowCount = Math.ceil(metadata.length / colCount);
    const metaRowH = 6.2;
    const boxH = rowCount * metaRowH + 2.5;

    doc.setFillColor(248, 248, 248);
    doc.setDrawColor(180, 180, 180);
    doc.setLineWidth(0.2);
    doc.rect(marginX, y, contentWidth, boxH, "FD");

    metadata.forEach((item, idx) => {
      const r = Math.floor(idx / colCount);
      const c = idx % colCount;
      const cellX = marginX + c * cellW + 2.5;
      const cellY = y + r * metaRowH + 4.4;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.2);
      doc.setTextColor(70, 70, 70);
      const lbl = `${item.label}: `;
      const lblW = doc.getTextWidth(lbl);
      doc.text(lbl, cellX, cellY);

      doc.setFont("helvetica", "normal");
      doc.setTextColor(0, 0, 0);
      const maxValW = Math.max(10, cellW - lblW - 5);
      const valText = doc.splitTextToSize(sanitizePdfCellText(item.value) || "-", maxValW)[0] || "-";
      doc.text(valText, cellX + lblW, cellY);
    });

    y += boxH + 5;
  }

  // Helper to render continuation mini-header when adding pages
  const startNewPage = () => {
    doc.addPage();
    y = marginTop;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(0, 0, 0);
    doc.text(`${safeCompanyName} — ${reportTitle}`, marginX, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(80, 80, 80);
    doc.text(generatedText, pageWidth - marginX, y, { align: "right" });
    y += 2;
    doc.setDrawColor(120, 120, 120);
    doc.setLineWidth(0.25);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 4.5;
  };

  // Render each table cleanly
  for (const tbl of tables) {
    if (!tbl.columns.length) continue;

    if (tbl.title) {
      if (y + 14 > usableBottom) {
        startNewPage();
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(0, 0, 0);
      doc.text(tbl.title, marginX, y);
      y += 2.5;
    }

    const totalWeight = tbl.columns.reduce((sum, col) => sum + (col.widthWeight || 1), 0);
    const colWidths = tbl.columns.map((col) => ((col.widthWeight || 1) / totalWeight) * contentWidth);
    const padX = 2.2;
    const padY = 1.9;
    const headerFontSize = resolvedOrientation === "landscape" ? 7.4 : 7.8;
    const bodyFontSize = resolvedOrientation === "landscape" ? 7.2 : 7.6;
    const lineHeight = 3.4;

    const drawTableHeader = () => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(headerFontSize);

      const headerLinesList = tbl.columns.map((col, idx) =>
        doc.splitTextToSize(col.header, Math.max(8, colWidths[idx] - padX * 2))
      );
      const maxHeaderLines = Math.max(1, ...headerLinesList.map((lines) => lines.length));
      const headerH = maxHeaderLines * lineHeight + padY * 2;

      if (y + headerH > usableBottom) {
        startNewPage();
      }

      doc.setFillColor(238, 238, 238);
      doc.setDrawColor(40, 40, 40);
      doc.setLineWidth(0.3);
      doc.rect(marginX, y, contentWidth, headerH, "FD");

      let curX = marginX;
      tbl.columns.forEach((col, idx) => {
        const w = colWidths[idx];
        const lines = headerLinesList[idx];
        const align = col.align || "left";
        const textX =
          align === "right" ? curX + w - padX : align === "center" ? curX + w / 2 : curX + padX;
        doc.setTextColor(0, 0, 0);
        doc.text(lines, textX, y + padY + 2.5, { align });

        // Vertical hairline separator
        if (idx > 0) {
          doc.setDrawColor(190, 190, 190);
          doc.setLineWidth(0.15);
          doc.line(curX, y, curX, y + headerH);
        }
        curX += w;
      });

      y += headerH;
    };

    drawTableHeader();

    for (const row of tbl.rows) {
      const kind: PdfReportRowKind = row.kind || "data";

      if (kind === "section") {
        const secText = sanitizePdfCellText(row.cells[0]);
        const secH = 6.2;
        if (y + secH > usableBottom) {
          startNewPage();
          drawTableHeader();
        }
        doc.setFillColor(244, 244, 244);
        doc.setDrawColor(140, 140, 140);
        doc.setLineWidth(0.2);
        doc.rect(marginX, y, contentWidth, secH, "FD");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(bodyFontSize);
        doc.setTextColor(0, 0, 0);
        doc.text(secText, marginX + padX, y + 4.2);
        y += secH;
        continue;
      }

      const isBold = kind === "subtotal" || kind === "total";
      doc.setFont("helvetica", isBold ? "bold" : "normal");
      doc.setFontSize(bodyFontSize);

      const cellLinesList = tbl.columns.map((_, idx) => {
        const raw = sanitizePdfCellText(row.cells[idx]);
        return doc.splitTextToSize(raw, Math.max(8, colWidths[idx] - padX * 2));
      });
      const maxLines = Math.max(1, ...cellLinesList.map((lines) => lines.length));
      const rowH = maxLines * lineHeight + padY * 2;

      if (y + rowH > usableBottom) {
        startNewPage();
        drawTableHeader();
        doc.setFont("helvetica", isBold ? "bold" : "normal");
        doc.setFontSize(bodyFontSize);
      }

      // Monochrome row shading
      if (kind === "total") {
        doc.setFillColor(232, 232, 232);
        doc.setDrawColor(0, 0, 0);
        doc.setLineWidth(0.35);
        doc.rect(marginX, y, contentWidth, rowH, "FD");
      } else if (kind === "subtotal") {
        doc.setFillColor(245, 245, 245);
        doc.setDrawColor(120, 120, 120);
        doc.setLineWidth(0.25);
        doc.rect(marginX, y, contentWidth, rowH, "FD");
      } else {
        doc.setDrawColor(200, 200, 200);
        doc.setLineWidth(0.15);
        doc.rect(marginX, y, contentWidth, rowH, "S");
      }

      let curX = marginX;
      tbl.columns.forEach((col, idx) => {
        const w = colWidths[idx];
        const lines = cellLinesList[idx];
        const align = col.align || "left";
        const textX =
          align === "right" ? curX + w - padX : align === "center" ? curX + w / 2 : curX + padX;
        doc.setTextColor(0, 0, 0);
        doc.text(lines, textX, y + padY + 2.5, { align });

        if (idx > 0) {
          doc.setDrawColor(kind === "total" ? 120 : 210, kind === "total" ? 120 : 210, kind === "total" ? 120 : 210);
          doc.setLineWidth(0.12);
          doc.line(curX, y, curX, y + rowH);
        }
        curX += w;
      });

      y += rowH;
    }

    y += 6;
  }

  if (footerNote && footerNote.trim()) {
    if (y + 10 > usableBottom) {
      startNewPage();
    }
    doc.setFont("helvetica", "italic");
    doc.setFontSize(7.5);
    doc.setTextColor(70, 70, 70);
    const noteLines = doc.splitTextToSize(footerNote.trim(), contentWidth);
    doc.text(noteLines, marginX, y);
  }

  // Stamp footer + page numbering across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    const footY = pageHeight - 9;
    doc.setDrawColor(160, 160, 160);
    doc.setLineWidth(0.2);
    doc.line(marginX, footY - 3, pageWidth - marginX, footY - 3);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(80, 80, 80);
    const leftFoot = isEn
      ? `SmartCost Official Report • ${safeCompanyName}`
      : `Laporan Rasmi SmartCost • ${safeCompanyName}`;
    const rightFoot = isEn ? `Page ${p} of ${totalPages}` : `Halaman ${p} daripada ${totalPages}`;
    doc.text(leftFoot, marginX, footY);
    doc.text(rightFoot, pageWidth - marginX, footY, { align: "right" });
  }

  const filename = buildPdfFilename(filenamePrefix, safeCompanyName, generatedAt);
  doc.save(filename);
}
