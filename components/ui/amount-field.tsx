"use client";

import { useEffect, useState } from "react";

/** Rupee amount typed into a text box (instead of dragged on a slider). Keeps its own string
 *  while editing so the box can be cleared and retyped; the parent always gets a clean number. */
export function AmountField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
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
        <span className="font-semibold text-foreground">
          {`₹${value.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`}
        </span>
      </div>
      <div className="relative mt-2">
        <span className="pointer-events-none absolute left-[13px] top-1/2 -translate-y-1/2 text-[14px] text-muted">₹</span>
        <input
          type="text"
          inputMode="numeric"
          value={text}
          placeholder="0"
          onChange={(e) => {
            const cleaned = e.target.value.replace(/[^\d]/g, "").slice(0, 9);
            setText(cleaned);
            onChange(cleaned ? Number(cleaned) : 0);
          }}
          className="w-full rounded-[9px] border border-border bg-surface py-2.5 pl-8 pr-[13px] text-[14px] text-foreground placeholder:text-muted/60 transition focus:outline-none focus:border-accent focus:shadow-[0_0_0_3px_rgba(79,70,229,0.16)]"
        />
      </div>
    </label>
  );
}
