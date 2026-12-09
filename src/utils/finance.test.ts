import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClosingCode,
  buildClosingId,
  calculateLineTotalCents,
  computeClientSummary,
  computeDashboardMetrics,
  consolidateMonthlyClosing,
  formatCentsBRL,
  formatDateBR,
  getClientProductPriceCents,
  isPeriodLockedByClosing,
  parseCurrencyToCents,
} from './finance';
import type {
  Client,
  ClientPrice,
  ClosingAdjustment,
  MonthlyClosing,
  Product,
  Transaction,
} from '../types/domain';

const OWNER = 'admin_uid_1';

const sampleProducts: Product[] = [
  { id: 'p_quente', ownerId: OWNER, name: 'Pamonha quente', description: '', unit: 'un', status: 'active', createdAt: 1, updatedAt: 1 },
  { id: 'p_fria', ownerId: OWNER, name: 'Pamonha fria', description: '', unit: 'un', status: 'active', createdAt: 2, updatedAt: 2 },
  { id: 'p_bolo', ownerId: OWNER, name: 'Bolo assado', description: '', unit: 'un', status: 'active', createdAt: 3, updatedAt: 3 },
  { id: 'p_pedaco', ownerId: OWNER, name: 'Pedaço de bolo', description: '', unit: 'un', status: 'active', createdAt: 4, updatedAt: 4 },
];

const sampleClients: Client[] = [
  { id: 'cli_01', ownerId: OWNER, name: 'Cliente 01', phone: '', document: '', address: '', notes: '', status: 'active', createdAt: 1, updatedAt: 1 },
  { id: 'cli_02', ownerId: OWNER, name: 'Cliente 02', phone: '', document: '', address: '', notes: '', status: 'active', createdAt: 2, updatedAt: 2 },
];

const samplePrices: ClientPrice[] = [
  // Cliente 01
  { id: 'cli_01_p_quente', ownerId: OWNER, clientId: 'cli_01', productId: 'p_quente', unitPriceCents: 300, createdAt: 1, updatedAt: 1 },
  { id: 'cli_01_p_fria', ownerId: OWNER, clientId: 'cli_01', productId: 'p_fria', unitPriceCents: 250, createdAt: 1, updatedAt: 1 },
  { id: 'cli_01_p_bolo', ownerId: OWNER, clientId: 'cli_01', productId: 'p_bolo', unitPriceCents: 1500, createdAt: 1, updatedAt: 1 },
  { id: 'cli_01_p_pedaco', ownerId: OWNER, clientId: 'cli_01', productId: 'p_pedaco', unitPriceCents: 500, createdAt: 1, updatedAt: 1 },
  // Cliente 02 (preços diferentes para os mesmos produtos)
  { id: 'cli_02_p_quente', ownerId: OWNER, clientId: 'cli_02', productId: 'p_quente', unitPriceCents: 350, createdAt: 1, updatedAt: 1 },
  { id: 'cli_02_p_fria', ownerId: OWNER, clientId: 'cli_02', productId: 'p_fria', unitPriceCents: 300, createdAt: 1, updatedAt: 1 },
  { id: 'cli_02_p_bolo', ownerId: OWNER, clientId: 'cli_02', productId: 'p_bolo', unitPriceCents: 1800, createdAt: 1, updatedAt: 1 },
  { id: 'cli_02_p_pedaco', ownerId: OWNER, clientId: 'cli_02', productId: 'p_pedaco', unitPriceCents: 600, createdAt: 1, updatedAt: 1 },
];

test('TESTE 1 — Clientes diferentes possuem tabelas de preços isoladas', () => {
  assert.equal(getClientProductPriceCents(samplePrices, 'cli_01', 'p_quente'), 300);
  assert.equal(getClientProductPriceCents(samplePrices, 'cli_02', 'p_quente'), 350);
  assert.equal(getClientProductPriceCents(samplePrices, 'cli_01', 'p_bolo'), 1500);
  assert.equal(getClientProductPriceCents(samplePrices, 'cli_02', 'p_bolo'), 1800);
  assert.equal(getClientProductPriceCents(samplePrices, 'cli_99', 'p_quente'), null);
});

test('TESTE 2 — Múltiplos produtos no mesmo dia calculam exatamente em centavos', () => {
  const tx1 = calculateLineTotalCents(20, 300); // 20 pamonhas quentes a R$ 3,00 = R$ 60,00
  const tx2 = calculateLineTotalCents(2, 1500); // 2 bolos assados a R$ 15,00 = R$ 30,00
  assert.equal(tx1, 6000);
  assert.equal(tx2, 3000);
  assert.equal(tx1 + tx2, 9000);
  assert.equal(formatCentsBRL(tx1 + tx2).replace(/\u00A0/g, ' '), 'R$ 90,00');
});

test('TESTE 3 — Trocas são subtraídas e mantidas separadas das vendas', () => {
  const txs: Transaction[] = [
    {
      id: 't1', ownerId: OWNER, clientId: 'cli_01', productId: 'p_quente',
      productNameSnapshot: 'Pamonha quente', unitSnapshot: 'un',
      date: '2026-12-05', year: 2026, month: 12,
      quantity: 20, unitPriceCents: 300, totalCents: 6000, type: 'sale', notes: '',
      createdAt: 100, updatedAt: 100,
    },
    {
      id: 't2', ownerId: OWNER, clientId: 'cli_01', productId: 'p_quente',
      productNameSnapshot: 'Pamonha quente', unitSnapshot: 'un',
      date: '2026-12-06', year: 2026, month: 12,
      quantity: 3, unitPriceCents: 300, totalCents: 900, type: 'exchange', notes: 'Devolução',
      createdAt: 200, updatedAt: 200,
    },
  ];

  const closing = consolidateMonthlyClosing({
    clientId: 'cli_01',
    month: 12,
    year: 2026,
    transactions: txs,
    adjustments: [],
  });

  assert.equal(closing.grossSalesCents, 6000);
  assert.equal(closing.exchangesCents, 900);
  assert.equal(closing.netTotalCents, 5100);
  assert.equal(closing.totalSoldQuantity, 20);
  assert.equal(closing.totalExchangedQuantity, 3);
  assert.equal(closing.salesSummary.length, 1);
  assert.equal(closing.exchangesSummary.length, 1);
});

test('TESTE 4 e 5 — Fechamento mensal com vendas, trocas e adições manuais bate com exemplo oficial', () => {
  const txs: Transaction[] = [
    { id: 's1', ownerId: OWNER, clientId: 'cli_01', productId: 'p_quente', productNameSnapshot: 'Pamonha quente', unitSnapshot: 'un', date: '2026-12-01', year: 2026, month: 12, quantity: 60, unitPriceCents: 300, totalCents: 18000, type: 'sale', notes: '', createdAt: 1, updatedAt: 1 },
    { id: 's2', ownerId: OWNER, clientId: 'cli_01', productId: 'p_quente', productNameSnapshot: 'Pamonha quente', unitSnapshot: 'un', date: '2026-12-10', year: 2026, month: 12, quantity: 40, unitPriceCents: 300, totalCents: 12000, type: 'sale', notes: '', createdAt: 2, updatedAt: 2 },
    { id: 's3', ownerId: OWNER, clientId: 'cli_01', productId: 'p_fria', productNameSnapshot: 'Pamonha fria', unitSnapshot: 'un', date: '2026-12-10', year: 2026, month: 12, quantity: 50, unitPriceCents: 250, totalCents: 12500, type: 'sale', notes: '', createdAt: 3, updatedAt: 3 },
    { id: 's4', ownerId: OWNER, clientId: 'cli_01', productId: 'p_bolo', productNameSnapshot: 'Bolo assado', unitSnapshot: 'un', date: '2026-12-12', year: 2026, month: 12, quantity: 10, unitPriceCents: 1500, totalCents: 15000, type: 'sale', notes: '', createdAt: 4, updatedAt: 4 },
    { id: 's5', ownerId: OWNER, clientId: 'cli_01', productId: 'p_pedaco', productNameSnapshot: 'Pedaço de bolo', unitSnapshot: 'un', date: '2026-12-15', year: 2026, month: 12, quantity: 20, unitPriceCents: 500, totalCents: 10000, type: 'sale', notes: '', createdAt: 5, updatedAt: 5 },
    // Trocas: 5 pamonhas quentes (R$ 15) + 1 bolo assado (R$ 15) = R$ 30,00
    { id: 'e1', ownerId: OWNER, clientId: 'cli_01', productId: 'p_quente', productNameSnapshot: 'Pamonha quente', unitSnapshot: 'un', date: '2026-12-18', year: 2026, month: 12, quantity: 5, unitPriceCents: 300, totalCents: 1500, type: 'exchange', notes: '', createdAt: 6, updatedAt: 6 },
    { id: 'e2', ownerId: OWNER, clientId: 'cli_01', productId: 'p_bolo', productNameSnapshot: 'Bolo assado', unitSnapshot: 'un', date: '2026-12-20', year: 2026, month: 12, quantity: 1, unitPriceCents: 1500, totalCents: 1500, type: 'exchange', notes: '', createdAt: 7, updatedAt: 7 },
  ];

  const adjustments: ClosingAdjustment[] = [
    {
      id: 'adj_1',
      ownerId: OWNER,
      closingId: buildClosingId('cli_01', 2026, 12),
      clientId: 'cli_01',
      month: 12,
      year: 2026,
      type: 'product_addition',
      productId: 'p_fria',
      productName: 'Pamonha fria',
      description: 'Adição referente ao mês',
      quantity: 10,
      unitPriceCents: 250,
      totalCents: 2500,
      createdAt: 8,
      updatedAt: 8,
    },
  ];

  const closing = consolidateMonthlyClosing({
    clientId: 'cli_01',
    month: 12,
    year: 2026,
    transactions: txs,
    adjustments,
  });

  // Vendas: R$ 675,00 | Adições: R$ 25,00 | Trocas: R$ 30,00 | Líquido: R$ 670,00
  assert.equal(closing.grossSalesCents, 67500);
  assert.equal(closing.additionsCents, 2500);
  assert.equal(closing.exchangesCents, 3000);
  assert.equal(closing.netTotalCents, 67000);
  assert.equal(closing.totalSoldQuantity, 180);
  assert.equal(closing.totalExchangedQuantity, 6);
  assert.equal(closing.salesSummary.length, 4);
  assert.equal(closing.exchangesSummary.length, 2);
  assert.equal(closing.additionsSnapshot.length, 1);
  assert.equal(closing.dailyGroups.length, 6);
});

test('TESTE 6 — Preço histórico permanece imutável após alteração na tabela de preços', () => {
  // Lançamento de dezembro foi gravado com R$ 3,00 (300 centavos)
  const decTx: Transaction = {
    id: 'dec_1', ownerId: OWNER, clientId: 'cli_01', productId: 'p_quente',
    productNameSnapshot: 'Pamonha quente', unitSnapshot: 'un',
    date: '2026-12-10', year: 2026, month: 12,
    quantity: 10, unitPriceCents: 300, totalCents: 3000, type: 'sale', notes: '',
    createdAt: 1, updatedAt: 1,
  };
  // Em janeiro o preço na tabela subiu para R$ 3,50 (350 centavos)
  const janTx: Transaction = {
    id: 'jan_1', ownerId: OWNER, clientId: 'cli_01', productId: 'p_quente',
    productNameSnapshot: 'Pamonha quente', unitSnapshot: 'un',
    date: '2027-01-05', year: 2027, month: 1,
    quantity: 10, unitPriceCents: 350, totalCents: 3500, type: 'sale', notes: '',
    createdAt: 2, updatedAt: 2,
  };

  const decClosing = consolidateMonthlyClosing({
    clientId: 'cli_01', month: 12, year: 2026, transactions: [decTx, janTx], adjustments: [],
  });
  const janClosing = consolidateMonthlyClosing({
    clientId: 'cli_01', month: 1, year: 2027, transactions: [decTx, janTx], adjustments: [],
  });

  assert.equal(decClosing.grossSalesCents, 3000);
  assert.equal(decClosing.salesSummary[0].unitPriceCents, 300);
  assert.equal(janClosing.grossSalesCents, 3500);
  assert.equal(janClosing.salesSummary[0].unitPriceCents, 350);
});

test('TESTE 8 — Separação estrita entre clientes em lançamentos, resumo e fechamento', () => {
  const txs: Transaction[] = [
    { id: 'c1', ownerId: OWNER, clientId: 'cli_01', productId: 'p_quente', productNameSnapshot: 'Pamonha quente', unitSnapshot: 'un', date: '2026-12-05', year: 2026, month: 12, quantity: 10, unitPriceCents: 300, totalCents: 3000, type: 'sale', notes: '', createdAt: 1, updatedAt: 1 },
    { id: 'c2', ownerId: OWNER, clientId: 'cli_02', productId: 'p_quente', productNameSnapshot: 'Pamonha quente', unitSnapshot: 'un', date: '2026-12-05', year: 2026, month: 12, quantity: 10, unitPriceCents: 350, totalCents: 3500, type: 'sale', notes: '', createdAt: 2, updatedAt: 2 },
  ];

  const sum1 = computeClientSummary({
    clientId: 'cli_01', transactions: txs, adjustments: [], closings: [], month: 12, year: 2026,
  });
  const sum2 = computeClientSummary({
    clientId: 'cli_02', transactions: txs, adjustments: [], closings: [], month: 12, year: 2026,
  });

  assert.equal(sum1.monthSalesCents, 3000);
  assert.equal(sum1.allTransactions.length, 1);
  assert.equal(sum2.monthSalesCents, 3500);
  assert.equal(sum2.allTransactions.length, 1);

  const dash = computeDashboardMetrics({
    clients: sampleClients,
    products: sampleProducts,
    transactions: txs,
    adjustments: [],
    month: 12,
    year: 2026,
  });
  assert.equal(dash.totalClients, 2);
  assert.equal(dash.totalProducts, 4);
  assert.equal(dash.monthSalesCents, 6500);
  assert.equal(dash.accumulatedNetCents, 6500);
});

test('Validações de moeda, quantidades negativas, datas BR e bloqueio de fechamento', () => {
  assert.equal(parseCurrencyToCents('3,50'), 350);
  assert.equal(parseCurrencyToCents('R$ 1.250,90'), 125090);
  assert.equal(parseCurrencyToCents('-5,00'), null);
  assert.equal(parseCurrencyToCents('abc'), null);
  assert.throws(() => calculateLineTotalCents(0, 300));
  assert.throws(() => calculateLineTotalCents(-2, 300));
  assert.throws(() => calculateLineTotalCents(5, -100));
  assert.equal(formatDateBR('2026-12-05'), '05/12/2026');
  assert.equal(buildClosingId('cli_01', 2026, 5), 'cli_01_2026_05');
  assert.equal(buildClosingCode(2026, 12, 'cli_01'), 'FP-202612-CLI01');

  const lockedClosing: MonthlyClosing = {
    id: 'cli_01_2026_12',
    ownerId: OWNER,
    closingCode: 'FP-202612-CLI01',
    clientId: 'cli_01',
    clientNameSnapshot: 'Cliente 01',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    month: 12,
    year: 2026,
    status: 'finalized',
    grossSalesCents: 3000,
    additionsCents: 0,
    exchangesCents: 0,
    netTotalCents: 3000,
    totalSoldQuantity: 10,
    totalExchangedQuantity: 0,
    salesSummary: [],
    exchangesSummary: [],
    dailyTransactionsSnapshot: [],
    additionsSnapshot: [],
    finalizedAt: Date.now(),
    finalizedByUid: OWNER,
    finalizedByEmail: 'admin@padronharia.com',
    reopenedCount: 0,
    createdAt: 1,
    updatedAt: 1,
  };

  assert.ok(isPeriodLockedByClosing([lockedClosing], 'cli_01', 2026, 12));
  assert.equal(isPeriodLockedByClosing([lockedClosing], 'cli_02', 2026, 12), null);
  assert.equal(isPeriodLockedByClosing([lockedClosing], 'cli_01', 2026, 11), null);
});

test('TESTE 9 — Fechamento por período personalizado (ex.: dia 10 ao dia 26) filtra e trava datas exatas', async () => {
  const {
    buildPeriodClosingId,
    consolidateClosingByPeriod,
    formatClosingPeriodLabel,
    isDateLockedByClosing,
  } = await import('./finance');

  const txs: Transaction[] = [
    // Fora do período (antes do dia 10)
    { id: 'tx_before', ownerId: OWNER, clientId: 'cli_01', productId: 'p_quente', productNameSnapshot: 'Pamonha quente', unitSnapshot: 'un', date: '2026-12-09', year: 2026, month: 12, quantity: 100, unitPriceCents: 500, totalCents: 50000, type: 'sale', notes: '', createdAt: 1, updatedAt: 1 },
    // Dentro do período (dia 10 e dia 26)
    { id: 'tx_in_1', ownerId: OWNER, clientId: 'cli_01', productId: 'p_quente', productNameSnapshot: 'Pamonha quente', unitSnapshot: 'un', date: '2026-12-10', year: 2026, month: 12, quantity: 10, unitPriceCents: 500, totalCents: 5000, type: 'sale', notes: '', createdAt: 2, updatedAt: 2 },
    { id: 'tx_in_2', ownerId: OWNER, clientId: 'cli_01', productId: 'p_quente', productNameSnapshot: 'Pamonha quente', unitSnapshot: 'un', date: '2026-12-26', year: 2026, month: 12, quantity: 4, unitPriceCents: 500, totalCents: 2000, type: 'sale', notes: '', createdAt: 3, updatedAt: 3 },
    { id: 'tx_in_ex', ownerId: OWNER, clientId: 'cli_01', productId: 'p_quente', productNameSnapshot: 'Pamonha quente', unitSnapshot: 'un', date: '2026-12-18', year: 2026, month: 12, quantity: 1, unitPriceCents: 500, totalCents: 500, type: 'exchange', notes: '', createdAt: 4, updatedAt: 4 },
    // Fora do período (depois do dia 26)
    { id: 'tx_after', ownerId: OWNER, clientId: 'cli_01', productId: 'p_quente', productNameSnapshot: 'Pamonha quente', unitSnapshot: 'un', date: '2026-12-27', year: 2026, month: 12, quantity: 50, unitPriceCents: 500, totalCents: 25000, type: 'sale', notes: '', createdAt: 5, updatedAt: 5 },
  ];

  const consolidated = consolidateClosingByPeriod({
    clientId: 'cli_01',
    startDate: '2026-12-10',
    endDate: '2026-12-26',
    transactions: txs,
    adjustments: [],
  });

  assert.equal(consolidated.closingId, buildPeriodClosingId('cli_01', '2026-12-10', '2026-12-26'));
  assert.equal(consolidated.grossSalesCents, 7000);
  assert.equal(consolidated.exchangesCents, 500);
  assert.equal(consolidated.netTotalCents, 6500);
  assert.equal(consolidated.totalSoldQuantity, 14);
  assert.equal(consolidated.totalExchangedQuantity, 1);
  assert.equal(formatClosingPeriodLabel('2026-12-10', '2026-12-26'), '10/12/2026 a 26/12/2026');

  const finalizedRange: MonthlyClosing = {
    id: consolidated.closingId,
    ownerId: OWNER,
    closingCode: 'FP-1012-2612-CLI01',
    clientId: 'cli_01',
    clientNameSnapshot: 'Cliente 01',
    startDate: '2026-12-10',
    endDate: '2026-12-26',
    month: 12,
    year: 2026,
    status: 'finalized',
    grossSalesCents: 7000,
    additionsCents: 0,
    exchangesCents: 500,
    netTotalCents: 6500,
    totalSoldQuantity: 14,
    totalExchangedQuantity: 1,
    salesSummary: [],
    exchangesSummary: [],
    dailyTransactionsSnapshot: [],
    additionsSnapshot: [],
    finalizedAt: Date.now(),
    finalizedByUid: OWNER,
    finalizedByEmail: 'admin@padronharia.com',
    reopenedCount: 0,
    createdAt: 1,
    updatedAt: 1,
  };

  assert.equal(isDateLockedByClosing([finalizedRange], 'cli_01', '2026-12-09'), null);
  assert.ok(isDateLockedByClosing([finalizedRange], 'cli_01', '2026-12-10'));
  assert.ok(isDateLockedByClosing([finalizedRange], 'cli_01', '2026-12-26'));
  assert.equal(isDateLockedByClosing([finalizedRange], 'cli_01', '2026-12-27'), null);
  assert.throws(() =>
    consolidateClosingByPeriod({
      clientId: 'cli_01',
      startDate: '2026-12-26',
      endDate: '2026-12-10',
      transactions: txs,
      adjustments: [],
    }),
  );
});

test('TESTE 10 — Loja física calcula vendas, sobras e aproveitamento diário corretamente', async () => {
  const { calculateStoreEntryTotalCents, computeStoreMetrics } = await import('./finance');

  assert.equal(calculateStoreEntryTotalCents(15, 3, 1000), 15000);
  assert.equal(calculateStoreEntryTotalCents(0, 4, 1000), 0);
  assert.throws(() => calculateStoreEntryTotalCents(0, 0, 1000));
  assert.throws(() => calculateStoreEntryTotalCents(-1, 2, 1000));
  assert.throws(() => calculateStoreEntryTotalCents(5, -2, 1000));

  const summary = computeStoreMetrics([
    {
      id: 'st_1',
      ownerId: OWNER,
      storeProductId: 'sp_1',
      productNameSnapshot: 'Pamonha Doce',
      unitSnapshot: 'un',
      date: '2026-12-15',
      year: 2026,
      month: 12,
      soldQuantity: 15,
      leftoverQuantity: 5,
      unitPriceCents: 1000,
      totalSalesCents: 15000,
      notes: '',
      createdAt: 1,
      updatedAt: 1,
    },
    {
      id: 'st_2',
      ownerId: OWNER,
      storeProductId: 'sp_2',
      productNameSnapshot: 'Curau',
      unitSnapshot: 'un',
      date: '2026-12-15',
      year: 2026,
      month: 12,
      soldQuantity: 10,
      leftoverQuantity: 0,
      unitPriceCents: 800,
      totalSalesCents: 8000,
      notes: '',
      createdAt: 2,
      updatedAt: 2,
    },
  ]);

  assert.equal(summary.totalSalesCents, 23000);
  assert.equal(summary.totalSoldQuantity, 25);
  assert.equal(summary.totalLeftoverQuantity, 5);
  assert.equal(summary.sellThroughPercent, 83);
  assert.equal(summary.dailyGroups.length, 1);
  assert.equal(summary.dailyGroups[0].entries.length, 2);
});

test('TESTE 11 — Resumo do painel separa valor líquido acumulado por cliente e loja física', async () => {
  const { computeDashboardBreakdown } = await import('./finance');

  const txs: Transaction[] = [
    // Cliente 01: Novembro R$ 100,00 + Dezembro R$ 60,00 - Troca Dezembro R$ 9,00 = Acumulado R$ 151,00 | Mês R$ 51,00
    { id: 'b1', ownerId: OWNER, clientId: 'cli_01', productId: 'p_quente', productNameSnapshot: 'Pamonha quente', unitSnapshot: 'un', date: '2026-11-20', year: 2026, month: 11, quantity: 20, unitPriceCents: 500, totalCents: 10000, type: 'sale', notes: '', createdAt: 1, updatedAt: 1 },
    { id: 'b2', ownerId: OWNER, clientId: 'cli_01', productId: 'p_quente', productNameSnapshot: 'Pamonha quente', unitSnapshot: 'un', date: '2026-12-05', year: 2026, month: 12, quantity: 20, unitPriceCents: 300, totalCents: 6000, type: 'sale', notes: '', createdAt: 2, updatedAt: 2 },
    { id: 'b3', ownerId: OWNER, clientId: 'cli_01', productId: 'p_quente', productNameSnapshot: 'Pamonha quente', unitSnapshot: 'un', date: '2026-12-06', year: 2026, month: 12, quantity: 3, unitPriceCents: 300, totalCents: 900, type: 'exchange', notes: '', createdAt: 3, updatedAt: 3 },
    // Cliente 02: Dezembro R$ 35,00
    { id: 'b4', ownerId: OWNER, clientId: 'cli_02', productId: 'p_quente', productNameSnapshot: 'Pamonha quente', unitSnapshot: 'un', date: '2026-12-07', year: 2026, month: 12, quantity: 10, unitPriceCents: 350, totalCents: 3500, type: 'sale', notes: '', createdAt: 4, updatedAt: 4 },
  ];

  const adjustments: ClosingAdjustment[] = [
    {
      id: 'adj_b1',
      ownerId: OWNER,
      closingId: buildClosingId('cli_02', 2026, 12),
      clientId: 'cli_02',
      month: 12,
      year: 2026,
      type: 'financial_adjustment',
      productId: '',
      productName: '',
      description: 'Taxa de entrega',
      quantity: 1,
      unitPriceCents: 500,
      totalCents: 500,
      createdAt: 5,
      updatedAt: 5,
    },
  ];

  const storeEntries = [
    {
      id: 'se_1',
      ownerId: OWNER,
      storeProductId: 'sp_1',
      productNameSnapshot: 'Pamonha Doce',
      unitSnapshot: 'un',
      date: '2026-11-28',
      year: 2026,
      month: 11,
      soldQuantity: 10,
      leftoverQuantity: 2,
      unitPriceCents: 1000,
      totalSalesCents: 10000,
      notes: '',
      createdAt: 1,
      updatedAt: 1,
    },
    {
      id: 'se_2',
      ownerId: OWNER,
      storeProductId: 'sp_1',
      productNameSnapshot: 'Pamonha Doce',
      unitSnapshot: 'un',
      date: '2026-12-08',
      year: 2026,
      month: 12,
      soldQuantity: 12,
      leftoverQuantity: 3,
      unitPriceCents: 1000,
      totalSalesCents: 12000,
      notes: '',
      createdAt: 2,
      updatedAt: 2,
    },
  ];

  const breakdown = computeDashboardBreakdown({
    clients: sampleClients,
    transactions: txs,
    adjustments,
    storeDailyEntries: storeEntries,
    month: 12,
    year: 2026,
  });

  assert.equal(breakdown.clients.length, 2);
  assert.equal(breakdown.clients[0].clientId, 'cli_01');
  assert.equal(breakdown.clients[0].accumulatedNetCents, 15100);
  assert.equal(breakdown.clients[0].monthNetCents, 5100);
  assert.equal(breakdown.clients[0].transactionCount, 3);

  assert.equal(breakdown.clients[1].clientId, 'cli_02');
  assert.equal(breakdown.clients[1].accumulatedNetCents, 4000);
  assert.equal(breakdown.clients[1].monthNetCents, 4000);
  assert.equal(breakdown.clients[1].transactionCount, 1);

  assert.equal(breakdown.store.accumulatedSalesCents, 22000);
  assert.equal(breakdown.store.monthSalesCents, 12000);
  assert.equal(breakdown.store.monthSoldQuantity, 12);
  assert.equal(breakdown.store.monthLeftoverQuantity, 3);
  assert.equal(breakdown.store.totalEntriesCount, 2);
});

