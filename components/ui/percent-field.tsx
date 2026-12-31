"use client";

import { useEffect, useState } from "react";

/** Typed percentage, decimals allowed. Keeps its own text so "7." can be typed on the way to "7.5". */
export function PercentField({
  label,
  value,
  onChange,
  max = 100,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  max?: number;
}) {
  const [text, setText] = useState(String(value));

  useEffect(() => {
    setText((current) => (Number(current) === value ? current : String(value)));
  }, [value]);

  return (
    <label className="block">
      <span className="text-[13px] text-muted">{label}</span>
      <span className="mt-1.5 flex items-center rounded-[10px] border border-border bg-surface-2 px-3.5 focus-within:border-accent">
        <input
          type="text"
          inputMode="decimal"
          value={text}
          onChange={(e) => {
            const next = e.target.value;
            if (!/^\d{0,3}(\.\d?)?$/.test(next) || Number(next) > max) return;
            setText(next);
            if (next !== "" && next !== ".") onChange(Number(next));
          }}
          onBlur={() => setText(String(value))}
          className="w-full bg-transparent py-2.5 text-[14px] text-foreground outline-none"
        />
        <span className="text-muted">%</span>
      </span>
    </label>
  );
}
