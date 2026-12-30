"use client";

import { useEffect, useState } from "react";

const rupees = (v: number) => `₹${v.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

/** Whole-number value typed into a text box (instead of dragged on a slider) — rupees by default,
 *  or e.g. an age via `prefix`/`format`/`maxDigits`. Keeps its own string while editing so the box
 *  can be cleared and retyped; the parent always gets a clean number. */
export function AmountField({
  label,
  value,
  onChange,
  prefix = "₹",
  format = rupees,
  maxDigits = 9,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  prefix?: string;
  format?: (v: number) => string;
  maxDigits?: number;
}) {
  const [text, setText] = useState(value ? String(value) : "");

  // Re-sync when the value changes from outside (Reset, or saving the plan) — but not while the
  // typed text already represents it, so typing "5" then "50" never fights the formatted value.
  useEffect(() => {
    setText((t) => (Number(t || 0) === value ? t : value ? String(value) : ""));
  }, [value]);

  return (
    <label className="block">
      <div className="flex items-center justify-between text-[12.5px]">
        <span className="font-medium text-muted">{label}</span>
        <span className="font-semibold text-foreground">{format(value)}</span>
      </div>
      <div className="relative mt-2">
        {prefix && (
          <span className="pointer-events-none absolute left-[13px] top-1/2 -translate-y-1/2 text-[14px] text-muted">
            {prefix}
          </span>
        )}
        <input
          type="text"
          inputMode="numeric"
          value={text}
          placeholder="0"
          onChange={(e) => {
            const cleaned = e.target.value.replace(/[^\d]/g, "").slice(0, maxDigits);
            setText(cleaned);
            onChange(cleaned ? Number(cleaned) : 0);
          }}
          className={`w-full rounded-[9px] border border-border bg-surface py-2.5 pr-[13px] text-[14px] text-foreground placeholder:text-muted/60 transition focus:outline-none focus:border-accent focus:shadow-[0_0_0_3px_rgba(79,70,229,0.16)] ${
            prefix ? "pl-8" : "pl-[13px]"
          }`}
        />
      </div>
    </label>
  );
}
