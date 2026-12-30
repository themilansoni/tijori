export type Category = {
  id: string;
  user_id: string;
  name: string;
  type: "expense" | "income";
  parent_category_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type Transaction = {
  id: string;
  user_id: string;
  type: "expense" | "income";
  category_id: string;
  account_id: string | null;
  loan_id: string | null;
  owner_id: string | null;
  amount: number;
  transaction_date: string; // YYYY-MM-DD
  description: string | null;
  payment_method: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
};

export type Loan = {
  id: string;
  user_id: string;
  name: string;
  interest_rate: number | null; // annual %, optional
  principal_amount: number | null; // original loan amount, optional — enables a "paid off so far" figure
  outstanding_amount: number; // current total outstanding — decremented when an expense is linked to this loan
  emi_amount: number; // per month EMI
  tenure_months: number | null; // total number of EMIs, optional
  emis_paid: number; // EMIs paid so far (auto-incremented by linked expenses, editable by hand too)
  next_due_date: string | null;
  owner_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type AccountType =
  | "cash"
  | "bank"
  | "credit_card"
  | "debit_card"
  | "wallet"
  | "investment"
  | "other";

export type Account = {
  id: string;
  user_id: string;
  name: string;
  type: AccountType;
  opening_balance: number;
  currency: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export const ACCOUNT_TYPES: { value: AccountType; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "bank", label: "Bank" },
  { value: "credit_card", label: "Credit Card" },
  { value: "debit_card", label: "Debit Card" },
  { value: "wallet", label: "Wallet" },
  { value: "investment", label: "Investment" },
  { value: "other", label: "Other" },
];

export type BudgetPeriod = "daily" | "weekly" | "monthly" | "yearly";

export type Budget = {
  id: string;
  user_id: string;
  category_id: string;
  amount: number;
  period: BudgetPeriod;
  start_date: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export const PAYMENT_METHODS = [
  "Cash",
  "UPI",
  "Credit Card",
  "Debit Card",
  "Bank Transfer",
  "Other",
] as const;

export type PeriodKey = "today" | "week" | "month" | "year" | "custom";

export type AssetType =
  | "equity"
  | "etf"
  | "mutual_fund"
  | "bond"
  | "gold"
  | "fixed_deposit"
  | "recurring_deposit"
  | "provident_fund"
  | "ppf"
  | "real_estate"
  | "other";

export const ASSET_TYPES: { value: AssetType; label: string }[] = [
  { value: "equity", label: "Equity" },
  { value: "etf", label: "ETF" },
  { value: "mutual_fund", label: "Mutual Fund" },
  { value: "bond", label: "Bond" },
  { value: "gold", label: "Gold" },
  { value: "fixed_deposit", label: "Fixed Deposit" },
  { value: "recurring_deposit", label: "Recurring Deposit" },
  { value: "provident_fund", label: "Provident Fund (PF)" },
  { value: "ppf", label: "PPF" },
  { value: "real_estate", label: "Real Estate / Home" },
  { value: "other", label: "Other" },
];

/** Equity, ETF, and mutual fund holdings are grouped together as one "Equity & Funds" category in the holdings table. */
const EQUITY_CATEGORY_TYPES: AssetType[] = ["equity", "etf", "mutual_fund"];
export function getAssetCategoryKey(type: AssetType): string {
  return EQUITY_CATEGORY_TYPES.includes(type) ? "equity_funds" : type;
}
export function getAssetCategoryLabel(type: AssetType): string {
  if (EQUITY_CATEGORY_TYPES.includes(type)) return "Equity & Funds";
  return ASSET_TYPES.find((t) => t.value === type)?.label ?? type;
}

/** Types tracked as quantity × price. Everything else is a lump-sum value the user updates by hand. */
const QUANTITY_BASED_TYPES: AssetType[] = ["equity", "etf", "mutual_fund", "bond"];
export function isQuantityBasedAsset(type: AssetType): boolean {
  return QUANTITY_BASED_TYPES.includes(type);
}

/** Gold is a lump-sum type (invested amount + current value, like real estate) but
 *  also accepts an optional weight in grams, purely for reference — it never drives
 *  the valuation math. */
export function isWeightTrackedAsset(type: AssetType): boolean {
  return type === "gold";
}

/** Interest-bearing lump-sum types where a rate/maturity date are meaningful. */
const INTEREST_BEARING_TYPES: AssetType[] = ["fixed_deposit", "recurring_deposit", "provident_fund", "ppf"];
export function isInterestBearingAsset(type: AssetType): boolean {
  return INTEREST_BEARING_TYPES.includes(type);
}

/** "Other" is a lump-sum type too, but simpler still: just a name and one amount, no invested-vs-current split. */
export function isSimpleAmountAsset(type: AssetType): boolean {
  return type === "other";
}

export type InvestmentSource = "manual" | "zerodha";

export type InvestmentHolding = {
  id: string;
  user_id: string;
  source: InvestmentSource;
  instrument_name: string;
  asset_type: AssetType;
  symbol: string | null;
  isin: string | null;
  exchange: string | null;
  quantity: number;
  average_buy_price: number;
  current_price: number | null;
  weight_grams: number | null;
  price_source: "manual" | "zerodha";
  last_price_update: string | null;
  interest_rate: number | null;
  maturity_date: string | null;
  owner_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

/** One per calendar month, keyed by `month` (doc id) — overwritten with the latest figures every
 *  time the dashboard loads during that month, so the current month always reflects today's data
 *  while past months stay frozen once the month turns over. */
export type NetWorthSnapshot = {
  id: string;
  user_id: string;
  month: string; // YYYY-MM
  date: string; // YYYY-MM-DD, when this snapshot was last (re)written
  net_worth: number;
  cash: number;
  investments: number;
  loans: number;
  created_at: string;
};

/** A monthly-recurring expense or income (rent, subscriptions, salary) that auto-logs a real
 *  transaction instead of being entered by hand each time. */
export type RecurringRule = {
  id: string;
  user_id: string;
  type: "expense" | "income";
  category_id: string;
  amount: number;
  description: string | null;
  account_id: string | null;
  owner_id: string | null;
  day_of_month: number; // 1-28, to sidestep short-month edge cases
  next_run_date: string; // YYYY-MM-DD — the next occurrence still to be logged
  last_run_date: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type HouseholdMember = {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
};

export type InvestmentTxType = "buy" | "sell" | "dividend" | "bonus" | "split";

export type InvestmentTransaction = {
  id: string;
  user_id: string;
  holding_id: string;
  type: InvestmentTxType;
  quantity: number | null;
  price: number | null;
  charges: number;
  total_amount: number;
  transaction_date: string;
  account_id: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
};

/** Singleton doc controlling automatic transaction capture from Android notification content
 *  (bank/UPI apps, SMS) via NotificationListenerService. `last_processed_at` is an epoch-ms
 *  watermark — only captured notifications newer than it are considered on the next poll. */
export type NotificationCaptureConfig = {
  enabled: boolean;
  expense_category_id: string;
  income_category_id: string;
  last_processed_at: number;
  updated_at: string;
};

export type FireProfile = {
  current_age: number;
  retirement_age: number;
  monthly_expenses: number;
  monthly_investment: number;
  expected_return_percent: number;
  inflation_percent: number;
  safe_withdrawal_percent: number;
  /** One-off amount not tracked elsewhere in the app, added on top of the live corpus. Absent on older saved plans. */
  lump_sum?: number;
  /** Age the money needs to last until (expected lifespan). Absent on older saved plans — treated as 85. */
  expiry_age?: number;
  updated_at: string;
};
