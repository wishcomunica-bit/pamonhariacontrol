export const PADRONHARIA_LOGO_URL = 'https://i.postimg.cc/fW3jnX1b/LOGO-12.png';
export const TOP_HEADER_LOGO_URL = 'https://i.postimg.cc/9Q2nQJhC/LOGO-123.png';

export const DEFAULT_COMPANY_NAME = 'PamonhariaControl';
export const DEFAULT_TIMEZONE = 'America/Sao_Paulo';
export const DEFAULT_CURRENCY = 'BRL';

export const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

export const FIELD_LIMITS = {
  companyNameMax: 120,
  cnpjMax: 32,
  pixKeyMax: 160,
  clientNameMax: 140,
  phoneMax: 32,
  documentMax: 32,
  addressMax: 240,
  clientNotesMax: 500,
  productNameMax: 120,
  productDescriptionMax: 400,
  unitMax: 24,
  txNotesMax: 300,
  adjustmentDescriptionMax: 240,
} as const;

export type EntityStatus = 'active' | 'inactive';
export type TransactionType = 'sale' | 'exchange';
export type ClosingStatus = 'open' | 'finalized';
export type AdjustmentType = 'product_addition' | 'financial_adjustment';

export type NavSection =
  | 'dashboard'
  | 'clients'
  | 'products'
  | 'closing'
  | 'history'
  | 'settings';

export type ClientsSubTab = 'clients' | 'store';

export interface CompanySettings {
  id: string;
  ownerId: string;
  companyName: string;
  cnpj: string;
  address: string;
  pixKey: string;
  adminEmail: string;
  currency: 'BRL';
  timezone: 'America/Sao_Paulo';
  createdAt?: number;
  updatedAt?: number;
}

export interface Client {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  document: string;
  address: string;
  notes: string;
  status: EntityStatus;
  createdAt: number;
  updatedAt: number;
}

export interface Product {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  unit: string;
  status: EntityStatus;
  createdAt: number;
  updatedAt: number;
}

export interface StoreProduct {
  id: string;
  ownerId: string;
  name: string;
  unit: string;
  unitPriceCents: number;
  status: EntityStatus;
  createdAt: number;
  updatedAt: number;
}

export interface StoreDailyEntry {
  id: string;
  ownerId: string;
  storeProductId: string;
  productNameSnapshot: string;
  unitSnapshot: string;
  date: string; // YYYY-MM-DD
  year: number;
  month: number; // 1..12
  soldQuantity: number;
  leftoverQuantity: number;
  unitPriceCents: number;
  totalSalesCents: number;
  notes: string;
  createdAt: number;
  updatedAt: number;
}

export interface ClientPrice {
  id: string;
  ownerId: string;
  clientId: string;
  productId: string;
  unitPriceCents: number;
  createdAt: number;
  updatedAt: number;
}

export interface Transaction {
  id: string;
  ownerId: string;
  clientId: string;
  productId: string;
  productNameSnapshot: string;
  unitSnapshot: string;
  date: string; // YYYY-MM-DD
  year: number;
  month: number; // 1..12
  quantity: number;
  unitPriceCents: number; // immutable historical snapshot
  totalCents: number;
  type: TransactionType;
  notes: string;
  createdAt: number;
  updatedAt: number;
}

export interface ClosingAdjustment {
  id: string;
  ownerId: string;
  closingId: string;
  clientId: string;
  month: number;
  year: number;
  type: AdjustmentType;
  productId: string;
  productName: string;
  description: string;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
  createdAt: number;
  updatedAt: number;
}

export interface ConsolidatedProductRow {
  productId: string;
  productName: string;
  unit: string;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
}

export interface DailyTransactionSnapshot {
  id: string;
  date: string;
  type: TransactionType;
  productId: string;
  productName: string;
  unit: string;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
  notes: string;
}

export interface ClosingAdditionSnapshot {
  id: string;
  type: AdjustmentType;
  productId: string;
  productName: string;
  description: string;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
}

export interface DailyGroupSummary {
  date: string;
  salesCents: number;
  exchangesCents: number;
  netCents: number;
  items: DailyTransactionSnapshot[];
}

export interface MonthlyClosing {
  id: string;
  ownerId: string;
  closingCode: string;
  clientId: string;
  clientNameSnapshot: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  month: number;
  year: number;
  status: ClosingStatus;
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
  finalizedAt: number | null;
  finalizedByUid: string;
  finalizedByEmail: string;
  reopenedCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface AuditLog {
  id: string;
  ownerId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: number;
}
