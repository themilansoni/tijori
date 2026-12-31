"use client";

import { useCallback, useEffect, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { mapDocs } from "@/lib/firebase/collection-helpers";
import { useAuth } from "@/lib/auth-context";
import { getFireProfile, saveFireProfile } from "@/lib/actions/fire";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { StatCard } from "@/components/ui/stat-card";
import { SliderField } from "@/components/ui/slider-field";
import { AmountField } from "@/components/ui/amount-field";
import { PercentField } from "@/components/ui/percent-field";
import { FireProfileForm } from "@/components/forms/fire-profile-form";
import { FireChart } from "@/components/charts/fire-chart";
import {
  calculateTotalPortfolioValue,
  calculateFireNumber,
  calculateLoanTotals,
  projectFire,
  calculateSafeMonthlyWithdrawal,
  calculateRunwayMonths,
  calculateSustainableMonthlyWithdrawal,
  calculateRequiredReturnPercent,
  calculatePortfolioAllocation,
  accountBalance,
  isCashAccount,
  fmtCurrency,
} from "@/lib/calculations";
import { getAssetCategoryLabel } from "@/lib/types";
import type { Account, FireProfile, InvestmentHolding, Loan, Transaction } from "@/lib/types";
import { AllocationCard, type AllocationRow } from "@/components/fire/allocation-card";
import { WhatIfCard } from "@/components/fire/what-if-card";

type CorpusMode = "investments" | "netWorth";

type Scenario = {
  currentAge: number;
  retirementAge: number;
  monthlyExpenses: number;
  monthlyInvestment: number;
  expectedReturn: number;
  inflation: number;
  swr: number;
  lumpSum: number;
  expiryAge: number;
};

function scenarioFromProfile(p: FireProfile): Scenario {
  return {
    currentAge: p.current_age,
    retirementAge: p.retirement_age,
    monthlyExpenses: p.monthly_expenses,
    monthlyInvestment: p.monthly_investment,
    expectedReturn: p.expected_return_percent,
    inflation: p.inflation_percent,
    swr: p.safe_withdrawal_percent,
    lumpSum: p.lump_sum ?? 0,
    expiryAge: p.expiry_age ?? 85,
  };
}

export default function FirePage() {
  const { user, loading: authLoading } = useAuth();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<FireProfile | null>(null);
  const [holdings, setHoldings] = useState<InvestmentHolding[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [corpusMode, setCorpusMode] = useState<CorpusMode>("investments");
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const uid = user.uid;
    const [fireProfile, holdingSnap, accSnap, txSnap, loanSnap] = await Promise.all([
      getFireProfile(),
      getDocs(collection(db, "users", uid, "investmentHoldings")),
      getDocs(collection(db, "users", uid, "accounts")),
      getDocs(collection(db, "users", uid, "transactions")),
      getDocs(collection(db, "users", uid, "loans")),
    ]);
    setProfile(fireProfile);
    setHoldings(mapDocs<InvestmentHolding>(holdingSnap));
    setAccounts(mapDocs<Account>(accSnap));
    setTransactions(mapDocs<Transaction>(txSnap));
    setLoans(mapDocs<Loan>(loanSnap));
    setLoading(false);
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  // Re-sync the interactive sliders whenever the saved plan changes (initial load, or after Save).
  useEffect(() => {
    if (profile) setScenario(scenarioFromProfile(profile));
  }, [profile]);

  if (authLoading || loading) return null;

  const activeHoldings = holdings.filter((h) => h.is_active);
  const investmentsCorpus = calculateTotalPortfolioValue(activeHoldings).currentValue;
  const cashBalance = accounts
    .filter((a) => a.is_active && isCashAccount(a))
    .reduce((sum, a) => sum + accountBalance(a, transactions), 0);
  const netWorthCorpus = investmentsCorpus + cashBalance;
  const grossCorpus = corpusMode === "netWorth" ? netWorthCorpus : investmentsCorpus;
  const loanOutstanding = calculateLoanTotals(loans).totalOutstanding;
  const lumpSum = scenario?.lumpSum ?? 0;
  const currentCorpus = grossCorpus - loanOutstanding + lumpSum;

  // Spread of the money tracked in the app: holdings grouped like the Investments page, plus cash
  // and the lump sum, which has no asset type of its own.
  const allocationByLabel = new Map<string, number>();
  for (const a of calculatePortfolioAllocation(activeHoldings)) {
    const label = getAssetCategoryLabel(a.assetType);
    allocationByLabel.set(label, (allocationByLabel.get(label) ?? 0) + a.value);
  }
  if (cashBalance > 0) allocationByLabel.set("Cash & bank", cashBalance);
  if (lumpSum > 0) allocationByLabel.set("Lump sum (not allocated)", lumpSum);
  const allocationRows: AllocationRow[] = Array.from(allocationByLabel, ([label, value]) => ({ label, value }));

  const dirty =
    profile != null &&
    scenario != null &&
    (scenario.currentAge !== profile.current_age ||
      scenario.retirementAge !== profile.retirement_age ||
      scenario.monthlyExpenses !== profile.monthly_expenses ||
      scenario.monthlyInvestment !== profile.monthly_investment ||
      scenario.expectedReturn !== profile.expected_return_percent ||
      scenario.inflation !== profile.inflation_percent ||
      scenario.swr !== profile.safe_withdrawal_percent ||
      scenario.lumpSum !== (profile.lump_sum ?? 0) ||
      scenario.expiryAge !== (profile.expiry_age ?? 85));

  function updateScenario(patch: Partial<Scenario>) {
    setScenario((s) => (s ? { ...s, ...patch } : s));
  }

  function handleReset() {
    if (profile) setScenario(scenarioFromProfile(profile));
  }

  async function handleSaveScenario() {
    if (!scenario) return;
    setSaving(true);
    const formData = new FormData();
    formData.set("current_age", String(scenario.currentAge));
    formData.set("retirement_age", String(scenario.retirementAge));
    formData.set("monthly_expenses", String(scenario.monthlyExpenses));
    formData.set("monthly_investment", String(scenario.monthlyInvestment));
    formData.set("expected_return_percent", String(scenario.expectedReturn));
    formData.set("inflation_percent", String(scenario.inflation));
    formData.set("safe_withdrawal_percent", String(scenario.swr));
    formData.set("lump_sum", String(scenario.lumpSum));
    formData.set("expiry_age", String(scenario.expiryAge));
    const result = await saveFireProfile(formData);
    if ("error" in result) window.alert(result.error);
    await load();
    setSaving(false);
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">FIRE Calculator</h1>
        {profile && (
          <Modal trigger={<Button variant="ghost">Edit plan</Button>} title="Edit your FIRE plan">
            <FireProfileForm profile={profile} onSuccess={load} />
          </Modal>
        )}
      </div>

      {!profile ? (
        <div className="mt-6 max-w-md rounded-[var(--radius-lg)] border border-dashed border-border p-6">
          <p className="font-medium text-foreground">Set up your FIRE plan</p>
          <p className="mt-1 text-[13.5px] text-muted">
            A few numbers about your expenses and goals — you can change these any time.
          </p>
          <div className="mt-4">
            <FireProfileForm onSuccess={load} />
          </div>
        </div>
      ) : scenario ? (
        <>
          <div className="mt-4 inline-flex rounded-[10px] border border-border bg-surface-2 p-1 text-[13px]">
            <button
              type="button"
              onClick={() => setCorpusMode("investments")}
              className={`rounded-[7px] px-3.5 py-1.5 font-medium transition ${
                corpusMode === "investments" ? "bg-accent text-accent-foreground" : "text-muted hover:text-foreground"
              }`}
            >
              Investments only
            </button>
            <button
              type="button"
              onClick={() => setCorpusMode("netWorth")}
              className={`rounded-[7px] px-3.5 py-1.5 font-medium transition ${
                corpusMode === "netWorth" ? "bg-accent text-accent-foreground" : "text-muted hover:text-foreground"
              }`}
            >
              Investments + cash
            </button>
          </div>
          {(loanOutstanding > 0 || lumpSum > 0) && (
            <p className="mt-1.5 text-[12px] text-muted">
              {fmtCurrency(grossCorpus)}
              {loanOutstanding > 0 && ` − ${fmtCurrency(loanOutstanding)} loans`}
              {lumpSum > 0 && ` + ${fmtCurrency(lumpSum)} lump sum`}
            </p>
          )}

          <FireResults
            scenario={scenario}
            currentCorpus={currentCorpus}
            allocationRows={allocationRows}
            onReturnChange={(v) => updateScenario({ expectedReturn: v })}
          >

          {dirty && (
            <div className="mt-3 flex items-center justify-end gap-3">
              <span className="mr-auto text-[12.5px] text-muted">Unsaved changes</span>
              <button type="button" onClick={handleReset} className="text-[12.5px] text-muted transition hover:text-foreground">
                Reset
              </button>
              <Button size="sm" onClick={handleSaveScenario} disabled={saving}>
                {saving ? "Saving…" : "Save as my plan"}
              </Button>
            </div>
          )}
          <Section title="Change my numbers">
          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="grid gap-5 sm:grid-cols-2">
              <SliderField
                label="Current age"
                value={scenario.currentAge}
                min={18}
                max={70}
                step={1}
                format={(v) => `${v}`}
                onChange={(v) => updateScenario({ currentAge: v })}
              />
              <SliderField
                label="Target retirement age"
                value={scenario.retirementAge}
                min={scenario.currentAge + 1}
                max={80}
                step={1}
                format={(v) => `${v}`}
                onChange={(v) => updateScenario({ retirementAge: v })}
              />
              <AmountField
                label="Monthly expenses"
                value={scenario.monthlyExpenses}
                onChange={(v) => updateScenario({ monthlyExpenses: v })}
              />
              <AmountField
                label="Monthly investment"
                value={scenario.monthlyInvestment}
                onChange={(v) => updateScenario({ monthlyInvestment: v })}
              />
              <AmountField
                label="Lump sum (extra money)"
                value={scenario.lumpSum}
                onChange={(v) => updateScenario({ lumpSum: v })}
              />
              <AmountField
                label="Expire age"
                value={scenario.expiryAge}
                onChange={(v) => updateScenario({ expiryAge: v })}
                prefix=""
                maxDigits={3}
                format={(v) => `${v}`}
              />
              <SliderField
                label="Expected annual return"
                value={scenario.expectedReturn}
                min={1}
                max={20}
                step={0.5}
                format={(v) => `${v}%`}
                onChange={(v) => updateScenario({ expectedReturn: v })}
              />
              <SliderField
                label="Inflation"
                value={scenario.inflation}
                min={0}
                max={15}
                step={0.5}
                format={(v) => `${v}%`}
                onChange={(v) => updateScenario({ inflation: v })}
              />
              <SliderField
                label="Safe withdrawal rate"
                value={scenario.swr}
                min={2}
                max={8}
                step={0.1}
                format={(v) => `${v.toFixed(1)}%`}
                onChange={(v) => updateScenario({ swr: v })}
              />
            </div>
          </div>
          </Section>
          </FireResults>
        </>
      ) : null}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group mt-3">
      <summary className="flex cursor-pointer list-none items-center justify-between rounded-xl border border-border bg-surface px-4 py-3 text-sm font-semibold text-muted transition hover:text-foreground [&::-webkit-details-marker]:hidden">
        {title}
        <span className="text-lg leading-none transition group-open:rotate-45">+</span>
      </summary>
      <div className="[&>*]:mt-2">{children}</div>
    </details>
  );
}

function FireResults({
  scenario,
  currentCorpus,
  allocationRows,
  children,
  onReturnChange,
}: {
  children: React.ReactNode;
  onReturnChange: (value: number) => void;
  scenario: Scenario;
  currentCorpus: number;
  allocationRows: AllocationRow[];
}) {
  const [requiredInput, setRequiredInput] = useState<number | null>(null);
  // Typing "8" on the way to "85" shouldn't break anything, so never plan for an age at/before today.
  const expiryAge = Math.max(scenario.expiryAge, scenario.currentAge + 1);
  const lifeYears = expiryAge - scenario.currentAge;
  const fireNumberToday = calculateFireNumber(scenario.monthlyExpenses * 12, scenario.swr);
  const progressPercent =
    fireNumberToday > 0 ? Math.max(0, Math.min(100, (currentCorpus / fireNumberToday) * 100)) : 0;

  const { points, fireAge } = projectFire({
    currentAge: scenario.currentAge,
    currentCorpus,
    monthlyExpenses: scenario.monthlyExpenses,
    monthlyInvestment: scenario.monthlyInvestment,
    expectedReturnPercent: scenario.expectedReturn,
    inflationPercent: scenario.inflation,
    swrPercent: scenario.swr,
  });

  const yearsToFire = fireAge != null ? fireAge - scenario.currentAge : null;

  // Answer 1 — how much can I withdraw: your corpus x your withdrawal rate, the same rule the
  // FIRE number uses. A stricter simulated figure is only shown as a caution when it's lower.
  const withdrawMonthly = calculateSafeMonthlyWithdrawal(currentCorpus, scenario.swr);
  const strictMonthly = calculateSustainableMonthlyWithdrawal({
    corpus: currentCorpus,
    expectedReturnPercent: scenario.expectedReturn,
    inflationPercent: scenario.inflation,
    years: lifeYears,
  });
  const withdrawIsAggressive = withdrawMonthly > strictMonthly + 1;

  // Answer 2 — how long will it last at the amount you need. It's "Lifetime" when the money
  // reaches your expire age in the month-by-month simulation, or when the corpus covers that amount
  // at your withdrawal rate (same test as FIRE number / progress). Otherwise show the time it lasts.
  const requiredMonthly = requiredInput ?? scenario.monthlyExpenses;
  const neededCorpus = calculateFireNumber(requiredMonthly * 12, scenario.swr);
  const corpusIsSufficient = currentCorpus >= neededCorpus;
  const runwayMonths = calculateRunwayMonths({
    corpus: currentCorpus,
    monthlyExpenses: requiredMonthly,
    expectedReturnPercent: scenario.expectedReturn,
    inflationPercent: scenario.inflation,
    maxYears: lifeYears,
  });
  const lastsToExpiry = runwayMonths == null;
  const isLifetime = corpusIsSufficient || lastsToExpiry;
  const runwayYears = runwayMonths != null ? Math.floor(runwayMonths / 12) : null;
  const runwayRemMonths = runwayMonths != null ? runwayMonths % 12 : null;
  const lifetimeButSimulationDisagrees = corpusIsSufficient && runwayMonths != null;
  const runOutAge = runwayMonths != null ? scenario.currentAge + Math.floor(runwayMonths / 12) : null;
  const monthlyEarning = Math.max(0, currentCorpus) * (Math.pow(1 + scenario.expectedReturn / 100, 1 / 12) - 1);
  const monthlyRealEarning =
    Math.max(0, currentCorpus) *
    (Math.pow((1 + scenario.expectedReturn / 100) / (1 + scenario.inflation / 100), 1 / 12) - 1);
  const requiredReturn = calculateRequiredReturnPercent({
    corpus: currentCorpus,
    monthlyExpenses: requiredMonthly,
    inflationPercent: scenario.inflation,
    years: lifeYears,
  });

  // Zoom the chart to the years that actually matter — a few past FI (or past your target age,
  // whichever is later) — instead of always running the full 60-year horizon, which buries the
  // crossover point in the first sliver of the chart under a long tail of compounding.
  const chartHorizonAge =
    fireAge != null ? Math.max(fireAge, scenario.retirementAge) + 5 : scenario.currentAge + 60;
  const chartPoints = points.filter((p) => p.age <= chartHorizonAge);

  const vsTarget =
    fireAge == null
      ? "Out of reach at this rate"
      : fireAge < scenario.retirementAge
      ? `${scenario.retirementAge - fireAge} yrs ahead of target ${scenario.retirementAge}`
      : fireAge > scenario.retirementAge
      ? `${fireAge - scenario.retirementAge} yrs behind target ${scenario.retirementAge}`
      : `On target for ${scenario.retirementAge}`;

  return (
    <div>
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 [&>*:last-child]:col-span-2 md:[&>*:last-child]:col-span-1">
        <StatCard
          label="FIRE Number"
          value={fmtCurrency(fireNumberToday)}
          sub={progressPercent >= 100 ? "Reached" : `${progressPercent.toFixed(0)}% reached`}
          tone={progressPercent >= 100 ? "success" : "default"}
        />
        <StatCard label="Your Corpus" value={fmtCurrency(currentCorpus)} tone={currentCorpus < 0 ? "danger" : "accent"} />
        <StatCard label="FI Age" value={fireAge != null ? String(fireAge) : "60+ yrs"} sub={vsTarget} />
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <div className="rounded-[var(--radius-md)] border border-border bg-surface px-5 py-4 shadow-[var(--shadow-sm)]">
          <div className="text-[11.5px] font-medium uppercase tracking-[0.5px] text-muted">You can withdraw</div>
          <div className="mt-2 text-3xl font-semibold tracking-tight text-accent">
            {fmtCurrency(withdrawMonthly)}
            <span className="text-[13px] font-medium text-muted"> / month</span>
          </div>
          <div className="mt-1 text-[12.5px] text-muted">At a {scenario.swr.toFixed(1)}% withdrawal rate</div>
          {withdrawIsAggressive && (
            <div className="mt-2 text-[12.5px] text-danger">
              Only {fmtCurrency(strictMonthly)} a month would last till age {expiryAge}.
            </div>
          )}
        </div>
        <div className="rounded-[var(--radius-md)] border border-border bg-surface px-5 py-4 shadow-[var(--shadow-sm)]">
          <AmountField label="If I withdraw per month" value={requiredMonthly} onChange={setRequiredInput} />
          <div className="mt-3">
            <PercentField label="Expected return per year" value={scenario.expectedReturn} max={20} onChange={onReturnChange} />
            <div className="mt-1.5 text-[12.5px] text-muted">
              Your money earns about {fmtCurrency(monthlyEarning)} a month.
              {monthlyRealEarning >= 0
                ? ` After ${scenario.inflation}% inflation, only ${fmtCurrency(monthlyRealEarning)} of that is real growth.`
                : ` That is less than ${scenario.inflation}% inflation takes away.`}
            </div>
          </div>
          <div className={`mt-3 text-2xl font-semibold tracking-tight ${isLifetime ? "text-success" : "text-danger"}`}>
            {isLifetime ? "Lasts: Lifetime" : `Lasts: ${runwayYears} yrs ${runwayRemMonths} mo`}
          </div>
          {!isLifetime && (
            <div className="mt-1 text-[12.5px] text-muted">
              Till age {runOutAge}. You need {fmtCurrency(neededCorpus - currentCorpus)} more.
            </div>
          )}
        </div>
      </div>

      <div
        role="status"
        className={`mt-3 rounded-lg px-3.5 py-2.5 text-[12.5px] ${
          lastsToExpiry ? "bg-success/10 text-success" : "bg-danger/10 text-danger"
        }`}
      >
        {lastsToExpiry
          ? `At ${scenario.expectedReturn}% return, ${fmtCurrency(requiredMonthly)}/month lasts till age ${expiryAge}.`
          : `Warning: at ${scenario.expectedReturn}% return and ${scenario.inflation}% inflation, ${fmtCurrency(requiredMonthly)}/month runs out at age ${runOutAge}. To last till age ${expiryAge}, ` +
            (requiredReturn != null ? `you need about ${requiredReturn.toFixed(1)}% return.` : "lower the amount.")}
      </div>

      {children}

      <Section title="Chart">
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="mb-3 text-[12.5px] text-muted">
            Green is your savings, dashed purple is what you need. Where they cross, you're free.
          </p>
          <FireChart data={chartPoints} fireAge={fireAge} />
        </div>
      </Section>

      <Section title="What if…?">
        <WhatIfCard
          currentCorpus={currentCorpus}
          currentAge={scenario.currentAge}
          defaultSpending={requiredMonthly}
          defaultExpiryAge={expiryAge}
          inflation={scenario.inflation}
          assumedReturn={scenario.expectedReturn}
          baselineRequiredReturn={requiredReturn}
        />
      </Section>

      <Section title="Return needed and where my money is">
        <AllocationCard
          rows={allocationRows}
          requiredReturn={requiredReturn}
          assumedReturn={scenario.expectedReturn}
          inflation={scenario.inflation}
          monthlyExpenses={requiredMonthly}
          expiryAge={expiryAge}
        />
      </Section>
    </div>
  );
}
