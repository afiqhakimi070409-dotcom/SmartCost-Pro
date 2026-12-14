/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Standard Financial Colors for SmartCost:
 * - GREEN (#16A34A): Profit, positive net/gross profit, favorable variances, positive growth
 * - AMBER (#D97706): Moderate performance, zero profit / break-even, warning indicators, neutral
 * - RED (#DC2626): Financial losses, negative profit, negative margin, unfavorable variances
 * - NEUTRAL NAVY (#061830): Primary dark card background (School Enterprise card, etc.)
 * - NEUTRAL BORDER (#0B3C7A): Subtle dark blue card borders
 */
export const FINANCIAL_COLORS = {
  GREEN: "#16A34A",
  AMBER: "#D97706",
  RED: "#DC2626",
  NEUTRAL_NAVY: "#061830",
  NEUTRAL_BORDER: "#0B3C7A",
} as const;

export type FinancialStatusType = "profit" | "moderate" | "loss";

export interface FinancialStatus {
  status: FinancialStatusType;
  colorHex: string;
  textColorClass: string;
  bgColorClass: string;
  borderColorClass: string;
  badgeBgClass: string;
  badgeTextClass: string;
  labelEn: string;
  labelMs: string;
}

/**
 * Evaluates profit status dynamically:
 * - > 0: Profit (Green #16A34A)
 * - = 0: Break-Even / Neutral (Amber #D97706)
 * - < 0: Loss (Red #DC2626)
 */
export function getProfitStatus(profit: number): FinancialStatus {
  if (profit > 0.00001) {
    return {
      status: "profit",
      colorHex: FINANCIAL_COLORS.GREEN,
      textColorClass: "text-[#16A34A] dark:text-[#16A34A]",
      bgColorClass: "bg-[#16A34A]/10",
      borderColorClass: "border-[#16A34A]/30",
      badgeBgClass: "bg-emerald-50 dark:bg-emerald-950/40",
      badgeTextClass: "text-[#16A34A] dark:text-emerald-400",
      labelEn: "Profit",
      labelMs: "Untung",
    };
  } else if (Math.abs(profit) <= 0.00001) {
    return {
      status: "moderate",
      colorHex: FINANCIAL_COLORS.AMBER,
      textColorClass: "text-[#D97706] dark:text-[#D97706]",
      bgColorClass: "bg-[#D97706]/10",
      borderColorClass: "border-[#D97706]/30",
      badgeBgClass: "bg-amber-50 dark:bg-amber-950/40",
      badgeTextClass: "text-[#D97706] dark:text-amber-400",
      labelEn: "Break-Even",
      labelMs: "Pulang Modal",
    };
  } else {
    return {
      status: "loss",
      colorHex: FINANCIAL_COLORS.RED,
      textColorClass: "text-[#DC2626] dark:text-[#DC2626]",
      bgColorClass: "bg-[#DC2626]/10",
      borderColorClass: "border-[#DC2626]/30",
      badgeBgClass: "bg-rose-50 dark:bg-rose-950/40",
      badgeTextClass: "text-[#DC2626] dark:text-rose-400",
      labelEn: "Loss",
      labelMs: "Rugi",
    };
  }
}

/**
 * Evaluates cost variance dynamically:
 * In cost accounting:
 * - Actual < Standard: Favorable (Green #16A34A) - saved money
 * - Actual = Standard: Neutral / On Budget (Amber #D97706)
 * - Actual > Standard: Unfavorable (Red #DC2626) - over budget
 */
export function getVarianceStatus(actualCost: number, standardCost: number): FinancialStatus {
  const diff = actualCost - standardCost;
  if (diff < -0.00001) {
    // Actual cost lower than standard -> Favorable
    return {
      status: "profit",
      colorHex: FINANCIAL_COLORS.GREEN,
      textColorClass: "text-[#16A34A] dark:text-[#16A34A]",
      bgColorClass: "bg-[#16A34A]/10",
      borderColorClass: "border-[#16A34A]/30",
      badgeBgClass: "bg-emerald-50 dark:bg-emerald-950/40",
      badgeTextClass: "text-[#16A34A] dark:text-emerald-400",
      labelEn: "Favourable Variance",
      labelMs: "Varians Menguntungkan",
    };
  } else if (Math.abs(diff) <= 0.00001) {
    return {
      status: "moderate",
      colorHex: FINANCIAL_COLORS.AMBER,
      textColorClass: "text-[#D97706] dark:text-[#D97706]",
      bgColorClass: "bg-[#D97706]/10",
      borderColorClass: "border-[#D97706]/30",
      badgeBgClass: "bg-amber-50 dark:bg-amber-950/40",
      badgeTextClass: "text-[#D97706] dark:text-amber-400",
      labelEn: "Moderate Performance",
      labelMs: "Prestasi Sederhana",
    };
  } else {
    // Actual cost higher than standard -> Unfavorable
    return {
      status: "loss",
      colorHex: FINANCIAL_COLORS.RED,
      textColorClass: "text-[#DC2626] dark:text-[#DC2626]",
      bgColorClass: "bg-[#DC2626]/10",
      borderColorClass: "border-[#DC2626]/30",
      badgeBgClass: "bg-rose-50 dark:bg-rose-950/40",
      badgeTextClass: "text-[#DC2626] dark:text-rose-400",
      labelEn: "Unfavourable Variance",
      labelMs: "Varians Tidak Menguntungkan",
    };
  }
}

/**
 * Evaluates a signed cost variance where Variance = Standard Cost - Actual Cost:
 * - > 0: Favourable (Green #16A34A)
 * - = 0: No variance / Neutral (Amber #D97706)
 * - < 0: Unfavourable (Red #DC2626)
 */
export function getVarianceByAmountStatus(varianceAmount: number): FinancialStatus {
  if (varianceAmount > 0.00001) {
    return {
      status: "profit",
      colorHex: FINANCIAL_COLORS.GREEN,
      textColorClass: "text-[#16A34A] dark:text-[#16A34A]",
      bgColorClass: "bg-[#16A34A]/10",
      borderColorClass: "border-[#16A34A]/30",
      badgeBgClass: "bg-emerald-50 dark:bg-emerald-950/40",
      badgeTextClass: "text-[#16A34A] dark:text-emerald-400",
      labelEn: "Favourable",
      labelMs: "Menguntungkan",
    };
  } else if (Math.abs(varianceAmount) <= 0.00001) {
    return {
      status: "moderate",
      colorHex: FINANCIAL_COLORS.AMBER,
      textColorClass: "text-[#D97706] dark:text-[#D97706]",
      bgColorClass: "bg-[#D97706]/10",
      borderColorClass: "border-[#D97706]/30",
      badgeBgClass: "bg-amber-50 dark:bg-amber-950/40",
      badgeTextClass: "text-[#D97706] dark:text-amber-400",
      labelEn: "No Variance",
      labelMs: "Tiada Varians",
    };
  } else {
    return {
      status: "loss",
      colorHex: FINANCIAL_COLORS.RED,
      textColorClass: "text-[#DC2626] dark:text-[#DC2626]",
      bgColorClass: "bg-[#DC2626]/10",
      borderColorClass: "border-[#DC2626]/30",
      badgeBgClass: "bg-rose-50 dark:bg-rose-950/40",
      badgeTextClass: "text-[#DC2626] dark:text-rose-400",
      labelEn: "Unfavourable",
      labelMs: "Tidak Menguntungkan",
    };
  }
}

/**
 * Evaluates margin percentage status dynamically:
 * - > 0%: Green (#16A34A)
 * - = 0%: Amber (#D97706)
 * - < 0%: Red (#DC2626)
 */
export function getMarginStatus(marginPercentage: number): FinancialStatus {
  if (marginPercentage > 0.00001) {
    return {
      status: "profit",
      colorHex: FINANCIAL_COLORS.GREEN,
      textColorClass: "text-[#16A34A] dark:text-[#16A34A]",
      bgColorClass: "bg-[#16A34A]/10",
      borderColorClass: "border-[#16A34A]/30",
      badgeBgClass: "bg-emerald-50 dark:bg-emerald-950/40",
      badgeTextClass: "text-[#16A34A] dark:text-emerald-400",
      labelEn: "Healthy Margin",
      labelMs: "Margin Sihat",
    };
  } else if (Math.abs(marginPercentage) <= 0.00001) {
    return {
      status: "moderate",
      colorHex: FINANCIAL_COLORS.AMBER,
      textColorClass: "text-[#D97706] dark:text-[#D97706]",
      bgColorClass: "bg-[#D97706]/10",
      borderColorClass: "border-[#D97706]/30",
      badgeBgClass: "bg-amber-50 dark:bg-amber-950/40",
      badgeTextClass: "text-[#D97706] dark:text-amber-400",
      labelEn: "Zero Margin",
      labelMs: "Margin Sifar",
    };
  } else {
    return {
      status: "loss",
      colorHex: FINANCIAL_COLORS.RED,
      textColorClass: "text-[#DC2626] dark:text-[#DC2626]",
      bgColorClass: "bg-[#DC2626]/10",
      borderColorClass: "border-[#DC2626]/30",
      badgeBgClass: "bg-rose-50 dark:bg-rose-950/40",
      badgeTextClass: "text-[#DC2626] dark:text-rose-400",
      labelEn: "Negative Margin",
      labelMs: "Margin Negatif",
    };
  }
}

/**
 * Generic financial color retriever:
 */
export function getFinancialColor(
  type: "profit" | "cost" | "variance" | "margin",
  value: number,
  baseline: number = 0
): FinancialStatus {
  switch (type) {
    case "profit":
      return getProfitStatus(value);
    case "variance":
      return getVarianceStatus(value, baseline);
    case "margin":
      return getMarginStatus(value);
    case "cost":
      return getVarianceStatus(value, baseline);
    default:
      return getProfitStatus(value);
  }
}

/**
 * Rounds a number cleanly to eliminate IEEE-754 floating-point drift
 * (e.g., 0.1 + 0.2 -> 0.3, 0.01 * 3 -> 0.03, 1.005 -> 1.01 at 2 decimals).
 */
export function roundToPrecision(val: number, decimals = 6): number {
  if (typeof val !== "number" || !Number.isFinite(val)) return 0;
  const factor = Math.pow(10, decimals);
  const nudged = val + (val >= 0 ? 1 : -1) * Number.EPSILON * Math.max(1, Math.abs(val));
  const rounded = Math.round(nudged * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Standard Malaysian Ringgit (MYR) Currency Formatter.
 * Prefix: "RM"
 * Comma separator for thousands and millions.
 * Displays 2 decimal places for values >= RM 0.01 or 0 (e.g., "RM 0.01", "RM 0.00"),
 * and up to 4 decimal places for non-zero sub-cent values (0 < |val| < 0.01, e.g., "RM 0.005").
 */
export function formatCurrencyRM(val: number | string, currency = "RM"): string {
  const num = typeof val === "string" ? parseFloat(val) : val;
  if (isNaN(num) || !isFinite(num)) {
    return `${currency} 0.00`;
  }
  const cleanNum = roundToPrecision(num, 6);
  const isNegative = cleanNum < -0.00001;
  const absNum = Math.abs(cleanNum);
  if (absNum < 0.00005) {
    return `${currency} 0.00`;
  }

  const rounded4 = roundToPrecision(absNum, 4);
  let formatted: string;
  if (rounded4 > 0 && rounded4 < 0.01) {
    formatted = rounded4.toLocaleString("en-US", {
      minimumFractionDigits: 3,
      maximumFractionDigits: 4,
    });
  } else {
    formatted = roundToPrecision(absNum, 2).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  return isNegative ? `-${currency} ${formatted}` : `${currency} ${formatted}`;
}

/**
 * Standard Percentage Formatter.
 * Example:
 * - 15 -> "15.00%"
 * - -12.5 -> "-12.50%"
 * - 0 -> "0.00%"
 */
export function formatPercentage(val: number | string, decimals = 2): string {
  const num = typeof val === "string" ? parseFloat(val) : val;
  if (isNaN(num) || !isFinite(num)) {
    return `0.${"0".repeat(decimals)}%`;
  }
  return `${roundToPrecision(num, Math.max(decimals, 4)).toFixed(decimals)}%`;
}

/**
 * Standard Quantity Formatter with thousands separators.
 * If number is an integer, avoids unnecessary trailing decimals.
 * If number has fractional part, displays up to 4 decimal places.
 */
export function formatQuantity(val: number | string, unit?: string, forceDecimals = false): string {
  const num = typeof val === "string" ? parseFloat(val) : val;
  if (isNaN(num) || !isFinite(num)) {
    return unit ? `0 ${unit}` : "0";
  }

  const cleanNum = roundToPrecision(num, 6);
  let formatted: string;
  if (forceDecimals || Math.floor(cleanNum) !== cleanNum) {
    formatted = cleanNum.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    });
  } else {
    formatted = cleanNum.toLocaleString("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    });
  }

  return unit ? `${formatted} ${unit}` : formatted;
}
