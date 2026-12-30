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
      <p className="mt-2 text-muted">
        Financial Independence, Retire Early — projected from your current investments (including real
        estate) and the contributions you're making today. Type your amounts and drag the sliders
        below to try different scenarios live.
      </p>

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
          <div className="mt-5 inline-flex rounded-[10px] border border-border bg-surface-2 p-1 text-[13px]">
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
              Fetch Net Worth (+ cash)
            </button>
          </div>
          <p className="mt-1.5 text-[12px] text-muted">
            {corpusMode === "netWorth"
              ? `Using investments + your cash/bank balance: ${fmtCurrency(netWorthCorpus)}.`
              : `Using investments only (today's default): ${fmtCurrency(investmentsCorpus)}.`}
            {loanOutstanding > 0 && ` Minus ${fmtCurrency(loanOutstanding)} in outstanding loans.`}
            {lumpSum > 0 && ` Plus your ${fmtCurrency(lumpSum)} lump sum.`}
            {(loanOutstanding > 0 || lumpSum > 0) && ` = ${fmtCurrency(currentCorpus)} corpus used below.`}
          </p>

          <FireResults scenario={scenario} currentCorpus={currentCorpus} allocationRows={allocationRows} />

          <div className="mt-6 rounded-xl border border-border bg-surface p-4">
            <div className="mb-4 flex items-center justify-between">
              <div className="text-sm font-semibold text-muted">Try a different scenario</div>
              {dirty && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleReset}
                    className="text-[12.5px] text-muted transition hover:text-foreground"
                  >
                    Reset
                  </button>
                  <Button size="sm" onClick={handleSaveScenario} disabled={saving}>
                    {saving ? "Saving…" : "Save as my plan"}
                  </Button>
                </div>
              )}
            </div>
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
              <div>
                <AmountField
                  label="Lump sum (added to your corpus)"
                  value={scenario.lumpSum}
                  onChange={(v) => updateScenario({ lumpSum: v })}
                />
                <p className="mt-1.5 text-[11.5px] text-muted">
                  Extra money not tracked in the app — an inheritance, bonus, property sale. It's added
                  to your current corpus, so it counts toward FI age, safe withdrawal and how long it lasts.
                </p>
              </div>
              <div>
                <AmountField
                  label="Expire age (make the money last until)"
                  value={scenario.expiryAge}
                  onChange={(v) => updateScenario({ expiryAge: v })}
                  prefix=""
                  maxDigits={3}
                  format={(v) => `${v}`}
                />
                <p className="mt-1.5 text-[11.5px] text-muted">
                  The age you want your money to last until. "Lifetime" and the safe-amount check in the
                  cards below are measured against it.
                </p>
              </div>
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
        </>
      ) : null}
    </div>
  );
}

function FireResults({
  scenario,
  currentCorpus,
  allocationRows,
}: {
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
      ? { text: `Won't reach FI within the projection horizon — target age ${scenario.retirementAge} is out of reach at this rate.`, tone: "danger" as const }
      : fireAge < scenario.retirementAge
      ? { text: `${scenario.retirementAge - fireAge} year${scenario.retirementAge - fireAge === 1 ? "" : "s"} ahead of your target age ${scenario.retirementAge}`, tone: "success" as const }
      : fireAge > scenario.retirementAge
      ? { text: `${fireAge - scenario.retirementAge} year${fireAge - scenario.retirementAge === 1 ? "" : "s"} behind your target age ${scenario.retirementAge}`, tone: "danger" as const }
      : { text: `Right on target for age ${scenario.retirementAge}`, tone: "success" as const };

  return (
    <div>
      <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="FIRE Number (today)" value={fmtCurrency(fireNumberToday)} />
        <StatCard
          label="Current Corpus"
          value={fmtCurrency(currentCorpus)}
          tone={currentCorpus < 0 ? "danger" : "accent"}
        />
        <StatCard label="Progress" value={`${progressPercent.toFixed(1)}%`} tone={progressPercent >= 100 ? "success" : "default"} />
        <StatCard
          label={fireAge != null ? "Projected FI Age" : "Years to FI"}
          value={fireAge != null ? String(fireAge) : "60+ yrs"}
          sub={yearsToFire != null ? `${yearsToFire} year${yearsToFire === 1 ? "" : "s"} away` : "Beyond projection horizon"}
        />
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-[var(--radius-md)] border border-border bg-surface px-5 py-4 shadow-[var(--shadow-sm)]">
          <div className="text-[11.5px] font-medium uppercase tracking-[0.5px] text-muted">
            1 · How much can I withdraw?
          </div>
          <div className="mt-1 text-[12.5px] text-muted">
            From your {fmtCurrency(currentCorpus)} corpus at a {scenario.swr.toFixed(1)}% withdrawal rate.
          </div>
          <div className="mt-3 text-2xl font-semibold tracking-tight text-accent">
            {fmtCurrency(withdrawMonthly)}
            <span className="text-[13px] font-medium text-muted"> / month</span>
          </div>
          <div className="mt-1 text-[12.5px] text-muted">
            {fmtCurrency(withdrawMonthly * 12)} a year.
            {scenario.monthlyExpenses > 0 &&
              ` Covers ${Math.min((withdrawMonthly / scenario.monthlyExpenses) * 100, 999).toFixed(0)}% of your ${fmtCurrency(scenario.monthlyExpenses)} monthly expenses.`}
          </div>
          <div
            className={`mt-2 rounded-md px-2.5 py-2 text-[12px] ${
              withdrawIsAggressive ? "bg-danger/10 text-danger" : "bg-success/10 text-success"
            }`}
          >
            {withdrawIsAggressive
              ? `Caution: at ${scenario.expectedReturn}% return and ${scenario.inflation}% inflation, only ${fmtCurrency(strictMonthly)}/month would last until your expire age ${expiryAge}. Your withdrawal rate is higher than your return after inflation.`
              : `This amount also lasts until your expire age ${expiryAge} at ${scenario.expectedReturn}% return and ${scenario.inflation}% inflation.`}
          </div>
        </div>
        <div className="rounded-[var(--radius-md)] border border-border bg-surface px-5 py-4 shadow-[var(--shadow-sm)]">
          <div className="text-[11.5px] font-medium uppercase tracking-[0.5px] text-muted">
            2 · How long will it last?
          </div>
          <div className="mt-3">
            <AmountField
              label="Monthly amount I need to withdraw"
              value={requiredMonthly}
              onChange={setRequiredInput}
            />
          </div>
          <div
            className={`mt-3 text-2xl font-semibold tracking-tight ${
              isLifetime ? "text-success" : "text-danger"
            }`}
          >
            {isLifetime ? "Lifetime" : `${runwayYears} yr${runwayYears === 1 ? "" : "s"} ${runwayRemMonths} mo`}
          </div>
          <div className="mt-1 text-[12.5px] text-muted">
            {lastsToExpiry
              ? `At ${fmtCurrency(requiredMonthly)}/month your money lasts past your expire age ${expiryAge}.`
              : corpusIsSufficient
              ? `Your corpus covers the ${fmtCurrency(neededCorpus)} needed for ${fmtCurrency(requiredMonthly)}/month at a ${scenario.swr.toFixed(1)}% withdrawal rate.`
              : `Runs out at age ${runOutAge}, ${expiryAge - (runOutAge ?? expiryAge)} years before your expire age ${expiryAge}. For lifetime you'd need ${fmtCurrency(neededCorpus)} — ${fmtCurrency(neededCorpus - currentCorpus)} more.`}
          </div>
          {lifetimeButSimulationDisagrees && (
            <div className="mt-2 rounded-md bg-danger/10 px-2.5 py-2 text-[12px] text-danger">
              Caution: at {scenario.expectedReturn}% return and {scenario.inflation}% inflation, this amount
              would actually run out in {runwayYears} yrs {runwayRemMonths} mo (age {runOutAge}), before your
              expire age {expiryAge}. Treat "Lifetime" as optimistic.
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-foreground/8">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${progressPercent >= 100 ? "bg-success" : "bg-accent"}`}
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      <div
        className={`mt-3 rounded-lg px-3.5 py-2.5 text-[13px] font-medium ${
          vsTarget.tone === "success" ? "bg-success/10 text-success" : "bg-danger/10 text-danger"
        }`}
      >
        {vsTarget.text}
      </div>

      <div className="mt-6 rounded-xl border border-border bg-surface p-4">
        <div className="text-sm font-semibold text-muted">Corpus vs. FIRE target</div>
        <p className="mt-1 text-[12.5px] text-muted">
          Green is your savings growing over time; the dashed purple line is how much you'd need
          to retire at that age (it rises with inflation). Where green crosses above purple is
          when you're financially independent.
        </p>
        <div className="mt-3">
          <FireChart data={chartPoints} fireAge={fireAge} />
        </div>
      </div>

      <WhatIfCard
        currentCorpus={currentCorpus}
        currentAge={scenario.currentAge}
        defaultSpending={requiredMonthly}
        defaultExpiryAge={expiryAge}
        inflation={scenario.inflation}
        assumedReturn={scenario.expectedReturn}
        baselineRequiredReturn={requiredReturn}
      />

      <AllocationCard
        rows={allocationRows}
        requiredReturn={requiredReturn}
        assumedReturn={scenario.expectedReturn}
        inflation={scenario.inflation}
        monthlyExpenses={requiredMonthly}
        expiryAge={expiryAge}
      />
    </div>
  );
}
