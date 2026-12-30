"use client";

import { useState } from "react";
import { AmountField } from "@/components/ui/amount-field";
import { calculateRequiredReturnPercent, calculateRunwayMonths, fmtCurrency } from "@/lib/calculations";

/** Playground: change spending, extra corpus and expire age and see the average yearly return the
 *  plan would need. Nothing here is saved or applied to the rest of the page. */
export function WhatIfCard({
  currentCorpus,
  currentAge,
  defaultSpending,
  defaultExpiryAge,
  inflation,
  assumedReturn,
  baselineRequiredReturn,
}: {
  currentCorpus: number;
  currentAge: number;
  defaultSpending: number;
  defaultExpiryAge: number;
  inflation: number;
  assumedReturn: number;
  baselineRequiredReturn: number | null;
}) {
  const [spending, setSpending] = useState<number | null>(null);
  const [extra, setExtra] = useState(0);
  const [expiry, setExpiry] = useState<number | null>(null);

  const spendingValue = spending ?? defaultSpending;
  const expiryValue = expiry ?? defaultExpiryAge;
  const years = Math.max(expiryValue, currentAge + 1) - currentAge;
  const corpus = currentCorpus + extra;

  const required = calculateRequiredReturnPercent({ corpus, monthlyExpenses: spendingValue, inflationPercent: inflation, years });
  const runwayMonths = calculateRunwayMonths({
    corpus,
    monthlyExpenses: spendingValue,
    expectedReturnPercent: assumedReturn,
    inflationPercent: inflation,
    maxYears: years,
  });
  const covered = required != null && assumedReturn >= required;
  const delta = required != null && baselineRequiredReturn != null ? required - baselineRequiredReturn : null;

  return (
    <div className="mt-6 rounded-xl border border-border bg-surface p-4">
      <div className="text-sm font-semibold text-muted">What if…? (try changes without touching your plan)</div>

      <div className="mt-4 grid gap-5 sm:grid-cols-3">
        <AmountField label="Monthly spending" value={spendingValue} onChange={setSpending} />
        <AmountField label="Extra money added to corpus" value={extra} onChange={setExtra} />
        <AmountField
          label="Expire age"
          value={expiryValue}
          onChange={setExpiry}
          prefix=""
          maxDigits={3}
          format={(v) => `${v}`}
        />
      </div>

      <div
        className={`mt-4 rounded-lg px-3.5 py-3 text-[13px] ${
          required == null || !covered ? "bg-danger/10 text-danger" : "bg-success/10 text-success"
        }`}
      >
        {required == null ? (
          <>Not reachable at any realistic return with {fmtCurrency(corpus)}.</>
        ) : (
          <>
            With {fmtCurrency(corpus)}, spending {fmtCurrency(spendingValue)}/month until age {Math.max(expiryValue, currentAge + 1)},
            you'd need an average return of <strong>{required.toFixed(1)}% a year</strong>
            {delta != null && Math.abs(delta) >= 0.05 && (
              <> ({Math.abs(delta).toFixed(1)} points {delta < 0 ? "lower" : "higher"} than your current plan)</>
            )}
            . At your assumed {assumedReturn}%, {runwayMonths == null
              ? "it lasts that long."
              : `it runs out in ${Math.floor(runwayMonths / 12)} yrs ${runwayMonths % 12} mo (age ${currentAge + Math.floor(runwayMonths / 12)}).`}
          </>
        )}
      </div>
    </div>
  );
}
