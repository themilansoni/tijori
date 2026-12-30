"use client";

import { fmtCurrency } from "@/lib/calculations";

export type AllocationRow = { label: string; value: number };

/** Where the tracked money sits today, next to the average return the plan needs. Facts and
 *  arithmetic only — it doesn't say what the mix should be. */
export function AllocationCard({
  rows,
  requiredReturn,
  assumedReturn,
  inflation,
  monthlyExpenses,
  expiryAge,
}: {
  rows: AllocationRow[];
  requiredReturn: number | null;
  assumedReturn: number;
  inflation: number;
  monthlyExpenses: number;
  expiryAge: number;
}) {
  const total = rows.reduce((s, r) => s + r.value, 0);
  const sorted = [...rows].filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  const enough = requiredReturn != null && assumedReturn >= requiredReturn;

  return (
    <div className="mt-6 rounded-xl border border-border bg-surface p-4">
      <div className="text-sm font-semibold text-muted">Where your money is vs. the return your plan needs</div>

      <div
        className={`mt-3 rounded-lg px-3.5 py-3 text-[13px] ${
          requiredReturn == null || !enough ? "bg-danger/10 text-danger" : "bg-success/10 text-success"
        }`}
      >
        {requiredReturn == null ? (
          <>Spending {fmtCurrency(monthlyExpenses)}/month until age {expiryAge} isn't reachable at any realistic return with this corpus.</>
        ) : requiredReturn === 0 ? (
          <>Spending {fmtCurrency(monthlyExpenses)}/month until age {expiryAge} lasts even with no investment return.</>
        ) : (
          <>
            To spend {fmtCurrency(monthlyExpenses)}/month (rising {inflation}% a year) until age {expiryAge}, your money
            needs to average about <strong>{requiredReturn.toFixed(1)}% a year</strong>. You've assumed{" "}
            <strong>{assumedReturn}%</strong> — {enough ? "that covers it." : "that falls short."}
          </>
        )}
      </div>

      {sorted.length === 0 ? (
        <p className="mt-4 text-[13px] text-muted">Add investments or cash accounts to see how your money is spread.</p>
      ) : (
        <div className="mt-4 space-y-2.5">
          {sorted.map((r) => {
            const percent = total > 0 ? (r.value / total) * 100 : 0;
            return (
              <div key={r.label}>
                <div className="flex items-center justify-between text-sm">
                  <span>{r.label}</span>
                  <span className="text-muted">
                    {fmtCurrency(r.value)} · {percent.toFixed(0)}%
                  </span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-foreground/8">
                  <div className="h-full rounded-full bg-accent/60" style={{ width: `${Math.min(percent, 100)}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className="mt-4 text-[12px] text-muted">
        This only shows the spread of what you track in Tijori (before loans) and the return your numbers require. It
        isn't advice on what to buy — a SEBI-registered investment advisor can turn it into an actual mix for your
        risk comfort and taxes. Stocks, bonds, FDs and gold have historically earned very different returns, and the
        average you need has to come from the whole mix, after costs and tax.
      </p>
    </div>
  );
}
