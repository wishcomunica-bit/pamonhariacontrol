import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  createClientDoc,
  createClosingAdjustmentDoc,
  createProductDoc,
  createStoreDailyEntryDoc,
  createStoreProductDoc,
  createTransactionDoc,
  deleteClientPriceDoc,
  deleteClosingAdjustmentDoc,
  deleteMonthlyClosingDoc,
  deleteStoreDailyEntryDoc,
  deleteTransactionDoc,
  ensureAdminUserAndSettings,
  finalizeMonthlyClosingDoc,
  generateSafeId,
  reopenMonthlyClosingDoc,
  resetOwnerOperationalData,
  subscribeOwnerCollections,
  updateClientDoc,
  updateCompanySettingsDoc,
  updateProductDoc,
  updateStoreDailyEntryDoc,
  updateStoreProductDoc,
  updateTransactionDoc,
  upsertClientPriceDoc,
  writeAuditLog,
} from '../lib/firestoreStore';
import {
  AuditLog,
  Client,
  ClientPrice,
  ClosingAdjustment,
  CompanySettings,
  DEFAULT_COMPANY_NAME,
  EntityStatus,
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
  formatCentsBRL,
  formatClosingPeriodLabel,
  getClosingDateRange,
  parseDateParts,
} from '../utils/finance';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
}

interface AuthSessionUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
}

interface AppContextValue {
  authReady: boolean;
  user: AuthSessionUser | null;
  needsEmailVerification: boolean;
  dataLoading: boolean;
  firestoreError: string | null;
  settings: CompanySettings;
  clients: Client[];
  products: Product[];
  storeProducts: StoreProduct[];
  storeDailyEntries: StoreDailyEntry[];
  clientPrices: ClientPrice[];
  transactions: Transaction[];
  monthlyClosings: MonthlyClosing[];
  closingAdjustments: ClosingAdjustment[];
  auditLogs: AuditLog[];
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  notify: (tone: ToastMessage['tone'], text: string) => void;
  // Auth
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerAdminWithEmail: (name: string, email: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  logout: () => Promise<void>;
  // Settings
  saveCompanySettings: (data: {
    companyName: string;
    cnpj: string;
    address: string;
    pixKey: string;
  }) => Promise<void>;
  // Clients
  saveClient: (
    data: {
      id?: string;
      name: string;
      phone: string;
      document: string;
      address: string;
      notes: string;
      status: EntityStatus;
    },
  ) => Promise<string>;
  // Products
  saveProduct: (
    data: {
      id?: string;
      name: string;
      description: string;
      unit: string;
      status: EntityStatus;
    },
  ) => Promise<string>;
  // Client Prices
  saveClientPrice: (clientId: string, productId: string, unitPriceCents: number) => Promise<void>;
  removeClientPrice: (priceId: string) => Promise<void>;
  // Transactions
  addTransactionsBatch: (
    items: {
      clientId: string;
      productId: string;
      productNameSnapshot: string;
      unitSnapshot: string;
      date: string;
      quantity: number;
      unitPriceCents: number;
      type: 'sale' | 'exchange';
      notes: string;
    }[],
  ) => Promise<void>;
  editTransaction: (
    txId: string,
    data: {
      productId: string;
      productNameSnapshot: string;
      unitSnapshot: string;
      date: string;
      quantity: number;
      unitPriceCents: number;
      type: 'sale' | 'exchange';
      notes: string;
    },
  ) => Promise<void>;
  removeTransaction: (tx: Transaction) => Promise<void>;
  // Adjustments
  addClosingAdjustment: (data: {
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
  }) => Promise<void>;
  removeClosingAdjustment: (adj: ClosingAdjustment) => Promise<void>;
  // Closings
  finalizeClosing: (params: {
    clientName: string;
    consolidated: ConsolidatedClosingData;
    existingClosing: MonthlyClosing | null;
  }) => Promise<void>;
  reopenClosing: (closing: MonthlyClosing) => Promise<void>;
  removeClosing: (closing: MonthlyClosing) => Promise<void>;
  // Physical Store (Loja Física)
  saveStoreProduct: (data: {
    id?: string;
    name: string;
    unit: string;
    unitPriceCents: number;
    status: EntityStatus;
  }) => Promise<string>;
  addStoreDailyEntriesBatch: (
    items: {
      storeProductId: string;
      productNameSnapshot: string;
      unitSnapshot: string;
      date: string;
      soldQuantity: number;
      leftoverQuantity: number;
      unitPriceCents: number;
      notes: string;
    }[],
  ) => Promise<void>;
  editStoreDailyEntry: (
    entryId: string,
    data: {
      storeProductId: string;
      productNameSnapshot: string;
      unitSnapshot: string;
      date: string;
      soldQuantity: number;
      leftoverQuantity: number;
      unitPriceCents: number;
      notes: string;
    },
  ) => Promise<void>;
  removeStoreDailyEntry: (entry: StoreDailyEntry) => Promise<void>;
  resetAllOperationalData: () => Promise<number>;
}

const AppContext = createContext<AppContextValue | null>(null);

const AUTHORIZED_ADMIN_EMAILS = new Set([
  'saboresdaroca17@gmail.com',
  'jacksonkennedyedit@gmail.com',
]);

function isAuthorizedEmail(email?: string | null): boolean {
  if (!email) return false;
  return AUTHORIZED_ADMIN_EMAILS.has(email.trim().toLowerCase());
}

function isAutostartSandbox(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('autostart') === '1';
}

function mapFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-mail ou senha inválidos. Verifique os dados informados.';
    case 'auth/email-already-in-use':
      return 'Este e-mail já está cadastrado como administrador.';
    case 'auth/weak-password':
      return 'A senha deve ter pelo menos 6 caracteres.';
    case 'auth/invalid-email':
      return 'Formato de e-mail inválido.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.';
    case 'auth/admin-restricted-operation':
      return 'Acesso negado. Apenas usuários autorizados pelo administrador podem acessar.';
    case 'auth/user-disabled':
      return 'Esta conta foi desativada pelo administrador.';
    case 'auth/operation-not-allowed':
      return 'Acesso não autorizado ou provedor Google não ativado no Firebase Authentication.';
    case 'auth/popup-closed-by-user':
      return 'A janela de login com Google foi fechada antes da conclusão.';
    case 'auth/unauthorized-domain':
      return 'Domínio não autorizado no Firebase Authentication. Adicione este domínio em Authentication → Settings → Authorized domains.';
    default:
      return error instanceof Error ? error.message : 'Ocorreu um erro ao autenticar.';
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const sandboxMode = useMemo(() => isAutostartSandbox(), []);

  const [authReady, setAuthReady] = useState(sandboxMode);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [user, setUser] = useState<AuthSessionUser | null>(
    sandboxMode
      ? {
          uid: 'sandbox_admin',
          email: 'admin@padronharia.local',
          displayName: 'Administrador',
          emailVerified: true,
        }
      : null,
  );
  const [dataLoading, setDataLoading] = useState(!sandboxMode);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);

  const [settings, setSettings] = useState<CompanySettings>({
    id: sandboxMode ? 'sandbox_admin' : '',
    ownerId: sandboxMode ? 'sandbox_admin' : '',
    companyName: DEFAULT_COMPANY_NAME,
    cnpj: '',
    address: '',
    pixKey: '',
    adminEmail: sandboxMode ? 'admin@padronharia.local' : '',
    currency: 'BRL',
    timezone: 'America/Sao_Paulo',
  });

  const [clients, setClients] = useState<Client[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [storeProducts, setStoreProducts] = useState<StoreProduct[]>([]);
  const [storeDailyEntries, setStoreDailyEntries] = useState<StoreDailyEntry[]>([]);
  const [clientPrices, setClientPrices] = useState<ClientPrice[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [monthlyClosings, setMonthlyClosings] = useState<MonthlyClosing[]>([]);
  const [closingAdjustments, setClosingAdjustments] = useState<ClosingAdjustment[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((tone: ToastMessage['tone'], text: string) => {
    const id = generateSafeId('toast');
    setToasts((prev) => [...prev.slice(-1), { id, tone, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  // Auth listener
  useEffect(() => {
    if (sandboxMode) return;
    const unsub = onAuthStateChanged(auth, (u) => {
      if (u && !isAuthorizedEmail(u.email)) {
        void signOut(auth);
        setFirebaseUser(null);
        setUser(null);
        setDataLoading(false);
        setAuthReady(true);
        return;
      }
      setFirebaseUser(u);
      if (u) {
        setUser({
          uid: u.uid,
          email: u.email ?? '',
          displayName: u.displayName ?? u.email?.split('@')[0] ?? 'Administrador',
          emailVerified: u.emailVerified,
        });
      } else {
        setUser(null);
        setClients([]);
        setProducts([]);
        setStoreProducts([]);
        setStoreDailyEntries([]);
        setClientPrices([]);
        setTransactions([]);
        setMonthlyClosings([]);
        setClosingAdjustments([]);
        setAuditLogs([]);
        setDataLoading(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [sandboxMode]);

  const needsEmailVerification = Boolean(user && !user.emailVerified);

  // Firestore real-time subscriptions strictly gated on verified authenticated user
  useEffect(() => {
    if (sandboxMode) return;
    if (!authReady || !user || !user.emailVerified) {
      setDataLoading(false);
      return;
    }

    let unsub: (() => void) | null = null;
    let cancelled = false;

    const init = async () => {
      setDataLoading(true);
      setFirestoreError(null);
      try {
        const initialSettings = await ensureAdminUserAndSettings({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
        });
        if (cancelled) return;
        setSettings(initialSettings);

        unsub = subscribeOwnerCollections(user.uid, {
          onSettings: setSettings,
          onClients: setClients,
          onProducts: setProducts,
          onStoreProducts: setStoreProducts,
          onStoreDailyEntries: setStoreDailyEntries,
          onClientPrices: setClientPrices,
          onTransactions: setTransactions,
          onClosings: setMonthlyClosings,
          onAdjustments: setClosingAdjustments,
          onAuditLogs: setAuditLogs,
          onError: (err) => {
            setFirestoreError(err.message);
          },
        });
        setDataLoading(false);
      } catch (err) {
        if (!cancelled) {
          setFirestoreError(err instanceof Error ? err.message : String(err));
          setDataLoading(false);
        }
      }
    };

    void init();

    return () => {
      cancelled = true;
      if (unsub) unsub();
    };
  }, [authReady, sandboxMode, user?.uid, user?.emailVerified]);

  // Auth Actions
  const loginWithEmail = useCallback(async (email: string, password: string) => {
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error));
    }
  }, []);

  const registerAdminWithEmail = useCallback(
    async (name: string, email: string, password: string) => {
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (name.trim()) {
          await updateProfile(cred.user, { displayName: name.trim() });
        }
        await sendEmailVerification(cred.user);
      } catch (error) {
        throw new Error(mapFirebaseAuthError(error));
      }
    },
    [],
  );

  const loginWithGoogle = useCallback(async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (!isAuthorizedEmail(cred.user.email)) {
        await signOut(auth);
        throw new Error('Acesso negado. Apenas usuários autorizados pelo administrador podem acessar.');
      }
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('Acesso negado.')) {
        throw error;
      }
      throw new Error(mapFirebaseAuthError(error));
    }
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error));
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!firebaseUser) return;
    try {
      await sendEmailVerification(firebaseUser);
      notify('success', 'E-mail de verificação reenviado. Confira sua caixa de entrada.');
    } catch (error) {
      notify('error', mapFirebaseAuthError(error));
    }
  }, [firebaseUser, notify]);

  const refreshVerificationStatus = useCallback(async (): Promise<boolean> => {
    if (!firebaseUser) return false;
    await firebaseUser.reload();
    await firebaseUser.getIdToken(true);
    const verified = firebaseUser.emailVerified;
    setUser({
      uid: firebaseUser.uid,
      email: firebaseUser.email ?? '',
      displayName: firebaseUser.displayName ?? firebaseUser.email?.split('@')[0] ?? 'Administrador',
      emailVerified: verified,
    });
    return verified;
  }, [firebaseUser]);

  const logout = useCallback(async () => {
    if (sandboxMode) {
      setUser(null);
      return;
    }
    await signOut(auth);
  }, [sandboxMode]);

  const appendSandboxAudit = useCallback(
    (action: string, entityType: string, entityId: string, summary: string) => {
      const log: AuditLog = {
        id: generateSafeId('log'),
        ownerId: user?.uid ?? 'sandbox_admin',
        actorUid: user?.uid ?? 'sandbox_admin',
        actorEmail: user?.email ?? 'admin@padronharia.local',
        action,
        entityType,
        entityId,
        summary,
        createdAt: Date.now(),
      };
      setAuditLogs((prev) => [log, ...prev].slice(0, 120));
    },
    [user],
  );

  const logAction = useCallback(
    async (action: string, entityType: string, entityId: string, summary: string) => {
      if (!user) return;
      if (sandboxMode) {
        appendSandboxAudit(action, entityType, entityId, summary);
        return;
      }
      await writeAuditLog({
        ownerId: user.uid,
        actorUid: user.uid,
        actorEmail: user.email,
        action,
        entityType,
        entityId,
        summary,
      });
    },
    [appendSandboxAudit, sandboxMode, user],
  );

  // Settings
  const saveCompanySettings = useCallback(
    async (data: {
      companyName: string;
      cnpj: string;
      address: string;
      pixKey: string;
    }) => {
      if (!user) throw new Error('Sessão expirada.');
      const companyName = data.companyName.trim();
      const cnpj = data.cnpj.trim();
      const address = data.address.trim();
      const pixKey = data.pixKey.trim();
      if (!companyName) throw new Error('Informe o nome da empresa.');

      if (sandboxMode) {
        setSettings((prev) => ({
          ...prev,
          companyName,
          cnpj,
          address,
          pixKey,
          updatedAt: Date.now(),
        }));
        appendSandboxAudit(
          'UPDATE_SETTINGS',
          'settings',
          user.uid,
          `Dados da empresa "${companyName}" atualizados.`,
        );
        notify('success', 'Informações da empresa salvas com sucesso.');
        return;
      }
      await updateCompanySettingsDoc(user.uid, {
        companyName,
        cnpj,
        address,
        pixKey,
        adminEmail: user.email,
      });
      await logAction(
        'UPDATE_SETTINGS',
        'settings',
        user.uid,
        `Dados da empresa "${companyName}" atualizados.`,
      );
      notify('success', 'Informações da empresa salvas com sucesso.');
    },
    [appendSandboxAudit, logAction, notify, sandboxMode, user],
  );

  // Clients
  const saveClient = useCallback(
    async (data: {
      id?: string;
      name: string;
      phone: string;
      document: string;
      address: string;
      notes: string;
      status: EntityStatus;
    }): Promise<string> => {
      if (!user) throw new Error('Sessão expirada.');
      if (sandboxMode) {
        const now = Date.now();
        if (data.id) {
          setClients((prev) =>
            prev
              .map((c) => (c.id === data.id ? { ...c, ...data, updatedAt: now } : c))
              .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
          );
          appendSandboxAudit('UPDATE_CLIENT', 'client', data.id, `Cliente "${data.name}" atualizado.`);
          notify('success', 'Cadastro do cliente atualizado.');
          return data.id;
        }
        const id = generateSafeId('cli');
        const created: Client = {
          id,
          ownerId: user.uid,
          name: data.name.trim(),
          phone: data.phone.trim(),
          document: data.document.trim(),
          address: data.address.trim(),
          notes: data.notes.trim(),
          status: data.status,
          createdAt: now,
          updatedAt: now,
        };
        setClients((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
        appendSandboxAudit('CREATE_CLIENT', 'client', id, `Cliente "${created.name}" cadastrado.`);
        notify('success', 'Cliente cadastrado com sucesso.');
        return id;
      }

      if (data.id) {
        await updateClientDoc(data.id, data);
        await logAction('UPDATE_CLIENT', 'client', data.id, `Cliente "${data.name}" atualizado.`);
        notify('success', 'Cadastro do cliente atualizado.');
        return data.id;
      }
      const id = await createClientDoc(user.uid, data);
      await logAction('CREATE_CLIENT', 'client', id, `Cliente "${data.name}" cadastrado.`);
      notify('success', 'Cliente cadastrado com sucesso.');
      return id;
    },
    [appendSandboxAudit, logAction, notify, sandboxMode, user],
  );

  // Products
  const saveProduct = useCallback(
    async (data: {
      id?: string;
      name: string;
      description: string;
      unit: string;
      status: EntityStatus;
    }): Promise<string> => {
      if (!user) throw new Error('Sessão expirada.');
      if (sandboxMode) {
        const now = Date.now();
        if (data.id) {
          setProducts((prev) =>
            prev
              .map((p) => (p.id === data.id ? { ...p, ...data, updatedAt: now } : p))
              .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
          );
          appendSandboxAudit('UPDATE_PRODUCT', 'product', data.id, `Produto "${data.name}" atualizado.`);
          notify('success', 'Produto atualizado.');
          return data.id;
        }
        const id = generateSafeId('prd');
        const created: Product = {
          id,
          ownerId: user.uid,
          name: data.name.trim(),
          description: data.description.trim(),
          unit: data.unit.trim() || 'un',
          status: data.status,
          createdAt: now,
          updatedAt: now,
        };
        setProducts((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
        appendSandboxAudit('CREATE_PRODUCT', 'product', id, `Produto "${created.name}" cadastrado.`);
        notify('success', 'Produto cadastrado com sucesso.');
        return id;
      }

      if (data.id) {
        await updateProductDoc(data.id, data);
        await logAction('UPDATE_PRODUCT', 'product', data.id, `Produto "${data.name}" atualizado.`);
        notify('success', 'Produto atualizado.');
        return data.id;
      }
      const id = await createProductDoc(user.uid, data);
      await logAction('CREATE_PRODUCT', 'product', id, `Produto "${data.name}" cadastrado.`);
      notify('success', 'Produto cadastrado com sucesso.');
      return id;
    },
    [appendSandboxAudit, logAction, notify, sandboxMode, user],
  );

  // Client Prices
  const saveClientPrice = useCallback(
    async (clientId: string, productId: string, unitPriceCents: number) => {
      if (!user) throw new Error('Sessão expirada.');
      const priceId = buildClientPriceId(clientId, productId);
      const existing = clientPrices.find((p) => p.id === priceId);

      if (sandboxMode) {
        const now = Date.now();
        if (existing) {
          setClientPrices((prev) =>
            prev.map((p) => (p.id === priceId ? { ...p, unitPriceCents, updatedAt: now } : p)),
          );
        } else {
          setClientPrices((prev) => [
            ...prev,
            {
              id: priceId,
              ownerId: user.uid,
              clientId,
              productId,
              unitPriceCents,
              createdAt: now,
              updatedAt: now,
            },
          ]);
        }
        notify('success', 'Preço atualizado na tabela do cliente.');
        return;
      }

      await upsertClientPriceDoc(user.uid, clientId, productId, unitPriceCents, Boolean(existing));
      await logAction(
        'UPSERT_CLIENT_PRICE',
        'clientPrice',
        priceId,
        `Preço definido em ${formatCentsBRL(unitPriceCents)} (cliente ${clientId}).`,
      );
      notify('success', 'Preço salvo na tabela individual do cliente.');
    },
    [clientPrices, logAction, notify, sandboxMode, user],
  );

  const removeClientPrice = useCallback(
    async (priceId: string) => {
      if (!user) throw new Error('Sessão expirada.');
      if (sandboxMode) {
        setClientPrices((prev) => prev.filter((p) => p.id !== priceId));
        notify('info', 'Preço removido da tabela do cliente.');
        return;
      }
      await deleteClientPriceDoc(priceId);
      notify('info', 'Preço removido da tabela do cliente.');
    },
    [notify, sandboxMode, user],
  );

  // Transactions
  const addTransactionsBatch = useCallback(
    async (
      items: {
        clientId: string;
        productId: string;
        productNameSnapshot: string;
        unitSnapshot: string;
        date: string;
        quantity: number;
        unitPriceCents: number;
        type: 'sale' | 'exchange';
        notes: string;
      }[],
    ) => {
      if (!user) throw new Error('Sessão expirada.');
      if (items.length === 0) throw new Error('Adicione pelo menos um item antes de salvar.');

      if (sandboxMode) {
        const now = Date.now();
        const created: Transaction[] = items.map((item, idx) => {
          const { year, month } = parseDateParts(item.date);
          const totalCents = calculateLineTotalCents(item.quantity, item.unitPriceCents);
          return {
            id: generateSafeId('tx'),
            ownerId: user.uid,
            clientId: item.clientId,
            productId: item.productId,
            productNameSnapshot: item.productNameSnapshot,
            unitSnapshot: item.unitSnapshot,
            date: item.date,
            year,
            month,
            quantity: item.quantity,
            unitPriceCents: item.unitPriceCents,
            totalCents,
            type: item.type,
            notes: item.notes.trim(),
            createdAt: now + idx,
            updatedAt: now + idx,
          };
        });
        setTransactions((prev) =>
          [...created, ...prev].sort((a, b) =>
            a.date !== b.date ? b.date.localeCompare(a.date) : b.createdAt - a.createdAt,
          ),
        );
        notify(
          'success',
          items.length === 1
            ? 'Lançamento registrado com sucesso.'
            : `${items.length} lançamentos registrados com sucesso.`,
        );
        return;
      }

      for (const item of items) {
        await createTransactionDoc(user.uid, item);
      }
      notify(
        'success',
        items.length === 1
          ? 'Lançamento salvo no Firebase.'
          : `${items.length} lançamentos salvos no Firebase.`,
      );
    },
    [notify, sandboxMode, user],
  );

  const editTransaction = useCallback(
    async (
      txId: string,
      data: {
        productId: string;
        productNameSnapshot: string;
        unitSnapshot: string;
        date: string;
        quantity: number;
        unitPriceCents: number;
        type: 'sale' | 'exchange';
        notes: string;
      },
    ) => {
      if (!user) throw new Error('Sessão expirada.');
      const { year, month } = parseDateParts(data.date);
      const totalCents = calculateLineTotalCents(data.quantity, data.unitPriceCents);

      if (sandboxMode) {
        setTransactions((prev) =>
          prev
            .map((t) =>
              t.id === txId
                ? { ...t, ...data, year, month, totalCents, updatedAt: Date.now() }
                : t,
            )
            .sort((a, b) =>
              a.date !== b.date ? b.date.localeCompare(a.date) : b.createdAt - a.createdAt,
            ),
        );
        notify('success', 'Lançamento atualizado.');
        return;
      }

      await updateTransactionDoc(txId, data);
      await logAction(
        'UPDATE_TRANSACTION',
        'transaction',
        txId,
        `Lançamento ${data.type === 'sale' ? 'Venda' : 'Troca'} (${data.productNameSnapshot}) atualizado.`,
      );
      notify('success', 'Lançamento atualizado.');
    },
    [logAction, notify, sandboxMode, user],
  );

  const removeTransaction = useCallback(
    async (tx: Transaction) => {
      if (!user) throw new Error('Sessão expirada.');
      if (sandboxMode) {
        setTransactions((prev) => prev.filter((item) => item.id !== tx.id));
        notify('info', 'Lançamento excluído.');
        return;
      }
      await deleteTransactionDoc(tx.id);
      await logAction(
        'DELETE_TRANSACTION',
        'transaction',
        tx.id,
        `Excluído ${tx.type === 'sale' ? 'venda' : 'troca'} de ${tx.quantity}x ${tx.productNameSnapshot} (${formatCentsBRL(tx.totalCents)}).`,
      );
      notify('info', 'Lançamento excluído.');
    },
    [logAction, notify, sandboxMode, user],
  );

  // Closing Adjustments
  const addClosingAdjustment = useCallback(
    async (data: {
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
    }) => {
      if (!user) throw new Error('Sessão expirada.');
      const totalCents = calculateLineTotalCents(data.quantity, data.unitPriceCents);
      const closingId = data.closingId || buildClosingId(data.clientId, data.year, data.month);

      if (sandboxMode) {
        const now = Date.now();
        const created: ClosingAdjustment = {
          id: generateSafeId('adj'),
          ownerId: user.uid,
          closingId,
          clientId: data.clientId,
          month: data.month,
          year: data.year,
          type: data.type,
          productId: data.type === 'product_addition' ? data.productId : '',
          productName: data.type === 'product_addition' ? data.productName : '',
          description: data.description.trim(),
          quantity: data.quantity,
          unitPriceCents: data.unitPriceCents,
          totalCents,
          createdAt: now,
          updatedAt: now,
        };
        setClosingAdjustments((prev) => [...prev, created]);
        notify('success', 'Adição incluída no fechamento.');
        return;
      }

      const id = await createClosingAdjustmentDoc(user.uid, { ...data, closingId });
      await logAction(
        'CREATE_ADJUSTMENT',
        'closingAdjustment',
        id,
        `Adição no fechamento: ${data.description} (${formatCentsBRL(totalCents)}).`,
      );
      notify('success', 'Adição salva no fechamento.');
    },
    [logAction, notify, sandboxMode, user],
  );

  const removeClosingAdjustment = useCallback(
    async (adj: ClosingAdjustment) => {
      if (!user) throw new Error('Sessão expirada.');
      if (sandboxMode) {
        setClosingAdjustments((prev) => prev.filter((item) => item.id !== adj.id));
        notify('info', 'Adição removida do fechamento.');
        return;
      }
      await deleteClosingAdjustmentDoc(adj.id);
      await logAction(
        'DELETE_ADJUSTMENT',
        'closingAdjustment',
        adj.id,
        `Removida adição "${adj.description}" (${formatCentsBRL(adj.totalCents)}).`,
      );
      notify('info', 'Adição removida do fechamento.');
    },
    [logAction, notify, sandboxMode, user],
  );

  // Closings (Period or Full Month)
  const finalizeClosing = useCallback(
    async (params: {
      clientName: string;
      consolidated: ConsolidatedClosingData;
      existingClosing: MonthlyClosing | null;
    }) => {
      if (!user) throw new Error('Sessão expirada.');
      const { clientName, consolidated, existingClosing } = params;
      const closingId = consolidated.closingId;
      const periodLabel = formatClosingPeriodLabel(consolidated.startDate, consolidated.endDate);

      if (sandboxMode) {
        const now = Date.now();
        const next: MonthlyClosing = {
          id: closingId,
          ownerId: user.uid,
          closingCode:
            existingClosing?.closingCode ??
            buildPeriodClosingCode(consolidated.startDate, consolidated.endDate, consolidated.clientId),
          clientId: consolidated.clientId,
          clientNameSnapshot: clientName,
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
          finalizedAt: now,
          finalizedByUid: user.uid,
          finalizedByEmail: user.email,
          reopenedCount: existingClosing?.reopenedCount ?? 0,
          createdAt: existingClosing?.createdAt ?? now,
          updatedAt: now,
        };
        setMonthlyClosings((prev) => {
          const rest = prev.filter((c) => c.id !== closingId);
          return [next, ...rest].sort((a, b) => {
            if (b.endDate !== a.endDate) return b.endDate.localeCompare(a.endDate);
            return b.updatedAt - a.updatedAt;
          });
        });
        appendSandboxAudit(
          'FINALIZE_CLOSING',
          'monthlyClosing',
          closingId,
          `Fechamento finalizado para ${clientName} (${periodLabel}) — Líquido ${formatCentsBRL(consolidated.netTotalCents)}.`,
        );
        notify('success', 'Fechamento finalizado e bloqueado com sucesso.');
        return;
      }

      await finalizeMonthlyClosingDoc({
        uid: user.uid,
        actorEmail: user.email,
        clientName,
        consolidated,
        existingClosing,
      });
      await logAction(
        'FINALIZE_CLOSING',
        'monthlyClosing',
        closingId,
        `Fechamento finalizado para ${clientName} (${periodLabel}) — Líquido ${formatCentsBRL(consolidated.netTotalCents)}.`,
      );
      notify('success', 'Fechamento finalizado e salvo no Firebase.');
    },
    [appendSandboxAudit, logAction, notify, sandboxMode, user],
  );

  const reopenClosing = useCallback(
    async (closing: MonthlyClosing) => {
      if (!user) throw new Error('Sessão expirada.');
      const range = getClosingDateRange(closing);
      const periodLabel = formatClosingPeriodLabel(range.startDate, range.endDate);

      if (sandboxMode) {
        setMonthlyClosings((prev) =>
          prev.map((c) =>
            c.id === closing.id
              ? {
                  ...c,
                  status: 'open',
                  finalizedAt: null,
                  reopenedCount: c.reopenedCount + 1,
                  updatedAt: Date.now(),
                }
              : c,
          ),
        );
        appendSandboxAudit(
          'REOPEN_CLOSING',
          'monthlyClosing',
          closing.id,
          `Fechamento reaberto para ${closing.clientNameSnapshot} (${periodLabel}).`,
        );
        notify('info', 'Fechamento reaberto para ajustes.');
        return;
      }
      await reopenMonthlyClosingDoc(closing);
      await logAction(
        'REOPEN_CLOSING',
        'monthlyClosing',
        closing.id,
        `Fechamento reaberto para ${closing.clientNameSnapshot} (${periodLabel}).`,
      );
      notify('info', 'Fechamento reaberto e ação registrada no histórico.');
    },
    [appendSandboxAudit, logAction, notify, sandboxMode, user],
  );

  const removeClosing = useCallback(
    async (closing: MonthlyClosing) => {
      if (!user) throw new Error('Sessão expirada.');
      const range = getClosingDateRange(closing);
      const periodLabel = formatClosingPeriodLabel(range.startDate, range.endDate);

      if (sandboxMode) {
        setMonthlyClosings((prev) => prev.filter((c) => c.id !== closing.id));
        appendSandboxAudit(
          'DELETE_CLOSING',
          'monthlyClosing',
          closing.id,
          `Fechamento ${closing.closingCode} excluído.`,
        );
        notify('info', 'Fechamento excluído do histórico.');
        return;
      }
      await deleteMonthlyClosingDoc(closing.id);
      await logAction(
        'DELETE_CLOSING',
        'monthlyClosing',
        closing.id,
        `Fechamento ${closing.closingCode} de ${closing.clientNameSnapshot} (${periodLabel}) excluído.`,
      );
      notify('info', 'Fechamento excluído.');
    },
    [appendSandboxAudit, logAction, notify, sandboxMode, user],
  );

  // Physical Store (Loja Física)
  const saveStoreProduct = useCallback(
    async (data: {
      id?: string;
      name: string;
      unit: string;
      unitPriceCents: number;
      status: EntityStatus;
    }): Promise<string> => {
      if (!user) throw new Error('Sessão expirada.');
      if (sandboxMode) {
        const now = Date.now();
        if (data.id) {
          setStoreProducts((prev) =>
            prev
              .map((p) =>
                p.id === data.id
                  ? {
                      ...p,
                      name: data.name.trim(),
                      unit: data.unit.trim() || 'un',
                      unitPriceCents: data.unitPriceCents,
                      status: data.status,
                      updatedAt: now,
                    }
                  : p,
              )
              .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
          );
          appendSandboxAudit(
            'UPDATE_STORE_PRODUCT',
            'storeProduct',
            data.id,
            `Produto da loja física "${data.name}" atualizado.`,
          );
          notify('success', 'Produto da loja física atualizado.');
          return data.id;
        }
        const id = generateSafeId('sprd');
        const created: StoreProduct = {
          id,
          ownerId: user.uid,
          name: data.name.trim(),
          unit: data.unit.trim() || 'un',
          unitPriceCents: data.unitPriceCents,
          status: data.status,
          createdAt: now,
          updatedAt: now,
        };
        setStoreProducts((prev) =>
          [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
        );
        appendSandboxAudit(
          'CREATE_STORE_PRODUCT',
          'storeProduct',
          id,
          `Produto da loja física "${created.name}" cadastrado.`,
        );
        notify('success', 'Produto cadastrado na loja física.');
        return id;
      }

      if (data.id) {
        await updateStoreProductDoc(data.id, data);
        await logAction(
          'UPDATE_STORE_PRODUCT',
          'storeProduct',
          data.id,
          `Produto da loja física "${data.name}" atualizado.`,
        );
        notify('success', 'Produto da loja física atualizado.');
        return data.id;
      }
      const id = await createStoreProductDoc(user.uid, data);
      await logAction(
        'CREATE_STORE_PRODUCT',
        'storeProduct',
        id,
        `Produto da loja física "${data.name}" cadastrado.`,
      );
      notify('success', 'Produto cadastrado na loja física.');
      return id;
    },
    [appendSandboxAudit, logAction, notify, sandboxMode, user],
  );

  const addStoreDailyEntriesBatch = useCallback(
    async (
      items: {
        storeProductId: string;
        productNameSnapshot: string;
        unitSnapshot: string;
        date: string;
        soldQuantity: number;
        leftoverQuantity: number;
        unitPriceCents: number;
        notes: string;
      }[],
    ) => {
      if (!user) throw new Error('Sessão expirada.');
      if (items.length === 0) throw new Error('Adicione pelo menos um produto antes de salvar.');

      if (sandboxMode) {
        const now = Date.now();
        const created: StoreDailyEntry[] = items.map((item, idx) => {
          const { year, month } = parseDateParts(item.date);
          const totalSalesCents = calculateStoreEntryTotalCents(
            item.soldQuantity,
            item.leftoverQuantity,
            item.unitPriceCents,
          );
          return {
            id: generateSafeId('sday'),
            ownerId: user.uid,
            storeProductId: item.storeProductId,
            productNameSnapshot: item.productNameSnapshot,
            unitSnapshot: item.unitSnapshot,
            date: item.date,
            year,
            month,
            soldQuantity: item.soldQuantity,
            leftoverQuantity: item.leftoverQuantity,
            unitPriceCents: item.unitPriceCents,
            totalSalesCents,
            notes: item.notes.trim(),
            createdAt: now + idx,
            updatedAt: now + idx,
          };
        });
        setStoreDailyEntries((prev) =>
          [...created, ...prev].sort((a, b) =>
            a.date !== b.date ? b.date.localeCompare(a.date) : b.createdAt - a.createdAt,
          ),
        );
        notify(
          'success',
          items.length === 1
            ? 'Lançamento da loja física registrado.'
            : `${items.length} lançamentos da loja física registrados.`,
        );
        return;
      }

      for (const item of items) {
        await createStoreDailyEntryDoc(user.uid, item);
      }
      notify(
        'success',
        items.length === 1
          ? 'Lançamento da loja física salvo no Firebase.'
          : `${items.length} lançamentos da loja física salvos no Firebase.`,
      );
    },
    [notify, sandboxMode, user],
  );

  const editStoreDailyEntry = useCallback(
    async (
      entryId: string,
      data: {
        storeProductId: string;
        productNameSnapshot: string;
        unitSnapshot: string;
        date: string;
        soldQuantity: number;
        leftoverQuantity: number;
        unitPriceCents: number;
        notes: string;
      },
    ) => {
      if (!user) throw new Error('Sessão expirada.');
      const { year, month } = parseDateParts(data.date);
      const totalSalesCents = calculateStoreEntryTotalCents(
        data.soldQuantity,
        data.leftoverQuantity,
        data.unitPriceCents,
      );

      if (sandboxMode) {
        setStoreDailyEntries((prev) =>
          prev
            .map((e) =>
              e.id === entryId
                ? { ...e, ...data, year, month, totalSalesCents, updatedAt: Date.now() }
                : e,
            )
            .sort((a, b) =>
              a.date !== b.date ? b.date.localeCompare(a.date) : b.createdAt - a.createdAt,
            ),
        );
        notify('success', 'Lançamento da loja física atualizado.');
        return;
      }

      await updateStoreDailyEntryDoc(entryId, data);
      await logAction(
        'UPDATE_STORE_ENTRY',
        'storeDailyEntry',
        entryId,
        `Lançamento da loja física (${data.productNameSnapshot}) atualizado.`,
      );
      notify('success', 'Lançamento da loja física atualizado.');
    },
    [logAction, notify, sandboxMode, user],
  );

  const removeStoreDailyEntry = useCallback(
    async (entry: StoreDailyEntry) => {
      if (!user) throw new Error('Sessão expirada.');
      if (sandboxMode) {
        setStoreDailyEntries((prev) => prev.filter((item) => item.id !== entry.id));
        notify('info', 'Lançamento da loja física excluído.');
        return;
      }
      await deleteStoreDailyEntryDoc(entry.id);
      await logAction(
        'DELETE_STORE_ENTRY',
        'storeDailyEntry',
        entry.id,
        `Excluído lançamento da loja física: ${entry.productNameSnapshot} (${entry.soldQuantity} vendidos, ${entry.leftoverQuantity} sobras).`,
      );
      notify('info', 'Lançamento da loja física excluído.');
    },
    [logAction, notify, sandboxMode, user],
  );

  const resetAllOperationalData = useCallback(async (): Promise<number> => {
    if (!user) throw new Error('Sessão expirada.');
    if (sandboxMode) {
      const count =
        monthlyClosings.length +
        closingAdjustments.length +
        transactions.length +
        clientPrices.length +
        storeDailyEntries.length +
        storeProducts.length +
        clients.length +
        products.length;
      setMonthlyClosings([]);
      setClosingAdjustments([]);
      setTransactions([]);
      setClientPrices([]);
      setStoreDailyEntries([]);
      setStoreProducts([]);
      setClients([]);
      setProducts([]);
      appendSandboxAudit(
        'RESET_ALL_DATA',
        'system',
        user.uid,
        `Base operacional zerada (${count} registros removidos).`,
      );
      notify('success', 'Todos os dados de clientes, produtos e lançamentos foram zerados.');
      return count;
    }

    const deletedCount = await resetOwnerOperationalData(user.uid);
    await logAction(
      'RESET_ALL_DATA',
      'system',
      user.uid,
      `Base operacional zerada (${deletedCount} registros removidos).`,
    );
    notify('success', 'Plataforma zerada com sucesso. Você pode iniciar os novos cadastros.');
    return deletedCount;
  }, [
    appendSandboxAudit,
    clientPrices.length,
    clients.length,
    closingAdjustments.length,
    logAction,
    monthlyClosings.length,
    notify,
    products.length,
    sandboxMode,
    storeDailyEntries.length,
    storeProducts.length,
    transactions.length,
    user,
  ]);

  const value: AppContextValue = {
    authReady,
    user,
    needsEmailVerification,
    dataLoading,
    firestoreError,
    settings,
    clients,
    products,
    storeProducts,
    storeDailyEntries,
    clientPrices,
    transactions,
    monthlyClosings,
    closingAdjustments,
    auditLogs,
    toasts,
    dismissToast,
    notify,
    loginWithEmail,
    registerAdminWithEmail,
    loginWithGoogle,
    sendPasswordReset,
    resendVerificationEmail,
    refreshVerificationStatus,
    logout,
    saveCompanySettings,
    saveClient,
    saveProduct,
    saveClientPrice,
    removeClientPrice,
    addTransactionsBatch,
    editTransaction,
    removeTransaction,
    addClosingAdjustment,
    removeClosingAdjustment,
    finalizeClosing,
    reopenClosing,
    removeClosing,
    saveStoreProduct,
    addStoreDailyEntriesBatch,
    editStoreDailyEntry,
    removeStoreDailyEntry,
    resetAllOperationalData,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp deve ser utilizado dentro de AppProvider.');
  return ctx;
}
