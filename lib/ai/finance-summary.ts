import { collection, getDocs } from "firebase/firestore";
import { format, startOfMonth, subMonths } from "date-fns";
import { db } from "@/lib/firebase/client";
import { mapDocs } from "@/lib/firebase/collection-helpers";
import { getFireProfile } from "@/lib/actions/fire";
import {
  accountBalance,
  budgetStatus,
  calculateFireNumber,
  calculateInvestedAmount,
  calculateLoanTotals,
  calculateMarketValue,
  calculateSafeMonthlyWithdrawal,
  calculateSustainableMonthlyWithdrawal,
  calculateTotalPortfolioValue,
  projectFire,
} from "@/lib/calculations";
import { getAssetCategoryLabel } from "@/lib/types";
import type { Account, Budget, Category, InvestmentHolding, Loan, Transaction } from "@/lib/types";

/**
 * The only picture of the user's money that is sent to the AI. Deliberately leaves out everything
 * that identifies a person or institution: email, account / loan / instrument names, account
 * numbers, transaction descriptions and notes. Category names are the one user-typed text included.
 * Totals are worked out here so the model doesn't have to add up raw rows itself.
 */
export async function buildFinanceSummary(uid: string): Promise<string> {
  const read = (name: string) => getDocs(collection(db, "users", uid, name));
  const [txSnap, catSnap, accSnap, budgetSnap, holdingSnap, loanSnap, fire] = await Promise.all([
    read("transactions"),
    read("categories"),
    read("accounts"),
    read("budgets"),
    read("investmentHoldings"),
    read("loans"),
    getFireProfile(),
  ]);
  const transactions = mapDocs<Transaction>(txSnap);
  const categories = mapDocs<Category>(catSnap);
  const accounts = mapDocs<Account>(accSnap).filter((a) => a.is_active);
  const budgets = mapDocs<Budget>(budgetSnap).filter((b) => b.is_active);
  const holdings = mapDocs<InvestmentHolding>(holdingSnap).filter((h) => h.is_active);
  const loans = mapDocs<Loan>(loanSnap).filter((l) => l.is_active);

  const today = new Date();
  const round = (n: number) => Math.round(n);
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const categoryName = (id: string) => categoryById.get(id)?.name ?? "Uncategorised";

  // Month -> income, expense and per-category totals, for the last 12 months including this one.
  const since = format(startOfMonth(subMonths(today, 11)), "yyyy-MM-dd");
  const months: Record<
    string,
    { income: number; expense: number; expense_by_category: Record<string, number>; income_by_category: Record<string, number> }
  > = {};
  for (const t of transactions) {
    if (t.transaction_date < since) continue;
    const m = (months[t.transaction_date.slice(0, 7)] ??= {
      income: 0,
      expense: 0,
      expense_by_category: {},
      income_by_category: {},
    });
    const amount = Number(t.amount);
    const bucket = t.type === "income" ? m.income_by_category : m.expense_by_category;
    m[t.type] += amount;
    bucket[categoryName(t.category_id)] = (bucket[categoryName(t.category_id)] ?? 0) + amount;
  }

  const recentTransactions = [...transactions]
    .sort((a, b) => b.transaction_date.localeCompare(a.transaction_date))
    .slice(0, 150)
    .map((t) => [t.transaction_date, t.type, categoryName(t.category_id), Number(t.amount), t.payment_method ?? ""]);

  const balanceByAccountType: Record<string, number> = {};
  for (const a of accounts) {
    balanceByAccountType[a.type] = (balanceByAccountType[a.type] ?? 0) + round(accountBalance(a, transactions));
  }

  const investmentsByType: Record<string, { invested: number; current_value: number }> = {};
  for (const h of holdings) {
    const g = (investmentsByType[getAssetCategoryLabel(h.asset_type)] ??= { invested: 0, current_value: 0 });
    g.invested += round(calculateInvestedAmount(h));
    g.current_value += round(calculateMarketValue(h) ?? calculateInvestedAmount(h));
  }

  const loanTotals = calculateLoanTotals(loans);

  let firePlan: object | null = null;
  if (fire) {
    const corpus =
      calculateTotalPortfolioValue(holdings).currentValue - loanTotals.totalOutstanding + (fire.lump_sum ?? 0);
    const fireNumber = calculateFireNumber(fire.monthly_expenses * 12, fire.safe_withdrawal_percent);
    const expiryAge = fire.expiry_age ?? 85;
    firePlan = {
      current_age: fire.current_age,
      target_retirement_age: fire.retirement_age,
      money_must_last_until_age: expiryAge,
      monthly_expenses: fire.monthly_expenses,
      monthly_investment: fire.monthly_investment,
      expected_return_percent: fire.expected_return_percent,
      inflation_percent: fire.inflation_percent,
      safe_withdrawal_percent: fire.safe_withdrawal_percent,
      corpus_investments_minus_loans_plus_lump_sum: round(corpus),
      fire_number: round(fireNumber),
      projected_financial_independence_age: projectFire({
        currentAge: fire.current_age,
        currentCorpus: corpus,
        monthlyExpenses: fire.monthly_expenses,
        monthlyInvestment: fire.monthly_investment,
        expectedReturnPercent: fire.expected_return_percent,
        inflationPercent: fire.inflation_percent,
        swrPercent: fire.safe_withdrawal_percent,
      }).fireAge,
      monthly_withdrawal_at_withdrawal_rate: round(
        calculateSafeMonthlyWithdrawal(corpus, fire.safe_withdrawal_percent),
      ),
      monthly_withdrawal_that_lasts_until_that_age: calculateSustainableMonthlyWithdrawal({
        corpus,
        expectedReturnPercent: fire.expected_return_percent,
        inflationPercent: fire.inflation_percent,
        years: expiryAge - fire.current_age,
      }),
    };
  }

  return JSON.stringify({
    today: format(today, "yyyy-MM-dd"),
    currency: "INR",
    totals_by_month: months,
    latest_transactions_date_type_category_amount_method: recentTransactions,
    total_transaction_count: transactions.length,
    balance_by_account_type: balanceByAccountType,
    investments_by_type: investmentsByType,
    loans: loans.map((l, i) => ({
      loan: i + 1,
      outstanding: l.outstanding_amount,
      monthly_emi: l.emi_amount,
      interest_rate_percent: l.interest_rate,
      emis_paid: l.emis_paid,
      total_emis: l.tenure_months,
    })),
    loan_totals: loanTotals,
    budgets: budgets.flatMap((b) => {
      const category = categoryById.get(b.category_id);
      if (!category) return [];
      const s = budgetStatus(b, category, transactions, today);
      return [{ category: category.name, period: b.period, limit: b.amount, spent: s.spent, remaining: s.remaining }];
    }),
    fire_plan: firePlan,
  });
}
