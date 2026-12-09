import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  AuditLog,
  Client,
  ClientPrice,
  ClosingAdjustment,
  CompanySettings,
  DEFAULT_COMPANY_NAME,
  DEFAULT_CURRENCY,
  DEFAULT_TIMEZONE,
  EntityStatus,
  FIELD_LIMITS,
  MonthlyClosing,
  Product,
  StoreDailyEntry,
  StoreProduct,
  Transaction,
} from '../types/domain';
import {
  buildClientPriceId,
  buildClosingId,
  buildPeriodClosingCode,
  calculateLineTotalCents,
  calculateStoreEntryTotalCents,
  ConsolidatedClosingData,
  getMonthDateRangeISO,
  parseDateParts,
} from '../utils/finance';

export function generateSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14) + Date.now().toString(36);
  return `${prefix}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clampString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function toMillis(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  if (ts && typeof ts === 'object' && 'seconds' in ts) {
    const seconds = Number((ts as { seconds: unknown }).seconds);
    if (Number.isFinite(seconds)) return seconds * 1000;
  }
  return Date.now();
}

export async function ensureAdminUserAndSettings(params: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<CompanySettings> {
  const { uid, email, displayName } = params;
  const safeName = clampString(displayName || email.split('@')[0] || 'Administrador', 120);
  const safeEmail = clampString(email, 254);

  // Ensure /users/{uid}
  const userRef = doc(db, 'users', uid);
  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid,
        email: safeEmail,
        displayName: safeName,
        role: 'admin',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }

  // Ensure /settings/{uid}
  const settingsRef = doc(db, 'settings', uid);
  try {
    const snap = await getDoc(settingsRef);
    if (snap.exists()) {
      const data = snap.data();
      return {
        id: snap.id,
        ownerId: String(data.ownerId ?? uid),
        companyName: String(data.companyName ?? DEFAULT_COMPANY_NAME),
        cnpj: String(data.cnpj ?? ''),
        address: String(data.address ?? ''),
        pixKey: String(data.pixKey ?? ''),
        adminEmail: String(data.adminEmail ?? safeEmail),
        currency: 'BRL',
        timezone: 'America/Sao_Paulo',
        createdAt: toMillis(data.createdAt),
        updatedAt: toMillis(data.updatedAt),
      };
    }

    await setDoc(settingsRef, {
      ownerId: uid,
      companyName: DEFAULT_COMPANY_NAME,
      cnpj: '',
      address: '',
      pixKey: '',
      adminEmail: safeEmail,
      currency: DEFAULT_CURRENCY,
      timezone: DEFAULT_TIMEZONE,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id: uid,
      ownerId: uid,
      companyName: DEFAULT_COMPANY_NAME,
      cnpj: '',
      address: '',
      pixKey: '',
      adminEmail: safeEmail,
      currency: 'BRL',
      timezone: 'America/Sao_Paulo',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `settings/${uid}`);
  }
}

export async function updateCompanySettingsDoc(
  uid: string,
  data: {
    companyName: string;
    cnpj: string;
    address: string;
    pixKey: string;
    adminEmail: string;
  },
): Promise<void> {
  const safeCompany = clampString(data.companyName, FIELD_LIMITS.companyNameMax);
  if (!safeCompany) {
    throw new Error('O nome da empresa não pode ficar em branco.');
  }
  const ref = doc(db, 'settings', uid);
  try {
    await updateDoc(ref, {
      companyName: safeCompany,
      cnpj: clampString(data.cnpj, FIELD_LIMITS.cnpjMax),
      address: clampString(data.address, FIELD_LIMITS.addressMax),
      pixKey: clampString(data.pixKey, FIELD_LIMITS.pixKeyMax),
      adminEmail: clampString(data.adminEmail, 254),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `settings/${uid}`);
  }
}

export async function writeAuditLog(params: {
  ownerId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
}): Promise<void> {
  const id = generateSafeId('log');
  const ref = doc(db, 'auditLogs', id);
  try {
    await setDoc(ref, {
      ownerId: params.ownerId,
      actorUid: params.actorUid,
      actorEmail: clampString(params.actorEmail, 254),
      action: clampString(params.action, 64),
      entityType: clampString(params.entityType, 64),
      entityId: clampString(params.entityId, 160),
      summary: clampString(params.summary, 300),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `auditLogs/${id}`);
  }
}

export function subscribeOwnerCollections(
  uid: string,
  callbacks: {
    onSettings: (settings: CompanySettings) => void;
    onClients: (clients: Client[]) => void;
    onProducts: (products: Product[]) => void;
    onStoreProducts: (storeProducts: StoreProduct[]) => void;
    onStoreDailyEntries: (entries: StoreDailyEntry[]) => void;
    onClientPrices: (prices: ClientPrice[]) => void;
    onTransactions: (txs: Transaction[]) => void;
    onClosings: (closings: MonthlyClosing[]) => void;
    onAdjustments: (adjustments: ClosingAdjustment[]) => void;
    onAuditLogs: (logs: AuditLog[]) => void;
    onError: (err: Error) => void;
  },
): Unsubscribe {
  const unsubs: Unsubscribe[] = [];

  const handleErr = (path: string) => (err: unknown) => {
    try {
      handleFirestoreError(err, OperationType.LIST, path);
    } catch (wrapped) {
      callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  unsubs.push(
    onSnapshot(
      doc(db, 'settings', uid),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          callbacks.onSettings({
            id: snap.id,
            ownerId: String(d.ownerId ?? uid),
            companyName: String(d.companyName ?? DEFAULT_COMPANY_NAME),
            cnpj: String(d.cnpj ?? ''),
            address: String(d.address ?? ''),
            pixKey: String(d.pixKey ?? ''),
            adminEmail: String(d.adminEmail ?? ''),
            currency: 'BRL',
            timezone: 'America/Sao_Paulo',
            createdAt: toMillis(d.createdAt),
            updatedAt: toMillis(d.updatedAt),
          });
        }
      },
      handleErr(`settings/${uid}`),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'clients'), where('ownerId', '==', uid), limit(300)),
      (snap) => {
        const items: Client[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: String(data.ownerId),
              name: String(data.name ?? ''),
              phone: String(data.phone ?? ''),
              document: String(data.document ?? ''),
              address: String(data.address ?? ''),
              notes: String(data.notes ?? ''),
              status: (data.status === 'inactive' ? 'inactive' : 'active') as EntityStatus,
              createdAt: toMillis(data.createdAt),
              updatedAt: toMillis(data.updatedAt),
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
        callbacks.onClients(items);
      },
      handleErr('clients'),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'products'), where('ownerId', '==', uid), limit(300)),
      (snap) => {
        const items: Product[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: String(data.ownerId),
              name: String(data.name ?? ''),
              description: String(data.description ?? ''),
              unit: String(data.unit ?? 'un'),
              status: (data.status === 'inactive' ? 'inactive' : 'active') as EntityStatus,
              createdAt: toMillis(data.createdAt),
              updatedAt: toMillis(data.updatedAt),
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
        callbacks.onProducts(items);
      },
      handleErr('products'),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'storeProducts'), where('ownerId', '==', uid), limit(300)),
      (snap) => {
        const items: StoreProduct[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: String(data.ownerId),
              name: String(data.name ?? ''),
              unit: String(data.unit ?? 'un'),
              unitPriceCents: Number(data.unitPriceCents ?? 0),
              status: (data.status === 'inactive' ? 'inactive' : 'active') as EntityStatus,
              createdAt: toMillis(data.createdAt),
              updatedAt: toMillis(data.updatedAt),
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
        callbacks.onStoreProducts(items);
      },
      handleErr('storeProducts'),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'storeDailyEntries'), where('ownerId', '==', uid), limit(1500)),
      (snap) => {
        const items: StoreDailyEntry[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: String(data.ownerId),
              storeProductId: String(data.storeProductId ?? ''),
              productNameSnapshot: String(data.productNameSnapshot ?? ''),
              unitSnapshot: String(data.unitSnapshot ?? 'un'),
              date: String(data.date ?? ''),
              year: Number(data.year ?? 2026),
              month: Number(data.month ?? 1),
              soldQuantity: Number(data.soldQuantity ?? 0),
              leftoverQuantity: Number(data.leftoverQuantity ?? 0),
              unitPriceCents: Number(data.unitPriceCents ?? 0),
              totalSalesCents: Number(data.totalSalesCents ?? 0),
              notes: String(data.notes ?? ''),
              createdAt: toMillis(data.createdAt),
              updatedAt: toMillis(data.updatedAt),
            };
          })
          .sort((a, b) => {
            if (a.date !== b.date) return b.date.localeCompare(a.date);
            return b.createdAt - a.createdAt;
          });
        callbacks.onStoreDailyEntries(items);
      },
      handleErr('storeDailyEntries'),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'clientPrices'), where('ownerId', '==', uid), limit(1000)),
      (snap) => {
        const items: ClientPrice[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId),
            clientId: String(data.clientId),
            productId: String(data.productId),
            unitPriceCents: Number(data.unitPriceCents ?? 0),
            createdAt: toMillis(data.createdAt),
            updatedAt: toMillis(data.updatedAt),
          };
        });
        callbacks.onClientPrices(items);
      },
      handleErr('clientPrices'),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'transactions'), where('ownerId', '==', uid), limit(1500)),
      (snap) => {
        const items: Transaction[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: String(data.ownerId),
              clientId: String(data.clientId),
              productId: String(data.productId),
              productNameSnapshot: String(data.productNameSnapshot ?? ''),
              unitSnapshot: String(data.unitSnapshot ?? 'un'),
              date: String(data.date ?? ''),
              year: Number(data.year ?? 2026),
              month: Number(data.month ?? 1),
              quantity: Number(data.quantity ?? 1),
              unitPriceCents: Number(data.unitPriceCents ?? 0),
              totalCents: Number(data.totalCents ?? 0),
              type: (data.type === 'exchange' ? 'exchange' : 'sale') as 'sale' | 'exchange',
              notes: String(data.notes ?? ''),
              createdAt: toMillis(data.createdAt),
              updatedAt: toMillis(data.updatedAt),
            };
          })
          .sort((a, b) => {
            if (a.date !== b.date) return b.date.localeCompare(a.date);
            return b.createdAt - a.createdAt;
          });
        callbacks.onTransactions(items);
      },
      handleErr('transactions'),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'monthlyClosings'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        const items: MonthlyClosing[] = snap.docs
          .map((d) => {
            const data = d.data();
            const year = Number(data.year ?? 2026);
            const month = Number(data.month ?? 1);
            const fallbackRange = getMonthDateRangeISO(year, month);
            return {
              id: d.id,
              ownerId: String(data.ownerId),
              closingCode: String(data.closingCode ?? d.id),
              clientId: String(data.clientId),
              clientNameSnapshot: String(data.clientNameSnapshot ?? ''),
              startDate: typeof data.startDate === 'string' && data.startDate ? data.startDate : fallbackRange.startDate,
              endDate: typeof data.endDate === 'string' && data.endDate ? data.endDate : fallbackRange.endDate,
              month,
              year,
              status: (data.status === 'finalized' ? 'finalized' : 'open') as 'open' | 'finalized',
              grossSalesCents: Number(data.grossSalesCents ?? 0),
              additionsCents: Number(data.additionsCents ?? 0),
              exchangesCents: Number(data.exchangesCents ?? 0),
              netTotalCents: Number(data.netTotalCents ?? 0),
              totalSoldQuantity: Number(data.totalSoldQuantity ?? 0),
              totalExchangedQuantity: Number(data.totalExchangedQuantity ?? 0),
              salesSummary: Array.isArray(data.salesSummary) ? data.salesSummary : [],
              exchangesSummary: Array.isArray(data.exchangesSummary) ? data.exchangesSummary : [],
              dailyTransactionsSnapshot: Array.isArray(data.dailyTransactionsSnapshot)
                ? data.dailyTransactionsSnapshot
                : [],
              additionsSnapshot: Array.isArray(data.additionsSnapshot)
                ? data.additionsSnapshot
                : [],
              finalizedAt: data.finalizedAt ? toMillis(data.finalizedAt) : null,
              finalizedByUid: String(data.finalizedByUid ?? ''),
              finalizedByEmail: String(data.finalizedByEmail ?? ''),
              reopenedCount: Number(data.reopenedCount ?? 0),
              createdAt: toMillis(data.createdAt),
              updatedAt: toMillis(data.updatedAt),
            };
          })
          .sort((a, b) => {
            if (b.endDate !== a.endDate) return b.endDate.localeCompare(a.endDate);
            return b.updatedAt - a.updatedAt;
          });
        callbacks.onClosings(items);
      },
      handleErr('monthlyClosings'),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'closingAdjustments'), where('ownerId', '==', uid), limit(1000)),
      (snap) => {
        const items: ClosingAdjustment[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: String(data.ownerId),
              closingId: String(data.closingId),
              clientId: String(data.clientId),
              month: Number(data.month ?? 1),
              year: Number(data.year ?? 2026),
              type: (data.type === 'financial_adjustment'
                ? 'financial_adjustment'
                : 'product_addition') as 'product_addition' | 'financial_adjustment',
              productId: String(data.productId ?? ''),
              productName: String(data.productName ?? ''),
              description: String(data.description ?? ''),
              quantity: Number(data.quantity ?? 1),
              unitPriceCents: Number(data.unitPriceCents ?? 0),
              totalCents: Number(data.totalCents ?? 0),
              createdAt: toMillis(data.createdAt),
              updatedAt: toMillis(data.updatedAt),
            };
          })
          .sort((a, b) => a.createdAt - b.createdAt);
        callbacks.onAdjustments(items);
      },
      handleErr('closingAdjustments'),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'auditLogs'), where('ownerId', '==', uid), limit(120)),
      (snap) => {
        const items: AuditLog[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: String(data.ownerId),
              actorUid: String(data.actorUid ?? ''),
              actorEmail: String(data.actorEmail ?? ''),
              action: String(data.action ?? ''),
              entityType: String(data.entityType ?? ''),
              entityId: String(data.entityId ?? ''),
              summary: String(data.summary ?? ''),
              createdAt: toMillis(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAt - a.createdAt);
        callbacks.onAuditLogs(items);
      },
      handleErr('auditLogs'),
    ),
  );

  return () => {
    for (const u of unsubs) u();
  };
}

// =========================================================================
// CRUD Operations
// =========================================================================

export async function createClientDoc(
  uid: string,
  input: {
    name: string;
    phone: string;
    document: string;
    address: string;
    notes: string;
    status: EntityStatus;
  },
): Promise<string> {
  const name = clampString(input.name, FIELD_LIMITS.clientNameMax);
  if (!name) throw new Error('Informe o nome do cliente.');
  const id = generateSafeId('cli');
  try {
    await setDoc(doc(db, 'clients', id), {
      ownerId: uid,
      name,
      phone: clampString(input.phone, FIELD_LIMITS.phoneMax),
      document: clampString(input.document, FIELD_LIMITS.documentMax),
      address: clampString(input.address, FIELD_LIMITS.addressMax),
      notes: clampString(input.notes, FIELD_LIMITS.clientNotesMax),
      status: input.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `clients/${id}`);
  }
}

export async function updateClientDoc(
  clientId: string,
  input: {
    name: string;
    phone: string;
    document: string;
    address: string;
    notes: string;
    status: EntityStatus;
  },
): Promise<void> {
  const name = clampString(input.name, FIELD_LIMITS.clientNameMax);
  if (!name) throw new Error('Informe o nome do cliente.');
  try {
    await updateDoc(doc(db, 'clients', clientId), {
      name,
      phone: clampString(input.phone, FIELD_LIMITS.phoneMax),
      document: clampString(input.document, FIELD_LIMITS.documentMax),
      address: clampString(input.address, FIELD_LIMITS.addressMax),
      notes: clampString(input.notes, FIELD_LIMITS.clientNotesMax),
      status: input.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `clients/${clientId}`);
  }
}

export async function createProductDoc(
  uid: string,
  input: {
    name: string;
    description: string;
    unit: string;
    status: EntityStatus;
  },
): Promise<string> {
  const name = clampString(input.name, FIELD_LIMITS.productNameMax);
  const unit = clampString(input.unit || 'un', FIELD_LIMITS.unitMax);
  if (!name) throw new Error('Informe o nome do produto.');
  const id = generateSafeId('prd');
  try {
    await setDoc(doc(db, 'products', id), {
      ownerId: uid,
      name,
      description: clampString(input.description, FIELD_LIMITS.productDescriptionMax),
      unit,
      status: input.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `products/${id}`);
  }
}

export async function updateProductDoc(
  productId: string,
  input: {
    name: string;
    description: string;
    unit: string;
    status: EntityStatus;
  },
): Promise<void> {
  const name = clampString(input.name, FIELD_LIMITS.productNameMax);
  const unit = clampString(input.unit || 'un', FIELD_LIMITS.unitMax);
  if (!name) throw new Error('Informe o nome do produto.');
  try {
    await updateDoc(doc(db, 'products', productId), {
      name,
      description: clampString(input.description, FIELD_LIMITS.productDescriptionMax),
      unit,
      status: input.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `products/${productId}`);
  }
}

export async function upsertClientPriceDoc(
  uid: string,
  clientId: string,
  productId: string,
  unitPriceCents: number,
  existsAlready: boolean,
): Promise<void> {
  if (!Number.isInteger(unitPriceCents) || unitPriceCents < 0) {
    throw new Error('O preço unitário deve ser maior ou igual a zero.');
  }
  const priceId = buildClientPriceId(clientId, productId);
  const ref = doc(db, 'clientPrices', priceId);
  try {
    if (existsAlready) {
      await updateDoc(ref, {
        unitPriceCents,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        clientId,
        productId,
        unitPriceCents,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existsAlready ? OperationType.UPDATE : OperationType.CREATE,
      `clientPrices/${priceId}`,
    );
  }
}

export async function deleteClientPriceDoc(priceId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'clientPrices', priceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `clientPrices/${priceId}`);
  }
}

export async function createTransactionDoc(
  uid: string,
  input: {
    clientId: string;
    productId: string;
    productNameSnapshot: string;
    unitSnapshot: string;
    date: string;
    quantity: number;
    unitPriceCents: number;
    type: 'sale' | 'exchange';
    notes: string;
  },
): Promise<string> {
  if (!input.clientId) throw new Error('Selecione um cliente.');
  if (!input.productId) throw new Error('Selecione um produto.');
  const { year, month } = parseDateParts(input.date);
  const totalCents = calculateLineTotalCents(input.quantity, input.unitPriceCents);
  const id = generateSafeId('tx');

  try {
    await setDoc(doc(db, 'transactions', id), {
      ownerId: uid,
      clientId: input.clientId,
      productId: input.productId,
      productNameSnapshot: clampString(input.productNameSnapshot, FIELD_LIMITS.productNameMax),
      unitSnapshot: clampString(input.unitSnapshot || 'un', FIELD_LIMITS.unitMax),
      date: input.date,
      year,
      month,
      quantity: input.quantity,
      unitPriceCents: input.unitPriceCents,
      totalCents,
      type: input.type,
      notes: clampString(input.notes, FIELD_LIMITS.txNotesMax),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `transactions/${id}`);
  }
}

export async function updateTransactionDoc(
  txId: string,
  input: {
    productId: string;
    productNameSnapshot: string;
    unitSnapshot: string;
    date: string;
    quantity: number;
    unitPriceCents: number;
    type: 'sale' | 'exchange';
    notes: string;
  },
): Promise<void> {
  const { year, month } = parseDateParts(input.date);
  const totalCents = calculateLineTotalCents(input.quantity, input.unitPriceCents);

  try {
    await updateDoc(doc(db, 'transactions', txId), {
      productId: input.productId,
      productNameSnapshot: clampString(input.productNameSnapshot, FIELD_LIMITS.productNameMax),
      unitSnapshot: clampString(input.unitSnapshot || 'un', FIELD_LIMITS.unitMax),
      date: input.date,
      year,
      month,
      quantity: input.quantity,
      unitPriceCents: input.unitPriceCents,
      totalCents,
      type: input.type,
      notes: clampString(input.notes, FIELD_LIMITS.txNotesMax),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `transactions/${txId}`);
  }
}

export async function deleteTransactionDoc(txId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'transactions', txId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `transactions/${txId}`);
  }
}

export async function createClosingAdjustmentDoc(
  uid: string,
  input: {
    closingId?: string;
    clientId: string;
    month: number;
    year: number;
    type: 'product_addition' | 'financial_adjustment';
    productId: string;
    productName: string;
    description: string;
    quantity: number;
    unitPriceCents: number;
  },
): Promise<string> {
  const description = clampString(input.description, FIELD_LIMITS.adjustmentDescriptionMax);
  if (!description) throw new Error('Informe a descrição da adição ou ajuste.');
  const totalCents = calculateLineTotalCents(input.quantity, input.unitPriceCents);
  const closingId = input.closingId || buildClosingId(input.clientId, input.year, input.month);
  const id = generateSafeId('adj');

  try {
    await setDoc(doc(db, 'closingAdjustments', id), {
      ownerId: uid,
      closingId,
      clientId: input.clientId,
      month: input.month,
      year: input.year,
      type: input.type,
      productId: input.type === 'product_addition' ? input.productId : '',
      productName:
        input.type === 'product_addition'
          ? clampString(input.productName, FIELD_LIMITS.productNameMax)
          : '',
      description,
      quantity: input.quantity,
      unitPriceCents: input.unitPriceCents,
      totalCents,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `closingAdjustments/${id}`);
  }
}

export async function deleteClosingAdjustmentDoc(adjustmentId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'closingAdjustments', adjustmentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `closingAdjustments/${adjustmentId}`);
  }
}

export async function finalizeMonthlyClosingDoc(params: {
  uid: string;
  actorEmail: string;
  clientName: string;
  consolidated: ConsolidatedClosingData;
  existingClosing: MonthlyClosing | null;
}): Promise<string> {
  const { uid, actorEmail, clientName, consolidated, existingClosing } = params;
  const closingId = consolidated.closingId;
  const ref = doc(db, 'monthlyClosings', closingId);

  try {
    if (existingClosing) {
      await updateDoc(ref, {
        clientNameSnapshot: clampString(clientName, FIELD_LIMITS.clientNameMax),
        status: 'finalized',
        grossSalesCents: consolidated.grossSalesCents,
        additionsCents: consolidated.additionsCents,
        exchangesCents: consolidated.exchangesCents,
        netTotalCents: consolidated.netTotalCents,
        totalSoldQuantity: consolidated.totalSoldQuantity,
        totalExchangedQuantity: consolidated.totalExchangedQuantity,
        salesSummary: consolidated.salesSummary,
        exchangesSummary: consolidated.exchangesSummary,
        dailyTransactionsSnapshot: consolidated.dailyTransactionsSnapshot,
        additionsSnapshot: consolidated.additionsSnapshot,
        finalizedAt: serverTimestamp(),
        finalizedByUid: uid,
        finalizedByEmail: clampString(actorEmail, 254),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        closingCode: buildPeriodClosingCode(
          consolidated.startDate,
          consolidated.endDate,
          consolidated.clientId,
        ),
        clientId: consolidated.clientId,
        clientNameSnapshot: clampString(clientName, FIELD_LIMITS.clientNameMax),
        startDate: consolidated.startDate,
        endDate: consolidated.endDate,
        month: consolidated.month,
        year: consolidated.year,
        status: 'finalized',
        grossSalesCents: consolidated.grossSalesCents,
        additionsCents: consolidated.additionsCents,
        exchangesCents: consolidated.exchangesCents,
        netTotalCents: consolidated.netTotalCents,
        totalSoldQuantity: consolidated.totalSoldQuantity,
        totalExchangedQuantity: consolidated.totalExchangedQuantity,
        salesSummary: consolidated.salesSummary,
        exchangesSummary: consolidated.exchangesSummary,
        dailyTransactionsSnapshot: consolidated.dailyTransactionsSnapshot,
        additionsSnapshot: consolidated.additionsSnapshot,
        finalizedAt: serverTimestamp(),
        finalizedByUid: uid,
        finalizedByEmail: clampString(actorEmail, 254),
        reopenedCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return closingId;
  } catch (error) {
    handleFirestoreError(
      error,
      existingClosing ? OperationType.UPDATE : OperationType.CREATE,
      `monthlyClosings/${closingId}`,
    );
  }
}

export async function reopenMonthlyClosingDoc(closing: MonthlyClosing): Promise<void> {
  const ref = doc(db, 'monthlyClosings', closing.id);
  try {
    await updateDoc(ref, {
      status: 'open',
      finalizedAt: null,
      reopenedCount: closing.reopenedCount + 1,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `monthlyClosings/${closing.id}`);
  }
}

export async function deleteMonthlyClosingDoc(closingId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'monthlyClosings', closingId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `monthlyClosings/${closingId}`);
  }
}

// =========================================================================
// Physical Store (Loja Física) CRUD Operations
// =========================================================================

export async function createStoreProductDoc(
  uid: string,
  input: {
    name: string;
    unit: string;
    unitPriceCents: number;
    status: EntityStatus;
  },
): Promise<string> {
  const name = clampString(input.name, FIELD_LIMITS.productNameMax);
  const unit = clampString(input.unit || 'un', FIELD_LIMITS.unitMax);
  if (!name) throw new Error('Informe o nome do produto da loja física.');
  if (!Number.isInteger(input.unitPriceCents) || input.unitPriceCents < 0) {
    throw new Error('O preço unitário deve ser maior ou igual a zero.');
  }
  const id = generateSafeId('sprd');
  try {
    await setDoc(doc(db, 'storeProducts', id), {
      ownerId: uid,
      name,
      unit,
      unitPriceCents: input.unitPriceCents,
      status: input.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `storeProducts/${id}`);
  }
}

export async function updateStoreProductDoc(
  storeProductId: string,
  input: {
    name: string;
    unit: string;
    unitPriceCents: number;
    status: EntityStatus;
  },
): Promise<void> {
  const name = clampString(input.name, FIELD_LIMITS.productNameMax);
  const unit = clampString(input.unit || 'un', FIELD_LIMITS.unitMax);
  if (!name) throw new Error('Informe o nome do produto da loja física.');
  if (!Number.isInteger(input.unitPriceCents) || input.unitPriceCents < 0) {
    throw new Error('O preço unitário deve ser maior ou igual a zero.');
  }
  try {
    await updateDoc(doc(db, 'storeProducts', storeProductId), {
      name,
      unit,
      unitPriceCents: input.unitPriceCents,
      status: input.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `storeProducts/${storeProductId}`);
  }
}

export async function createStoreDailyEntryDoc(
  uid: string,
  input: {
    storeProductId: string;
    productNameSnapshot: string;
    unitSnapshot: string;
    date: string;
    soldQuantity: number;
    leftoverQuantity: number;
    unitPriceCents: number;
    notes: string;
  },
): Promise<string> {
  if (!input.storeProductId) throw new Error('Selecione um produto da loja física.');
  const { year, month } = parseDateParts(input.date);
  const totalSalesCents = calculateStoreEntryTotalCents(
    input.soldQuantity,
    input.leftoverQuantity,
    input.unitPriceCents,
  );
  const id = generateSafeId('sday');
  try {
    await setDoc(doc(db, 'storeDailyEntries', id), {
      ownerId: uid,
      storeProductId: input.storeProductId,
      productNameSnapshot: clampString(input.productNameSnapshot, FIELD_LIMITS.productNameMax),
      unitSnapshot: clampString(input.unitSnapshot || 'un', FIELD_LIMITS.unitMax),
      date: input.date,
      year,
      month,
      soldQuantity: input.soldQuantity,
      leftoverQuantity: input.leftoverQuantity,
      unitPriceCents: input.unitPriceCents,
      totalSalesCents,
      notes: clampString(input.notes, FIELD_LIMITS.txNotesMax),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `storeDailyEntries/${id}`);
  }
}

export async function updateStoreDailyEntryDoc(
  entryId: string,
  input: {
    storeProductId: string;
    productNameSnapshot: string;
    unitSnapshot: string;
    date: string;
    soldQuantity: number;
    leftoverQuantity: number;
    unitPriceCents: number;
    notes: string;
  },
): Promise<void> {
  const { year, month } = parseDateParts(input.date);
  const totalSalesCents = calculateStoreEntryTotalCents(
    input.soldQuantity,
    input.leftoverQuantity,
    input.unitPriceCents,
  );
  try {
    await updateDoc(doc(db, 'storeDailyEntries', entryId), {
      storeProductId: input.storeProductId,
      productNameSnapshot: clampString(input.productNameSnapshot, FIELD_LIMITS.productNameMax),
      unitSnapshot: clampString(input.unitSnapshot || 'un', FIELD_LIMITS.unitMax),
      date: input.date,
      year,
      month,
      soldQuantity: input.soldQuantity,
      leftoverQuantity: input.leftoverQuantity,
      unitPriceCents: input.unitPriceCents,
      totalSalesCents,
      notes: clampString(input.notes, FIELD_LIMITS.txNotesMax),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `storeDailyEntries/${entryId}`);
  }
}

export async function deleteStoreDailyEntryDoc(entryId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'storeDailyEntries', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `storeDailyEntries/${entryId}`);
  }
}

/**
 * Deletes all operational records (closings, adjustments, transactions, prices,
 * store entries, store products, clients, and products) belonging to the user
 * in a Firestore-rule-safe order (monthlyClosings first so periods are unlocked).
 * Preserves user profile and company settings.
 */
export async function resetOwnerOperationalData(uid: string): Promise<number> {
  const orderedCollections = [
    'monthlyClosings',
    'closingAdjustments',
    'transactions',
    'clientPrices',
    'storeDailyEntries',
    'storeProducts',
    'clients',
    'products',
  ] as const;

  let deletedCount = 0;

  for (const colName of orderedCollections) {
    try {
      const snap = await getDocs(query(collection(db, colName), where('ownerId', '==', uid)));
      const docs = snap.docs;
      for (let i = 0; i < docs.length; i += 20) {
        const chunk = docs.slice(i, i + 20);
        await Promise.all(chunk.map((d) => deleteDoc(d.ref)));
        deletedCount += chunk.length;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, colName);
    }
  }

  return deletedCount;
}
