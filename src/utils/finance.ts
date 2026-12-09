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
  StoreDailyEntry,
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

export function getMonthDateRangeISO(
  year: number,
  month: number,
): { startDate: string; endDate: string } {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  const dd = String(lastDay).padStart(2, '0');
  return {
    startDate: `${year}-${mm}-01`,
    endDate: `${year}-${mm}-${dd}`,
  };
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

export function getClosingDateRange(closing: Pick<MonthlyClosing, 'year' | 'month' | 'startDate' | 'endDate'>): {
  startDate: string;
  endDate: string;
} {
  if (closing.startDate && closing.endDate) {
    return { startDate: closing.startDate, endDate: closing.endDate };
  }
  return getMonthDateRangeISO(closing.year, closing.month);
}

export function isFullMonthRange(startDate: string, endDate: string): boolean {
  try {
    const start = parseDateParts(startDate);
    const full = getMonthDateRangeISO(start.year, start.month);
    return startDate === full.startDate && endDate === full.endDate;
  } catch {
    return false;
  }
}

export function formatClosingPeriodLabel(startDate: string, endDate: string): string {
  if (!startDate || !endDate) return 'Período inválido';
  if (isFullMonthRange(startDate, endDate)) {
    const { year, month } = parseDateParts(startDate);
    return `${formatMonthYearPT(month, year)} (${formatDateBR(startDate)} a ${formatDateBR(endDate)})`;
  }
  if (startDate === endDate) {
    return formatDateBR(startDate);
  }
  return `${formatDateBR(startDate)} a ${formatDateBR(endDate)}`;
}

export function buildClientPriceId(clientId: string, productId: string): string {
  return `${clientId}_${productId}`;
}

export function buildClosingId(clientId: string, year: number, month: number): string {
  return `${clientId}_${year}_${String(month).padStart(2, '0')}`;
}

export function buildPeriodClosingId(
  clientId: string,
  startDate: string,
  endDate: string,
): string {
  if (isFullMonthRange(startDate, endDate)) {
    const { year, month } = parseDateParts(startDate);
    return buildClosingId(clientId, year, month);
  }
  return `${clientId}_${startDate}_${endDate}`;
}

export function buildClosingCode(year: number, month: number, clientId: string): string {
  const ym = `${year}${String(month).padStart(2, '0')}`;
  const cleanId = clientId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'CLI';
  return `FP-${ym}-${cleanId}`;
}

export function buildPeriodClosingCode(
  startDate: string,
  endDate: string,
  clientId: string,
): string {
  if (isFullMonthRange(startDate, endDate)) {
    const { year, month } = parseDateParts(startDate);
    return buildClosingCode(year, month, clientId);
  }
  const s = parseDateParts(startDate);
  const e = parseDateParts(endDate);
  const sTag = `${String(s.day).padStart(2, '0')}${String(s.month).padStart(2, '0')}`;
  const eTag = `${String(e.day).padStart(2, '0')}${String(e.month).padStart(2, '0')}`;
  const cleanId = clientId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'CLI';
  return `FP-${sTag}-${eTag}-${cleanId}`;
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

export function calculateStoreEntryTotalCents(
  soldQuantity: number,
  leftoverQuantity: number,
  unitPriceCents: number,
): number {
  if (!Number.isInteger(soldQuantity) || soldQuantity < 0) {
    throw new Error('A quantidade vendida deve ser um número inteiro maior ou igual a zero.');
  }
  if (!Number.isInteger(leftoverQuantity) || leftoverQuantity < 0) {
    throw new Error('A quantidade de sobras deve ser um número inteiro maior ou igual a zero.');
  }
  if (soldQuantity + leftoverQuantity < 1) {
    throw new Error('Informe pelo menos 1 unidade vendida ou 1 unidade de sobra.');
  }
  if (!Number.isInteger(unitPriceCents) || unitPriceCents < 0) {
    throw new Error('O preço unitário não pode ser negativo.');
  }
  const total = soldQuantity * unitPriceCents;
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
  closingId: string;
  clientId: string;
  startDate: string;
  endDate: string;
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
 * within an explicit date range [startDate, endDate]. Always uses historical
 * unitPriceCents stored on each transaction.
 */
export function consolidateClosingByPeriod(params: {
  clientId: string;
  startDate: string;
  endDate: string;
  transactions: Transaction[];
  adjustments: ClosingAdjustment[];
}): ConsolidatedClosingData {
  const { clientId, startDate, endDate, transactions, adjustments } = params;
  parseDateParts(startDate);
  const endParts = parseDateParts(endDate);

  if (startDate > endDate) {
    throw new Error('A data inicial não pode ser maior que a data final.');
  }

  const closingId = buildPeriodClosingId(clientId, startDate, endDate);
  const fullMonth = isFullMonthRange(startDate, endDate);

  // Strictly isolate by clientId and [startDate, endDate]
  const periodTxs = transactions
    .filter((tx) => tx.clientId === clientId && tx.date >= startDate && tx.date <= endDate)
    .sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.createdAt - b.createdAt;
    });

  const periodAdjustments = adjustments
    .filter((adj) => {
      if (adj.clientId !== clientId) return false;
      if (adj.closingId === closingId) return true;
      if (fullMonth && adj.year === endParts.year && adj.month === endParts.month) {
        const legacyId = buildClosingId(clientId, endParts.year, endParts.month);
        return adj.closingId === legacyId;
      }
      return false;
    })
    .sort((a, b) => a.createdAt - b.createdAt);

  const salesMap = new Map<string, ConsolidatedProductRow>();
  const exchangesMap = new Map<string, ConsolidatedProductRow>();

  let grossSalesCents = 0;
  let exchangesCents = 0;
  let totalSoldQuantity = 0;
  let totalExchangedQuantity = 0;

  const dailyTransactionsSnapshot: DailyTransactionSnapshot[] = [];

  for (const tx of periodTxs) {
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
    closingId,
    clientId,
    startDate,
    endDate,
    month: endParts.month,
    year: endParts.year,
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

/**
 * Convenience wrapper for full calendar month closings.
 */
export function consolidateMonthlyClosing(params: {
  clientId: string;
  month: number;
  year: number;
  transactions: Transaction[];
  adjustments: ClosingAdjustment[];
}): ConsolidatedClosingData {
  const { startDate, endDate } = getMonthDateRangeISO(params.year, params.month);
  return consolidateClosingByPeriod({
    clientId: params.clientId,
    startDate,
    endDate,
    transactions: params.transactions,
    adjustments: params.adjustments,
  });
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

export interface DashboardClientBreakdownItem {
  clientId: string;
  clientName: string;
  status: Client['status'];
  accumulatedNetCents: number;
  monthNetCents: number;
  monthSalesCents: number;
  monthExchangesCents: number;
  transactionCount: number;
}

export interface DashboardStoreBreakdown {
  accumulatedSalesCents: number;
  monthSalesCents: number;
  monthSoldQuantity: number;
  monthLeftoverQuantity: number;
  totalEntriesCount: number;
}

export interface DashboardBreakdown {
  clients: DashboardClientBreakdownItem[];
  store: DashboardStoreBreakdown;
}

/**
 * Computes individual accumulated and current-month summaries for each client
 * and for the physical store (Loja Física), keeping each entity strictly isolated.
 */
export function computeDashboardBreakdown(params: {
  clients: Client[];
  transactions: Transaction[];
  adjustments: ClosingAdjustment[];
  storeDailyEntries: StoreDailyEntry[];
  month: number;
  year: number;
}): DashboardBreakdown {
  const { clients, transactions, adjustments, storeDailyEntries, month, year } = params;

  const clientTotals = new Map<
    string,
    {
      allSales: number;
      allExchanges: number;
      allAdditions: number;
      monthSales: number;
      monthExchanges: number;
      monthAdditions: number;
      txCount: number;
    }
  >();

  for (const client of clients) {
    clientTotals.set(client.id, {
      allSales: 0,
      allExchanges: 0,
      allAdditions: 0,
      monthSales: 0,
      monthExchanges: 0,
      monthAdditions: 0,
      txCount: 0,
    });
  }

  for (const tx of transactions) {
    const bucket = clientTotals.get(tx.clientId);
    if (!bucket) continue;
    bucket.txCount += 1;
    if (tx.type === 'sale') {
      bucket.allSales += tx.totalCents;
      if (tx.year === year && tx.month === month) {
        bucket.monthSales += tx.totalCents;
      }
    } else {
      bucket.allExchanges += tx.totalCents;
      if (tx.year === year && tx.month === month) {
        bucket.monthExchanges += tx.totalCents;
      }
    }
  }

  for (const adj of adjustments) {
    const bucket = clientTotals.get(adj.clientId);
    if (!bucket) continue;
    bucket.allAdditions += adj.totalCents;
    if (adj.year === year && adj.month === month) {
      bucket.monthAdditions += adj.totalCents;
    }
  }

  const clientItems: DashboardClientBreakdownItem[] = clients
    .map((client) => {
      const b = clientTotals.get(client.id)!;
      return {
        clientId: client.id,
        clientName: client.name,
        status: client.status,
        accumulatedNetCents: b.allSales + b.allAdditions - b.allExchanges,
        monthNetCents: b.monthSales + b.monthAdditions - b.monthExchanges,
        monthSalesCents: b.monthSales,
        monthExchangesCents: b.monthExchanges,
        transactionCount: b.txCount,
      };
    })
    .sort((a, b) => {
      if (b.accumulatedNetCents !== a.accumulatedNetCents) {
        return b.accumulatedNetCents - a.accumulatedNetCents;
      }
      return a.clientName.localeCompare(b.clientName, 'pt-BR');
    });

  let storeAccumulatedSalesCents = 0;
  let storeMonthSalesCents = 0;
  let storeMonthSoldQuantity = 0;
  let storeMonthLeftoverQuantity = 0;

  for (const entry of storeDailyEntries) {
    storeAccumulatedSalesCents += entry.totalSalesCents;
    if (entry.year === year && entry.month === month) {
      storeMonthSalesCents += entry.totalSalesCents;
      storeMonthSoldQuantity += entry.soldQuantity;
      storeMonthLeftoverQuantity += entry.leftoverQuantity;
    }
  }

  return {
    clients: clientItems,
    store: {
      accumulatedSalesCents: storeAccumulatedSalesCents,
      monthSalesCents: storeMonthSalesCents,
      monthSoldQuantity: storeMonthSoldQuantity,
      monthLeftoverQuantity: storeMonthLeftoverQuantity,
      totalEntriesCount: storeDailyEntries.length,
    },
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
    .sort((a, b) => {
      const aRange = getClosingDateRange(a);
      const bRange = getClosingDateRange(b);
      if (bRange.endDate !== aRange.endDate) return bRange.endDate.localeCompare(aRange.endDate);
      return b.createdAt - a.createdAt;
    });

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

export interface StoreDayGroup {
  date: string;
  totalSalesCents: number;
  totalSoldQuantity: number;
  totalLeftoverQuantity: number;
  entries: StoreDailyEntry[];
}

export interface StoreMetricsSummary {
  totalSalesCents: number;
  totalSoldQuantity: number;
  totalLeftoverQuantity: number;
  sellThroughPercent: number;
  dailyGroups: StoreDayGroup[];
}

export function computeStoreMetrics(
  entries: StoreDailyEntry[],
  startDate?: string,
  endDate?: string,
): StoreMetricsSummary {
  const filtered = entries
    .filter((e) => {
      if (startDate && e.date < startDate) return false;
      if (endDate && e.date > endDate) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.createdAt - a.createdAt;
    });

  let totalSalesCents = 0;
  let totalSoldQuantity = 0;
  let totalLeftoverQuantity = 0;

  const groupMap = new Map<string, StoreDayGroup>();

  for (const entry of filtered) {
    totalSalesCents += entry.totalSalesCents;
    totalSoldQuantity += entry.soldQuantity;
    totalLeftoverQuantity += entry.leftoverQuantity;

    let grp = groupMap.get(entry.date);
    if (!grp) {
      grp = {
        date: entry.date,
        totalSalesCents: 0,
        totalSoldQuantity: 0,
        totalLeftoverQuantity: 0,
        entries: [],
      };
      groupMap.set(entry.date, grp);
    }
    grp.entries.push(entry);
    grp.totalSalesCents += entry.totalSalesCents;
    grp.totalSoldQuantity += entry.soldQuantity;
    grp.totalLeftoverQuantity += entry.leftoverQuantity;
  }

  const totalHandled = totalSoldQuantity + totalLeftoverQuantity;
  const sellThroughPercent =
    totalHandled > 0 ? Math.round((totalSoldQuantity / totalHandled) * 100) : 0;

  return {
    totalSalesCents,
    totalSoldQuantity,
    totalLeftoverQuantity,
    sellThroughPercent,
    dailyGroups: Array.from(groupMap.values()),
  };
}

export function isDateLockedByClosing(
  closings: MonthlyClosing[],
  clientId: string,
  isoDate: string,
): MonthlyClosing | null {
  const found = closings.find((c) => {
    if (c.clientId !== clientId || c.status !== 'finalized') return false;
    const range = getClosingDateRange(c);
    return isoDate >= range.startDate && isoDate <= range.endDate;
  });
  return found ?? null;
}

export function isPeriodLockedByClosing(
  closings: MonthlyClosing[],
  clientId: string,
  year: number,
  month: number,
): MonthlyClosing | null {
  const { startDate, endDate } = getMonthDateRangeISO(year, month);
  const found = closings.find((c) => {
    if (c.clientId !== clientId || c.status !== 'finalized') return false;
    const range = getClosingDateRange(c);
    return range.startDate <= endDate && range.endDate >= startDate;
  });
  return found ?? null;
}
