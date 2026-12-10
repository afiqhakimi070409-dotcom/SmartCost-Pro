/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from "react";
import { roundToPrecision } from "../utils/financialColors";

export interface DecimalNumberInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    "type" | "value" | "onChange" | "min" | "max" | "step"
  > {
  value: number | null | undefined;
  onChangeValue?: (val: number) => void;
  onChangeNullable?: (val: number | null) => void;
  allowNull?: boolean;
  emptyWhenZero?: boolean;
  min?: number;
  max?: number;
  step?: string | number;
  precision?: number;
  fixedDecimals?: number;
}

function formatPropValue(
  value: number | null | undefined,
  allowNull: boolean,
  emptyWhenZero: boolean,
  precision: number,
  fixedDecimals?: number
): string {
  const formatNum = (num: number) =>
    typeof fixedDecimals === "number" && fixedDecimals >= 0
      ? roundToPrecision(num, fixedDecimals).toFixed(fixedDecimals)
      : String(num);

  if (value === null || value === undefined || Number.isNaN(value) || !Number.isFinite(value)) {
    return allowNull ? "" : emptyWhenZero ? "" : formatNum(0);
  }
  const clean = roundToPrecision(value, precision);
  if (emptyWhenZero && clean === 0) {
    return "";
  }
  return formatNum(clean);
}

/**
 * Controlled decimal numeric input designed for smooth typing of small values
 * (e.g. "0.01", "0.05", ".01", "0.005") without cursor jumping, leading-zero stripping,
 * or premature auto-formatting while typing.
 */
export default function DecimalNumberInput({
  value,
  onChangeValue,
  onChangeNullable,
  allowNull = false,
  emptyWhenZero = false,
  min = 0,
  max,
  step = "any",
  precision = 6,
  fixedDecimals,
  onFocus,
  onBlur,
  inputMode = "decimal",
  ...rest
}: DecimalNumberInputProps) {
  const isFocusedRef = useRef(false);
  const [localValue, setLocalValue] = useState<string>(() =>
    formatPropValue(value, allowNull, emptyWhenZero, precision, fixedDecimals)
  );

  useEffect(() => {
    if (!isFocusedRef.current) {
      setLocalValue(formatPropValue(value, allowNull, emptyWhenZero, precision, fixedDecimals));
    }
  }, [value, allowNull, emptyWhenZero, precision, fixedDecimals]);

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    isFocusedRef.current = true;
    onFocus?.(e);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const allowNegative = min < 0;

    let sanitized = raw.replace(allowNegative ? /[^0-9.-]/g : /[^0-9.]/g, "");
    if (allowNegative) {
      sanitized = sanitized.replace(/(?!^)-/g, "");
    }
    const firstDot = sanitized.indexOf(".");
    if (firstDot !== -1) {
      sanitized =
        sanitized.slice(0, firstDot + 1) +
        sanitized.slice(firstDot + 1).replace(/\./g, "");
    }

    setLocalValue(sanitized);

    const trimmed = sanitized.trim();
    if (trimmed === "") {
      if (allowNull && onChangeNullable) {
        onChangeNullable(null);
      } else if (min <= 0) {
        onChangeValue?.(0);
      }
      return;
    }

    if (trimmed === "." || trimmed === "-" || trimmed === "-.") {
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      return;
    }

    let cleaned = roundToPrecision(parsed, precision);
    if (max !== undefined && cleaned > max) {
      cleaned = max;
    }
    if (cleaned < min) {
      if (allowNull && onChangeNullable) {
        onChangeNullable(min);
      } else {
        onChangeValue?.(min);
      }
      return;
    }

    if (allowNull && onChangeNullable) {
      onChangeNullable(cleaned);
    } else {
      onChangeValue?.(cleaned);
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    isFocusedRef.current = false;
    const trimmed = localValue.trim();

    const formatCommitted = (num: number) =>
      typeof fixedDecimals === "number" && fixedDecimals >= 0
        ? roundToPrecision(num, fixedDecimals).toFixed(fixedDecimals)
        : String(num);

    if (trimmed === "" || trimmed === "." || trimmed === "-" || trimmed === "-.") {
      if (allowNull && onChangeNullable) {
        onChangeNullable(null);
        setLocalValue("");
      } else {
        const fallback = min > 0 ? min : 0;
        onChangeValue?.(fallback);
        setLocalValue(emptyWhenZero && fallback === 0 ? "" : formatCommitted(fallback));
      }
      onBlur?.(e);
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      if (allowNull && onChangeNullable) {
        onChangeNullable(null);
        setLocalValue("");
      } else {
        const fallback = min > 0 ? min : 0;
        onChangeValue?.(fallback);
        setLocalValue(emptyWhenZero && fallback === 0 ? "" : formatCommitted(fallback));
      }
      onBlur?.(e);
      return;
    }

    let cleaned = roundToPrecision(
      parsed,
      typeof fixedDecimals === "number" && fixedDecimals >= 0 ? fixedDecimals : precision
    );
    if (cleaned < min) cleaned = min;
    if (max !== undefined && cleaned > max) cleaned = max;

    if (allowNull && onChangeNullable) {
      onChangeNullable(cleaned);
      setLocalValue(formatCommitted(cleaned));
    } else {
      onChangeValue?.(cleaned);
      setLocalValue(emptyWhenZero && cleaned === 0 ? "" : formatCommitted(cleaned));
    }
    onBlur?.(e);
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode={inputMode}
      data-min={min}
      data-max={max}
      data-step={step}
      value={localValue}
      onFocus={handleFocus}
      onChange={handleChange}
      onBlur={handleBlur}
    />
  );
}
