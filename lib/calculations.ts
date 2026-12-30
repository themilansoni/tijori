import {
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  startOfYear,
  endOfYear,
  eachDayOfInterval,
  eachMonthOfInterval,
  format,
  parseISO,
  differenceInCalendarDays,
  addDays,
  addWeeks,
  addMonths,
  addYears,
} from "date-fns";
import type {
  Account,
  AssetType,
  Budget,
  BudgetPeriod,
  Category,
  HouseholdMember,
  InvestmentHolding,
  Loan,
  PeriodKey,
  Transaction,
} from "./types";

const ISO = "yyyy-MM-dd";
const toISO = (d: Date) => format(d, ISO);

/** Inclusive [start, end] date-string range for a given period, anchored on `today`. */
export function getPeriodRange(
  period: PeriodKey,
  today: Date,
  custom?: { from: string; to: string }
): { start: string; end: string } {
  switch (period) {
    case "today":
      return { start: toISO(today), end: toISO(today) };
    case "week":
      return {
        start: toISO(startOfWeek(today, { weekStartsOn: 1 })),
        end: toISO(endOfWeek(today, { weekStartsOn: 1 })),
      };
    case "month":
      return { start: toISO(startOfMonth(today)), end: toISO(endOfMonth(today)) };
    case "year":
      return { start: toISO(startOfYear(today)), end: toISO(endOfYear(today)) };
    case "custom":
      if (!custom) throw new Error("custom range requires from/to");
      return { start: custom.from, end: custom.to };
  }
}

/** The [start, end] range a budget currently covers, based on its period. */
export function getBudgetPeriodRange(
  budgetPeriod: BudgetPeriod,
  today: Date
): { start: string; end: string } {
  switch (budgetPeriod) {
    case "daily":
      return { start: toISO(today), end: toISO(today) };
    case "weekly":
      return {
        start: toISO(startOfWeek(today, { weekStartsOn: 1 })),
        end: toISO(endOfWeek(today, { weekStartsOn: 1 })),
      };
    case "monthly":
      return { start: toISO(startOfMonth(today)), end: toISO(endOfMonth(today)) };
    case "yearly":
      return { start: toISO(startOfYear(today)), end: toISO(endOfYear(today)) };
  }
}

export function sumAmount(transactions: Transaction[]): number {
  return transactions.reduce((sum, t) => sum + Number(t.amount), 0);
}

export function dailyAverage(transactions: Transaction[], start: string, end: string): number {
  const days = differenceInCalendarDays(parseISO(end), parseISO(start)) + 1;
  if (days <= 0) return 0;
  return sumAmount(transactions) / days;
}

export type CategorySpend = {
  category: Category;
  amount: number;
  percent: number;
};

export function categorySpending(
  transactions: Transaction[],
  categories: Category[]
): CategorySpend[] {
  const total = sumAmount(transactions);
  const byId = new Map(categories.map((c) => [c.id, c]));
  const totals = new Map<string, number>();

  for (const t of transactions) {
    totals.set(t.category_id, (totals.get(t.category_id) ?? 0) + Number(t.amount));
  }

  return Array.from(totals.entries())
    .map(([categoryId, amount]) => ({
      category: byId.get(categoryId)!,
      amount,
      percent: total > 0 ? (amount / total) * 100 : 0,
    }))
    .filter((c) => c.category)
    .sort((a, b) => b.amount - a.amount);
}

export type PersonSpend = {
  /** null represents transactions with no owner_id set ("Unassigned"). */
  member: HouseholdMember | null;
  amount: number;
  percent: number;
};

export function spendingByPerson(transactions: Transaction[], members: HouseholdMember[]): PersonSpend[] {
  const total = sumAmount(transactions);
  const byId = new Map(members.map((m) => [m.id, m]));
  const totals = new Map<string, number>();

  for (const t of transactions) {
    const key = t.owner_id && byId.has(t.owner_id) ? t.owner_id : "";
    totals.set(key, (totals.get(key) ?? 0) + Number(t.amount));
  }

  return Array.from(totals.entries())
    .map(([ownerId, amount]) => ({
      member: ownerId ? byId.get(ownerId)! : null,
      amount,
      percent: total > 0 ? (amount / total) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);
}

export type BudgetStatus = {
  budget: Budget;
  category: Category;
  spent: number;
  remaining: number;
  usedPercent: number;
  isOverBudget: boolean;
  overBy: number;
  periodRange: { start: string; end: string };
};

export function budgetStatus(
  budget: Budget,
  category: Category,
  allTransactions: Transaction[],
  today: Date
): BudgetStatus {
  const periodRange = getBudgetPeriodRange(budget.period, today);
  const spent = sumAmount(
    allTransactions.filter(
      (t) =>
        t.category_id === budget.category_id &&
        t.transaction_date >= periodRange.start &&
        t.transaction_date <= periodRange.end
    )
  );
  const remaining = Number(budget.amount) - spent;
  const usedPercent = Number(budget.amount) > 0 ? (spent / Number(budget.amount)) * 100 : 0;

  return {
    budget,
    category,
    spent,
    remaining,
    usedPercent,
    isOverBudget: remaining < 0,
    overBy: remaining < 0 ? Math.abs(remaining) : 0,
    periodRange,
  };
}

export type DayPoint = { date: string; label: string; amount: number };

export function spendingByDay(
  transactions: Transaction[],
  start: string,
  end: string
): DayPoint[] {
  const days = eachDayOfInterval({ start: parseISO(start), end: parseISO(end) });
  const totals = new Map<string, number>();
  for (const t of transactions) {
    totals.set(t.transaction_date, (totals.get(t.transaction_date) ?? 0) + Number(t.amount));
  }
  return days.map((d) => {
    const iso = toISO(d);
    return { date: iso, label: format(d, "EEE"), amount: totals.get(iso) ?? 0 };
  });
}

export type MonthPoint = { month: string; label: string; amount: number };

export function spendingByMonth(
  transactions: Transaction[],
  start: string,
  end: string
): MonthPoint[] {
  const months = eachMonthOfInterval({ start: parseISO(start), end: parseISO(end) });
  const totals = new Map<string, number>();
  for (const t of transactions) {
    const key = t.transaction_date.slice(0, 7); // YYYY-MM
    totals.set(key, (totals.get(key) ?? 0) + Number(t.amount));
  }
  return months.map((m) => {
    const key = format(m, "yyyy-MM");
    return { month: key, label: format(m, "MMM"), amount: totals.get(key) ?? 0 };
  });
}

export type IncomeExpensePoint = { label: string; income: number; expense: number };

/** Income vs. expense, one point per day in [start, end] — for the monthly/weekly dashboard trend view. */
export function incomeExpenseByDay(
  transactions: Transaction[],
  start: string,
  end: string
): IncomeExpensePoint[] {
  const days = eachDayOfInterval({ start: parseISO(start), end: parseISO(end) });
  const income = new Map<string, number>();
  const expense = new Map<string, number>();
  for (const t of transactions) {
    const bucket = t.type === "income" ? income : expense;
    bucket.set(t.transaction_date, (bucket.get(t.transaction_date) ?? 0) + Number(t.amount));
  }
  return days.map((d) => {
    const iso = toISO(d);
    return { label: format(d, "d MMM"), income: income.get(iso) ?? 0, expense: expense.get(iso) ?? 0 };
  });
}

/** Income vs. expense, one point per month in [start, end] — for the yearly dashboard trend view. */
export function incomeExpenseByMonth(
  transactions: Transaction[],
  start: string,
  end: string
): IncomeExpensePoint[] {
  const months = eachMonthOfInterval({ start: parseISO(start), end: parseISO(end) });
  const income = new Map<string, number>();
  const expense = new Map<string, number>();
  for (const t of transactions) {
    const key = t.transaction_date.slice(0, 7);
    const bucket = t.type === "income" ? income : expense;
    bucket.set(key, (bucket.get(key) ?? 0) + Number(t.amount));
  }
  return months.map((m) => {
    const key = format(m, "yyyy-MM");
    return { label: format(m, "MMM"), income: income.get(key) ?? 0, expense: expense.get(key) ?? 0 };
  });
}

/** Current balance = opening balance + all income into it - all expenses out of it. */
export function accountBalance(account: Account, allTransactions: Transaction[]): number {
  const forAccount = allTransactions.filter((t) => t.account_id === account.id);
  const income = sumAmount(forAccount.filter((t) => t.type === "income"));
  const expense = sumAmount(forAccount.filter((t) => t.type === "expense"));
  return Number(account.opening_balance) + income - expense;
}

/**
 * Credit card spending is borrowed money, not money leaving cash/bank right
 * now — so it's kept out of the cash "Current Balance"/"Net Balance" totals
 * and tracked separately as dues instead.
 */
export function isCashAccount(account: Account): boolean {
  return account.type !== "credit_card";
}

/** Total amount currently owed across all credit card accounts. */
export function totalCreditCardDues(accounts: Account[], allTransactions: Transaction[]): number {
  return accounts
    .filter((a) => a.type === "credit_card")
    .reduce((sum, a) => sum + Math.max(0, -accountBalance(a, allTransactions)), 0);
}

export type AccountAmount = { account: Account; amount: number };

/** Sum of `transactions` grouped by account (e.g. "income by account" for a period). */
export function amountByAccount(transactions: Transaction[], accounts: Account[]): AccountAmount[] {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const totals = new Map<string, number>();
  for (const t of transactions) {
    if (!t.account_id) continue;
    totals.set(t.account_id, (totals.get(t.account_id) ?? 0) + Number(t.amount));
  }
  return Array.from(totals.entries())
    .map(([accountId, amount]) => ({ account: byId.get(accountId)!, amount }))
    .filter((a) => a.account)
    .sort((a, b) => b.amount - a.amount);
}

export function fmtCurrency(n: number): string {
  const sign = n < 0 ? "-" : "";
  return `${sign}₹${Math.abs(n).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

/** Short Lakh/Crore form for tight spaces (chart axes) — full ₹1,20,00,000 becomes ₹1.2Cr. */
export function fmtCurrencyCompact(n: number): string {
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  if (abs >= 1_00_00_000) return `${sign}₹${(abs / 1_00_00_000).toFixed(abs >= 10_00_00_000 ? 0 : 1)}Cr`;
  if (abs >= 1_00_000) return `${sign}₹${(abs / 1_00_000).toFixed(abs >= 10_00_000 ? 0 : 1)}L`;
  if (abs >= 1_000) return `${sign}₹${(abs / 1_000).toFixed(0)}k`;
  return `${sign}₹${abs.toFixed(0)}`;
}

/**
 * Centralized investment-portfolio math — every screen (list, dashboard,
 * detail) reads through these instead of computing invested/market value
 * inline, so the definition of "P&L" only lives in one place.
 */
export function calculateInvestedAmount(holding: InvestmentHolding): number {
  return Number(holding.quantity) * Number(holding.average_buy_price);
}

/** Market value is null (not zero) when there's no price yet — never invent a number. */
export function calculateMarketValue(holding: InvestmentHolding): number | null {
  if (holding.current_price == null) return null;
  return Number(holding.quantity) * Number(holding.current_price);
}

export function calculateUnrealizedPnL(holding: InvestmentHolding): number | null {
  const marketValue = calculateMarketValue(holding);
  if (marketValue == null) return null;
  return marketValue - calculateInvestedAmount(holding);
}

export function calculatePnLPercentage(holding: InvestmentHolding): number | null {
  const pnl = calculateUnrealizedPnL(holding);
  const invested = calculateInvestedAmount(holding);
  if (pnl == null || invested <= 0) return null;
  return (pnl / invested) * 100;
}

export type PortfolioTotals = {
  totalInvested: number;
  /** Sum of market value across holdings that have a current price; holdings with no price yet are excluded. */
  currentValue: number;
  /** Invested amount for only the priced holdings — the fair comparison base for `unrealizedPnL`. */
  pricedInvested: number;
  unrealizedPnL: number;
  unrealizedPnLPercent: number;
  /** How many active holdings have no current price yet (so currentValue understates the true total). */
  unpricedCount: number;
};

export function calculateTotalPortfolioValue(holdings: InvestmentHolding[]): PortfolioTotals {
  const active = holdings.filter((h) => h.is_active);
  const totalInvested = active.reduce((sum, h) => sum + calculateInvestedAmount(h), 0);

  let currentValue = 0;
  let pricedInvested = 0;
  let unpricedCount = 0;

  for (const h of active) {
    const marketValue = calculateMarketValue(h);
    if (marketValue == null) {
      unpricedCount += 1;
      continue;
    }
    currentValue += marketValue;
    pricedInvested += calculateInvestedAmount(h);
  }

  const unrealizedPnL = currentValue - pricedInvested;
  return {
    totalInvested,
    currentValue,
    pricedInvested,
    unrealizedPnL,
    unrealizedPnLPercent: pricedInvested > 0 ? (unrealizedPnL / pricedInvested) * 100 : 0,
    unpricedCount,
  };
}

export type AssetAllocation = { assetType: AssetType; value: number; percent: number };

/** Portfolio allocation by asset type, using market value where priced and invested amount as a fallback. */
export function calculatePortfolioAllocation(holdings: InvestmentHolding[]): AssetAllocation[] {
  const active = holdings.filter((h) => h.is_active);
  const totals = new Map<AssetType, number>();
  for (const h of active) {
    const value = calculateMarketValue(h) ?? calculateInvestedAmount(h);
    totals.set(h.asset_type, (totals.get(h.asset_type) ?? 0) + value);
  }
  const grandTotal = Array.from(totals.values()).reduce((a, b) => a + b, 0);
  return Array.from(totals.entries())
    .map(([assetType, value]) => ({
      assetType,
      value,
      percent: grandTotal > 0 ? (value / grandTotal) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value);
}

export function nextBudgetStartExample(period: BudgetPeriod, today: Date): Date {
  switch (period) {
    case "daily":
      return addDays(today, 1);
    case "weekly":
      return addWeeks(today, 1);
    case "monthly":
      return addMonths(today, 1);
    case "yearly":
      return addYears(today, 1);
  }
}

/** FIRE number = the corpus that sustains `annualExpenses` at the given safe withdrawal rate. */
export function calculateFireNumber(annualExpenses: number, swrPercent: number): number {
  if (swrPercent <= 0) return Infinity;
  return annualExpenses / (swrPercent / 100);
}

export type FireProjectionPoint = {
  year: number;
  age: number;
  corpus: number;
  fireTarget: number;
};

export type FireProjection = {
  points: FireProjectionPoint[];
  fireAge: number | null;
  fireYear: number | null;
};

/**
 * Year-by-year projection of corpus growth against an inflating FIRE target.
 * Year 0 is today. Each subsequent year the corpus grows at the expected
 * return and picks up a year of contributions; expenses (and so the target)
 * grow with inflation.
 */
export function projectFire(params: {
  currentAge: number;
  currentCorpus: number;
  monthlyExpenses: number;
  monthlyInvestment: number;
  expectedReturnPercent: number;
  inflationPercent: number;
  swrPercent: number;
  maxYears?: number;
}): FireProjection {
  const { currentAge, currentCorpus, monthlyExpenses, monthlyInvestment, expectedReturnPercent, inflationPercent, swrPercent } =
    params;
  const maxYears = params.maxYears ?? 60;

  const points: FireProjectionPoint[] = [];
  let corpus = currentCorpus;
  let annualExpenses = monthlyExpenses * 12;
  let fireAge: number | null = null;
  let fireYear: number | null = null;

  for (let year = 0; year <= maxYears; year++) {
    const fireTarget = calculateFireNumber(annualExpenses, swrPercent);
    points.push({ year, age: currentAge + year, corpus, fireTarget });

    if (fireAge == null && corpus >= fireTarget) {
      fireAge = currentAge + year;
      fireYear = year;
    }

    corpus = corpus * (1 + expectedReturnPercent / 100) + monthlyInvestment * 12;
    annualExpenses = annualExpenses * (1 + inflationPercent / 100);
  }

  return { points, fireAge, fireYear };
}

/**
 * Inverse of projectFire: the minimum monthly investment (rounded up to the nearest ₹100) needed
 * to reach `targetAge`, holding everything else fixed. Solved by binary search since fireAge is
 * monotonically non-increasing in monthlyInvestment — no closed form once inflation and an
 * inflating target are both in the mix. Returns 0 if the target is already met with no further
 * investment, or null if even a very large monthly investment can't reach it within the horizon.
 */
export function requiredMonthlyInvestment(params: {
  currentAge: number;
  currentCorpus: number;
  monthlyExpenses: number;
  expectedReturnPercent: number;
  inflationPercent: number;
  swrPercent: number;
  targetAge: number;
}): number | null {
  const { targetAge, currentAge, ...rest } = params;
  if (targetAge <= currentAge) return 0;
  const maxYears = Math.max(60, targetAge - currentAge + 2);

  function fireAgeFor(monthlyInvestment: number): number {
    return projectFire({ ...rest, currentAge, monthlyInvestment, maxYears }).fireAge ?? Infinity;
  }

  if (fireAgeFor(0) <= targetAge) return 0;

  let lo = 0;
  let hi = Math.max(params.monthlyExpenses * 10, 100_000);
  let guard = 0;
  while (fireAgeFor(hi) > targetAge && guard < 30) {
    hi *= 2;
    guard++;
  }
  if (fireAgeFor(hi) > targetAge) return null;

  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (fireAgeFor(mid) <= targetAge) hi = mid;
    else lo = mid;
  }
  return Math.ceil(hi / 100) * 100;
}

/** Monthly amount a corpus can pay out at a given safe withdrawal rate (today's money). */
export function calculateSafeMonthlyWithdrawal(corpus: number, swrPercent: number): number {
  if (corpus <= 0 || swrPercent <= 0) return 0;
  return (corpus * (swrPercent / 100)) / 12;
}

/**
 * How long `corpus` lasts if you stop investing and live off it today: withdraw `monthlyExpenses`
 * every month (rising with inflation once a year) while what's left keeps earning the expected
 * return. Returns the months survived, or null if it's still not empty after `maxYears` — i.e.
 * effectively sustainable indefinitely.
 */
export function calculateRunwayMonths(params: {
  corpus: number;
  monthlyExpenses: number;
  expectedReturnPercent: number;
  inflationPercent: number;
  maxYears?: number;
}): number | null {
  const { monthlyExpenses, expectedReturnPercent, inflationPercent } = params;
  const maxMonths = (params.maxYears ?? 100) * 12;
  let corpus = params.corpus;
  if (corpus <= 0) return 0;
  if (monthlyExpenses <= 0) return null;

  const monthlyRate = Math.pow(1 + expectedReturnPercent / 100, 1 / 12) - 1;
  let expenses = monthlyExpenses;

  for (let m = 1; m <= maxMonths; m++) {
    corpus = corpus * (1 + monthlyRate) - expenses;
    if (corpus <= 0) return m;
    if (m % 12 === 0) expenses *= 1 + inflationPercent / 100;
  }
  return null;
}

/**
 * Largest starting monthly withdrawal (in today's money, rising with inflation each year) that
 * `corpus` can pay for `years` years while earning the expected return. Binary search over
 * calculateRunwayMonths, which is monotonic in the withdrawal amount.
 */
export function calculateSustainableMonthlyWithdrawal(params: {
  corpus: number;
  expectedReturnPercent: number;
  inflationPercent: number;
  years: number;
}): number {
  const { corpus, expectedReturnPercent, inflationPercent, years } = params;
  if (corpus <= 0 || years <= 0) return 0;

  const lastsLongEnough = (monthly: number) =>
    calculateRunwayMonths({ corpus, monthlyExpenses: monthly, expectedReturnPercent, inflationPercent, maxYears: years }) == null;

  let lo = 0;
  let hi = corpus;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (lastsLongEnough(mid)) lo = mid;
    else hi = mid;
  }
  return Math.floor(lo);
}

/**
 * Smallest average yearly return (%) at which `corpus` pays `monthlyExpenses` (rising with inflation)
 * for `years` years. Binary search — runway length only grows as the return rises. Returns 0 if it
 * already lasts with no return at all, or null if even 40% a year wouldn't be enough.
 */
export function calculateRequiredReturnPercent(params: {
  corpus: number;
  monthlyExpenses: number;
  inflationPercent: number;
  years: number;
}): number | null {
  const { corpus, monthlyExpenses, inflationPercent, years } = params;
  if (monthlyExpenses <= 0) return 0;
  if (corpus <= 0) return null;

  const lasts = (r: number) =>
    calculateRunwayMonths({ corpus, monthlyExpenses, expectedReturnPercent: r, inflationPercent, maxYears: years }) == null;

  if (lasts(0)) return 0;
  if (!lasts(40)) return null;

  let lo = 0;
  let hi = 40;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (lasts(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** EMIs left to pay, or null when the loan has no fixed tenure to count against. */
export function calculateLoanPendingEmis(loan: Loan): number | null {
  if (loan.tenure_months == null) return null;
  return Math.max(0, loan.tenure_months - loan.emis_paid);
}

/** How much of the principal has been paid off, or null when no principal was recorded. */
export function calculateLoanPaidAmount(loan: Loan): number | null {
  if (loan.principal_amount == null) return null;
  return Math.max(0, loan.principal_amount - loan.outstanding_amount);
}

export type LoanTotals = {
  totalOutstanding: number;
  totalMonthlyEmi: number;
  activeCount: number;
};

export function calculateLoanTotals(loans: Loan[]): LoanTotals {
  const active = loans.filter((l) => l.is_active);
  return {
    totalOutstanding: active.reduce((sum, l) => sum + Number(l.outstanding_amount), 0),
    totalMonthlyEmi: active.reduce((sum, l) => sum + Number(l.emi_amount), 0),
    activeCount: active.length,
  };
}
