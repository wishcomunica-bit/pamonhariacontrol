import {
  Client,
  ClientPrice,
  ClosingAdditionSnapshot,
  ClosingAdjustment,
  ConsolidatedProductRow,
  DailyGroupSummary,
  DailyTransactionSnapshot,
  DEFAULT_TIMEZONE,
  MONTH_NAMES_PT,
  MonthlyClosing,
  Product,
  Transaction,
} from '../types/domain';

const BRL_FORMATTER = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formats integer cents into Brazilian Real currency (e.g. 67500 -> "R$ 675,00").
 */
export function formatCentsBRL(cents: number): string {
  const safeCents = Number.isFinite(cents) ? Math.round(cents) : 0;
  return BRL_FORMATTER.format(safeCents / 100);
}

/**
 * Formats cents as a signed amount for transaction displays (+ R$ 60,00 / - R$ 9,00).
 */
export function formatSignedCentsBRL(cents: number, kind: 'sale' | 'exchange' | 'addition'): string {
  const absFormatted = formatCentsBRL(Math.abs(cents));
  if (kind === 'exchange') {
    return `- ${absFormatted}`;
  }
  return `+ ${absFormatted}`;
}

/**
 * Parses Brazilian or standard decimal input into non-negative integer cents.
 * Accepts "3,50", "3.50", "1.250,90", "R$ 15,00", "15".
 * Returns null if empty, invalid, or negative.
 */
export function parseCurrencyToCents(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.includes('-')) return null;

  let cleaned = trimmed.replace(/[R$\s]/g, '');
  if (!cleaned) return null;

  if (cleaned.includes(',') && cleaned.includes('.')) {
    // Brazilian format: 1.250,50
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    cleaned = cleaned.replace(',', '.');
  }

  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) {
    return null;
  }

  const [intPart, decPart = ''] = cleaned.split('.');
  const normalizedDec = decPart.padEnd(2, '0').slice(0, 2);
  const cents = Number.parseInt(intPart, 10) * 100 + Number.parseInt(normalizedDec, 10);

  if (!Number.isSafeInteger(cents) || cents < 0 || cents > 100_000_000) {
    return null;
  }
  return cents;
}

/**
 * Formats integer cents into an editable Brazilian decimal string (e.g. 350 -> "3,50").
 */
export function centsToInputString(cents: number): string {
  const safe = Math.max(0, Math.round(cents));
  const reais = Math.floor(safe / 100);
  const rem = String(safe % 100).padStart(2, '0');
  return `${reais},${rem}`;
}

/**
 * Returns today's date in YYYY-MM-DD formatted strictly for America/Sao_Paulo.
 */
export function getTodaySaoPauloISO(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: DEFAULT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getCurrentMonthYearSaoPaulo(now: Date = new Date()): { month: number; year: number } {
  const iso = getTodaySaoPauloISO(now);
  const { year, month } = parseDateParts(iso);
  return { month, year };
}

export function parseDateParts(isoDate: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) {
    throw new Error('Data inválida. Utilize o formato AAAA-MM-DD.');
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error('Data inválida.');
  }
  return { year, month, day };
}

export function formatDateBR(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatDateTimeBR(timestampMs: number | Date | null | undefined): string {
  if (!timestampMs) return '—';
  const date = timestampMs instanceof Date ? timestampMs : new Date(timestampMs);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: DEFAULT_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatMonthYearPT(month: number, year: number): string {
  const label = MONTH_NAMES_PT[month - 1] ?? `Mês ${month}`;
  return `${label} de ${year}`;
}

export function buildClientPriceId(clientId: string, productId: string): string {
  return `${clientId}_${productId}`;
}

export function buildClosingId(clientId: string, year: number, month: number): string {
  return `${clientId}_${year}_${String(month).padStart(2, '0')}`;
}

export function buildClosingCode(year: number, month: number, clientId: string): string {
  const ym = `${year}${String(month).padStart(2, '0')}`;
  const cleanId = clientId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'CLI';
  return `FP-${ym}-${cleanId}`;
}

export function calculateLineTotalCents(quantity: number, unitPriceCents: number): number {
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Error('A quantidade deve ser um número inteiro maior que zero.');
  }
  if (!Number.isInteger(unitPriceCents) || unitPriceCents < 0) {
    throw new Error('O preço unitário não pode ser negativo.');
  }
  const total = quantity * unitPriceCents;
  if (!Number.isSafeInteger(total)) {
    throw new Error('Valor total fora do limite permitido.');
  }
  return total;
}

/**
 * Looks up a specific client's unit price for a product.
 * Strictly isolated per clientId so prices are never shared across clients.
 */
export function getClientProductPriceCents(
  clientPrices: ClientPrice[],
  clientId: string,
  productId: string,
): number | null {
  const found = clientPrices.find(
    (item) => item.clientId === clientId && item.productId === productId,
  );
  return found ? found.unitPriceCents : null;
}

export interface ConsolidatedClosingData {
  clientId: string;
  month: number;
  year: number;
  grossSalesCents: number;
  additionsCents: number;
  exchangesCents: number;
  netTotalCents: number;
  totalSoldQuantity: number;
  totalExchangedQuantity: number;
  salesSummary: ConsolidatedProductRow[];
  exchangesSummary: ConsolidatedProductRow[];
  dailyTransactionsSnapshot: DailyTransactionSnapshot[];
  additionsSnapshot: ClosingAdditionSnapshot[];
  dailyGroups: DailyGroupSummary[];
}

/**
 * Consolidates all sales, exchanges, and manual additions for a single client
 * in a specific month/year. Always uses historical unitPriceCents stored on each
 * transaction—never recalculating from current client price tables.
 */
export function consolidateMonthlyClosing(params: {
  clientId: string;
  month: number;
  year: number;
  transactions: Transaction[];
  adjustments: ClosingAdjustment[];
}): ConsolidatedClosingData {
  const { clientId, month, year, transactions, adjustments } = params;

  // Strictly isolate by clientId, year, and month
  const periodTxs = transactions
    .filter((tx) => tx.clientId === clientId && tx.year === year && tx.month === month)
    .sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.createdAt - b.createdAt;
    });

  const periodAdjustments = adjustments
    .filter((adj) => adj.clientId === clientId && adj.year === year && adj.month === month)
    .sort((a, b) => a.createdAt - b.createdAt);

  const salesMap = new Map<string, ConsolidatedProductRow>();
  const exchangesMap = new Map<string, ConsolidatedProductRow>();

  let grossSalesCents = 0;
  let exchangesCents = 0;
  let totalSoldQuantity = 0;
  let totalExchangedQuantity = 0;

  const dailyTransactionsSnapshot: DailyTransactionSnapshot[] = [];

  for (const tx of periodTxs) {
    // Re-verify line math using the historical snapshot unit price
    const lineTotal = tx.quantity * tx.unitPriceCents;
    const key = `${tx.productId}::${tx.unitPriceCents}::${tx.productNameSnapshot}`;

    dailyTransactionsSnapshot.push({
      id: tx.id,
      date: tx.date,
      type: tx.type,
      productId: tx.productId,
      productName: tx.productNameSnapshot,
      unit: tx.unitSnapshot,
      quantity: tx.quantity,
      unitPriceCents: tx.unitPriceCents,
      totalCents: lineTotal,
      notes: tx.notes,
    });

    if (tx.type === 'sale') {
      grossSalesCents += lineTotal;
      totalSoldQuantity += tx.quantity;
      const existing = salesMap.get(key);
      if (existing) {
        existing.quantity += tx.quantity;
        existing.totalCents += lineTotal;
      } else {
        salesMap.set(key, {
          productId: tx.productId,
          productName: tx.productNameSnapshot,
          unit: tx.unitSnapshot,
          quantity: tx.quantity,
          unitPriceCents: tx.unitPriceCents,
          totalCents: lineTotal,
        });
      }
    } else {
      // Exchanges are kept strictly separate and NEVER added to sold quantities
      exchangesCents += lineTotal;
      totalExchangedQuantity += tx.quantity;
      const existing = exchangesMap.get(key);
      if (existing) {
        existing.quantity += tx.quantity;
        existing.totalCents += lineTotal;
      } else {
        exchangesMap.set(key, {
          productId: tx.productId,
          productName: tx.productNameSnapshot,
          unit: tx.unitSnapshot,
          quantity: tx.quantity,
          unitPriceCents: tx.unitPriceCents,
          totalCents: lineTotal,
        });
      }
    }
  }

  let additionsCents = 0;
  const additionsSnapshot: ClosingAdditionSnapshot[] = periodAdjustments.map((adj) => {
    const lineTotal = adj.quantity * adj.unitPriceCents;
    additionsCents += lineTotal;
    return {
      id: adj.id,
      type: adj.type,
      productId: adj.productId,
      productName: adj.productName,
      description: adj.description,
      quantity: adj.quantity,
      unitPriceCents: adj.unitPriceCents,
      totalCents: lineTotal,
    };
  });

  const netTotalCents = grossSalesCents + additionsCents - exchangesCents;

  const salesSummary = Array.from(salesMap.values()).sort((a, b) =>
    a.productName.localeCompare(b.productName, 'pt-BR'),
  );
  const exchangesSummary = Array.from(exchangesMap.values()).sort((a, b) =>
    a.productName.localeCompare(b.productName, 'pt-BR'),
  );

  const dailyGroups = groupTransactionsByDate(dailyTransactionsSnapshot);

  return {
    clientId,
    month,
    year,
    grossSalesCents,
    additionsCents,
    exchangesCents,
    netTotalCents,
    totalSoldQuantity,
    totalExchangedQuantity,
    salesSummary,
    exchangesSummary,
    dailyTransactionsSnapshot,
    additionsSnapshot,
    dailyGroups,
  };
}

export function groupTransactionsByDate(
  items: DailyTransactionSnapshot[],
): DailyGroupSummary[] {
  const map = new Map<string, DailyGroupSummary>();
  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));

  for (const item of sorted) {
    let group = map.get(item.date);
    if (!group) {
      group = {
        date: item.date,
        salesCents: 0,
        exchangesCents: 0,
        netCents: 0,
        items: [],
      };
      map.set(item.date, group);
    }
    group.items.push(item);
    if (item.type === 'sale') {
      group.salesCents += item.totalCents;
    } else {
      group.exchangesCents += item.totalCents;
    }
    group.netCents = group.salesCents - group.exchangesCents;
  }

  return Array.from(map.values());
}

export interface DashboardMetrics {
  totalClients: number;
  activeClients: number;
  totalProducts: number;
  activeProducts: number;
  monthSalesCents: number;
  monthExchangesCents: number;
  monthAdditionsCents: number;
  monthNetCents: number;
  accumulatedNetCents: number;
  monthTransactionCount: number;
  totalTransactionCount: number;
}

export function computeDashboardMetrics(params: {
  clients: Client[];
  products: Product[];
  transactions: Transaction[];
  adjustments: ClosingAdjustment[];
  month: number;
  year: number;
}): DashboardMetrics {
  const { clients, products, transactions, adjustments, month, year } = params;

  let monthSalesCents = 0;
  let monthExchangesCents = 0;
  let monthTransactionCount = 0;
  let totalSalesAllCents = 0;
  let totalExchangesAllCents = 0;

  for (const tx of transactions) {
    if (tx.type === 'sale') {
      totalSalesAllCents += tx.totalCents;
    } else {
      totalExchangesAllCents += tx.totalCents;
    }

    if (tx.year === year && tx.month === month) {
      monthTransactionCount += 1;
      if (tx.type === 'sale') {
        monthSalesCents += tx.totalCents;
      } else {
        monthExchangesCents += tx.totalCents;
      }
    }
  }

  let monthAdditionsCents = 0;
  let totalAdditionsAllCents = 0;
  for (const adj of adjustments) {
    totalAdditionsAllCents += adj.totalCents;
    if (adj.year === year && adj.month === month) {
      monthAdditionsCents += adj.totalCents;
    }
  }

  const monthNetCents = monthSalesCents + monthAdditionsCents - monthExchangesCents;
  const accumulatedNetCents = totalSalesAllCents + totalAdditionsAllCents - totalExchangesAllCents;

  return {
    totalClients: clients.length,
    activeClients: clients.filter((c) => c.status === 'active').length,
    totalProducts: products.length,
    activeProducts: products.filter((p) => p.status === 'active').length,
    monthSalesCents,
    monthExchangesCents,
    monthAdditionsCents,
    monthNetCents,
    accumulatedNetCents,
    monthTransactionCount,
    totalTransactionCount: transactions.length,
  };
}

export interface ClientFinancialSummary {
  monthSalesCents: number;
  monthExchangesCents: number;
  monthAdditionsCents: number;
  monthNetCents: number;
  allTimeSalesCents: number;
  allTimeExchangesCents: number;
  allTimeNetCents: number;
  monthTransactions: Transaction[];
  allTransactions: Transaction[];
  clientClosings: MonthlyClosing[];
}

export function computeClientSummary(params: {
  clientId: string;
  transactions: Transaction[];
  adjustments: ClosingAdjustment[];
  closings: MonthlyClosing[];
  month: number;
  year: number;
}): ClientFinancialSummary {
  const { clientId, transactions, adjustments, closings, month, year } = params;

  const allTransactions = transactions
    .filter((tx) => tx.clientId === clientId)
    .sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.createdAt - a.createdAt;
    });

  const monthTransactions = allTransactions.filter(
    (tx) => tx.year === year && tx.month === month,
  );

  const clientAdjustments = adjustments.filter((a) => a.clientId === clientId);
  const monthAdditionsCents = clientAdjustments
    .filter((a) => a.year === year && a.month === month)
    .reduce((acc, item) => acc + item.totalCents, 0);
  const allAdditionsCents = clientAdjustments.reduce((acc, item) => acc + item.totalCents, 0);

  let monthSalesCents = 0;
  let monthExchangesCents = 0;
  for (const tx of monthTransactions) {
    if (tx.type === 'sale') monthSalesCents += tx.totalCents;
    else monthExchangesCents += tx.totalCents;
  }

  let allTimeSalesCents = 0;
  let allTimeExchangesCents = 0;
  for (const tx of allTransactions) {
    if (tx.type === 'sale') allTimeSalesCents += tx.totalCents;
    else allTimeExchangesCents += tx.totalCents;
  }

  const clientClosings = closings
    .filter((c) => c.clientId === clientId)
    .sort((a, b) => (b.year - a.year) || (b.month - a.month));

  return {
    monthSalesCents,
    monthExchangesCents,
    monthAdditionsCents,
    monthNetCents: monthSalesCents + monthAdditionsCents - monthExchangesCents,
    allTimeSalesCents,
    allTimeExchangesCents,
    allTimeNetCents: allTimeSalesCents + allAdditionsCents - allTimeExchangesCents,
    monthTransactions,
    allTransactions,
    clientClosings,
  };
}

export function isPeriodLockedByClosing(
  closings: MonthlyClosing[],
  clientId: string,
  year: number,
  month: number,
): MonthlyClosing | null {
  const found = closings.find(
    (c) => c.clientId === clientId && c.year === year && c.month === month && c.status === 'finalized',
  );
  return found ?? null;
}
