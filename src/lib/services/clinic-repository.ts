import {
  AccountInputSchema,
  AdditionalFeeInputSchema,
  AdminInputSchema,
  BhpInputSchema,
  ChangePasswordSchema,
  CreateBookingInputSchema,
  DoctorInputSchema,
  DoctorScheduleInputSchema,
  FinalizeTransactionInputSchema,
  LoginSchema,
  MenuOrderSchema,
  NurseInputSchema,
  PatientInputSchema,
  ProductCategoryInputSchema,
  ProductInputSchema,
  StaffFeePayoutInputSchema,
  StaffFeeRuleInputSchema,
  SuperuserResetPasswordSchema,
  ThemeConfigSchema,
  TreatmentCategoryInputSchema,
  TreatmentInputSchema,
  type AccountInput,
  type AdditionalFeeInput,
  type AdditionalFeeType,
  type AdminDetail,
  type AdminInput,
  type Appointment,
  type AppointmentStatus,
  type AuditLogEntry,
  type AvailableSlot,
  type BhpInput,
  type BhpItem,
  type CashflowLedgerEntry,
  type ChangePasswordInput,
  type CommissionBasis,
  type CommissionScope,
  type CreateBookingInput,
  type DoctorDetail,
  type DoctorInput,
  type DoctorSchedule,
  type DoctorScheduleInput,
  type FinalizeTransactionInput,
  type MenuKey,
  type NurseDetail,
  type NurseInput,
  type PatientDetail,
  type PatientInput,
  type PerformerRole,
  type Product,
  type ProductCategory,
  type ProductCategoryInput,
  type ProductInput,
  type RbacPermission,
  type SalaryScheme,
  type StaffFeePayout,
  type StaffFeePayoutInput,
  type StaffFeeRole,
  type StaffFeeRule,
  type StaffFeeRuleInput,
  type SuperuserResetPasswordInput,
  type ThemeConfig,
  type TransactionRecord,
  type Treatment,
  type TreatmentCategoryItem,
  type TreatmentCategoryInput,
  type TreatmentInput,
  type UserProfile,
  type UserRole,
} from '@/lib/schemas';
import { createBrowserSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/client';
import {
  calculateCashChange,
  calculateTransactionTotals,
  mulMoney,
  subMoney,
  sumMoney,
} from '@/lib/utils/currency';
import { generateTimeSlots } from '@/lib/utils/date';
import {
  generateBookingCode,
  generateInvoiceNumber,
  generateMrNumber,
  generateSlipNumber,
} from '@/lib/utils/invoice';
import type {
  AppointmentEnriched,
  ClinicDatabaseState,
  ClinicSessionState,
} from '@/types/database';
import { createDemoSeedState } from './demo-seed';

const STORAGE_KEY = 'blossome_clinic_db_v2';
const SESSION_KEY = 'blossome_clinic_session_user_v2';
const CHANNEL_NAME = 'blossome_clinic_realtime';
const DEFAULT_THEME: ThemeConfig = { mode: 'light', accent: 'champagne' };

/** Ensures strict separation between monthly net salary and percentage commission schemes. */
function enforceStaffFeeSchemeConstraints<
  T extends {
    salary_scheme: SalaryScheme;
    base_monthly_salary: number;
    allowance_amount: number;
    treatment_commission_pct: number;
    product_commission_pct: number;
  },
>(rule: T): T {
  const isMonthlyNet = rule.salary_scheme === 'monthly_net';
  return {
    ...rule,
    base_monthly_salary: isMonthlyNet ? rule.base_monthly_salary : 0,
    allowance_amount: isMonthlyNet ? rule.allowance_amount : 0,
    treatment_commission_pct: isMonthlyNet ? 0 : rule.treatment_commission_pct,
    product_commission_pct: isMonthlyNet ? 0 : rule.product_commission_pct,
  };
}

/** Resolves performer role/id/name for a transaction line item from explicit attribution or tx header fallback. */
function resolveItemPerformer(
  item: {
    item_type: 'treatment' | 'product';
    performer_role?: PerformerRole | null;
    performer_id?: string | null;
    performer_name?: string | null;
  },
  header: {
    doctor_id: string | null;
    nurse_id: string | null;
    handled_by_admin_id: string | null;
  },
  nameMaps: {
    doctors: Map<string, string>;
    nurses: Map<string, string>;
    admins: Map<string, string>;
  },
): {
  performer_role: PerformerRole | null;
  performer_id: string | null;
  performer_name: string | null;
} {
  const lookupName = (role: PerformerRole, id: string): string | null =>
    role === 'doctor'
      ? (nameMaps.doctors.get(id) ?? null)
      : role === 'nurse'
        ? (nameMaps.nurses.get(id) ?? null)
        : (nameMaps.admins.get(id) ?? null);

  if (item.performer_role && item.performer_id) {
    return {
      performer_role: item.performer_role,
      performer_id: item.performer_id,
      performer_name: item.performer_name ?? lookupName(item.performer_role, item.performer_id),
    };
  }

  if (item.item_type === 'treatment') {
    if (header.doctor_id) {
      return {
        performer_role: 'doctor',
        performer_id: header.doctor_id,
        performer_name: nameMaps.doctors.get(header.doctor_id) ?? null,
      };
    }
    if (header.nurse_id) {
      return {
        performer_role: 'nurse',
        performer_id: header.nurse_id,
        performer_name: nameMaps.nurses.get(header.nurse_id) ?? null,
      };
    }
  } else {
    if (header.handled_by_admin_id) {
      return {
        performer_role: 'admin',
        performer_id: header.handled_by_admin_id,
        performer_name: nameMaps.admins.get(header.handled_by_admin_id) ?? null,
      };
    }
    if (header.doctor_id) {
      return {
        performer_role: 'doctor',
        performer_id: header.doctor_id,
        performer_name: nameMaps.doctors.get(header.doctor_id) ?? null,
      };
    }
    if (header.nurse_id) {
      return {
        performer_role: 'nurse',
        performer_id: header.nurse_id,
        performer_name: nameMaps.nurses.get(header.nurse_id) ?? null,
      };
    }
  }

  return {
    performer_role: null,
    performer_id: null,
    performer_name: null,
  };
}
const DEFAULT_MENU: MenuKey[] = [
  'dashboard',
  'appointment',
  'transaction',
  'staff_fees',
  'reports',
  'master',
  'users',
  'settings',
];

export type ClinicTableEvent =
  | 'doctor_schedules'
  | 'appointments'
  | 'transactions'
  | 'cashflow_ledger'
  | 'staff_fees'
  | 'products'
  | 'bhp_items'
  | 'master'
  | 'settings';

type Listener = (table: ClinicTableEvent) => void;
const listeners = new Set<Listener>();
const cacheInvalidators = new Set<() => void>();

let broadcastChannel: BroadcastChannel | null = null;
let storageListenerAttached = false;

function invalidateAllCaches(): void {
  cacheInvalidators.forEach((fn) => fn());
}

function getChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined') return null;

  if (!storageListenerAttached) {
    storageListenerAttached = true;
    window.addEventListener('storage', (evt) => {
      if (evt.key === STORAGE_KEY) {
        invalidateAllCaches();
        listeners.forEach((cb) => cb('master'));
      }
    });
  }

  if (typeof BroadcastChannel === 'undefined') return null;

  if (!broadcastChannel) {
    broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
    broadcastChannel.onmessage = (
      evt: MessageEvent<{ table?: ClinicTableEvent; tables?: ClinicTableEvent[] }>,
    ) => {
      const list = evt.data?.tables ?? (evt.data?.table ? [evt.data.table] : []);
      if (list.length === 0) return;
      invalidateAllCaches();
      for (const tbl of list) {
        listeners.forEach((cb) => cb(tbl));
      }
    };
  }
  return broadcastChannel;
}

export function subscribeDemoRealtime(callback: Listener): () => void {
  listeners.add(callback);
  getChannel();
  return () => {
    listeners.delete(callback);
  };
}

function emitDemoChange(tables: ClinicTableEvent | readonly ClinicTableEvent[]): void {
  const list = Array.isArray(tables) ? tables : [tables];
  for (const tbl of list) {
    listeners.forEach((cb) => cb(tbl));
  }
  try {
    getChannel()?.postMessage({ tables: list });
  } catch {
    // Ignore broadcast failures in restricted contexts
  }
}

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export interface ClinicRepository {
  getMode(): 'supabase' | 'demo';
  getCurrentSession(): Promise<ClinicSessionState>;
  login(email: string, password: string): Promise<ClinicSessionState>;
  logout(): Promise<void>;
  resetDemoData(): Promise<void>;
  listVisibleUsers(requesterRole: UserRole): Promise<UserProfile[]>;
  saveUserAccount(requesterRole: UserRole, input: AccountInput, id?: string): Promise<UserProfile>;
  deleteUserAccount(
    requesterRole: UserRole,
    id: string,
    currentUserId?: string,
  ): Promise<void>;
  updateThemeConfig(userId: string, config: ThemeConfig): Promise<UserProfile>;
  updateMenuOrder(userId: string, order: MenuKey[]): Promise<UserProfile>;
  changeOwnPassword(userId: string, input: ChangePasswordInput): Promise<void>;
  superuserResetPassword(requesterRole: UserRole, input: SuperuserResetPasswordInput): Promise<void>;
  updateOwnPatientProfile(
    userId: string,
    patch: Pick<PatientInput, 'full_name' | 'phone' | 'address' | 'allergies' | 'skin_type'>,
  ): Promise<PatientDetail>;

  // RBAC
  listRbacPermissions(): Promise<RbacPermission[]>;
  updateRbacPermission(requesterRole: UserRole, permission: RbacPermission): Promise<RbacPermission>;

  // Master Data
  listDoctors(): Promise<DoctorDetail[]>;
  saveDoctor(input: DoctorInput, id?: string): Promise<DoctorDetail>;
  deleteDoctor(id: string): Promise<void>;

  listAdmins(requesterRole: UserRole): Promise<AdminDetail[]>;
  saveAdmin(input: AdminInput, id?: string): Promise<AdminDetail>;
  deleteAdmin(id: string): Promise<void>;

  listNurses(): Promise<NurseDetail[]>;
  saveNurse(input: NurseInput, id?: string): Promise<NurseDetail>;
  deleteNurse(id: string): Promise<void>;

  listPatients(): Promise<PatientDetail[]>;
  savePatient(input: PatientInput, id?: string): Promise<PatientDetail>;
  deletePatient(id: string): Promise<void>;

  listTreatmentCategories(): Promise<TreatmentCategoryItem[]>;
  saveTreatmentCategory(
    input: TreatmentCategoryInput,
    id?: string,
  ): Promise<TreatmentCategoryItem>;
  deleteTreatmentCategory(id: string): Promise<void>;

  listTreatments(): Promise<Treatment[]>;
  saveTreatment(input: TreatmentInput, id?: string): Promise<Treatment>;
  deleteTreatment(id: string): Promise<void>;

  listProductCategories(): Promise<ProductCategory[]>;
  saveProductCategory(input: ProductCategoryInput, id?: string): Promise<ProductCategory>;
  deleteProductCategory(id: string): Promise<void>;

  listProducts(): Promise<Product[]>;
  saveProduct(input: ProductInput, id?: string): Promise<Product>;
  deleteProduct(id: string): Promise<void>;

  listBhpItems(): Promise<BhpItem[]>;
  saveBhpItem(input: BhpInput, id?: string): Promise<BhpItem>;
  deleteBhpItem(id: string): Promise<void>;

  listAdditionalFeeTypes(): Promise<AdditionalFeeType[]>;
  saveAdditionalFeeType(
    requesterRole: UserRole,
    input: AdditionalFeeInput,
    id?: string,
  ): Promise<AdditionalFeeType>;
  deleteAdditionalFeeType(requesterRole: UserRole, id: string): Promise<void>;

  // Schedules & Appointments
  listDoctorSchedules(): Promise<DoctorSchedule[]>;
  saveDoctorSchedule(input: DoctorScheduleInput, id?: string): Promise<DoctorSchedule>;
  toggleScheduleStatus(id: string, status: 'available' | 'closed'): Promise<DoctorSchedule>;
  deleteDoctorSchedule(id: string): Promise<void>;
  getAvailableDoctorSlots(doctorId: string, date: string): Promise<AvailableSlot[]>;
  listAppointmentsForRole(session: ClinicSessionState): Promise<AppointmentEnriched[]>;
  createBookingAtomic(session: ClinicSessionState, input: CreateBookingInput): Promise<Appointment>;
  updateAppointmentStatus(
    session: ClinicSessionState,
    appointmentId: string,
    status: AppointmentStatus,
  ): Promise<Appointment>;

  // Transactions, Cashflow & Audit
  listTransactionsForRole(session: ClinicSessionState): Promise<TransactionRecord[]>;
  finalizeTransactionAtomic(
    session: ClinicSessionState,
    input: FinalizeTransactionInput,
  ): Promise<TransactionRecord>;
  cancelTransaction(session: ClinicSessionState, transactionId: string): Promise<TransactionRecord>;
  listCashflowLedger(): Promise<CashflowLedgerEntry[]>;
  listAuditLogs(requesterRole: UserRole): Promise<AuditLogEntry[]>;

  // Staff Fee & Payroll
  listStaffFeeRules(): Promise<StaffFeeRule[]>;
  saveStaffFeeRule(
    requesterRole: UserRole,
    input: StaffFeeRuleInput,
    id?: string,
  ): Promise<StaffFeeRule>;
  deleteStaffFeeRule(requesterRole: UserRole, id: string): Promise<void>;
  applyRoleFeeDefaults(
    requesterRole: UserRole,
    params: {
      staffRole: StaffFeeRole;
      salaryScheme?: SalaryScheme;
      baseMonthlySalary?: number;
      treatmentPct: number;
      productPct: number;
      commissionBasis?: CommissionBasis;
      commissionScope?: CommissionScope;
      applyPpn?: boolean;
      ppnPct?: number;
      applyPph?: boolean;
      pphPct?: number;
    },
  ): Promise<StaffFeeRule[]>;

  listStaffFeePayouts(): Promise<StaffFeePayout[]>;
  saveStaffFeePayout(
    requesterRole: UserRole,
    actorUserId: string | null,
    input: StaffFeePayoutInput,
  ): Promise<StaffFeePayout>;
  markStaffFeePayoutPaid(
    requesterRole: UserRole,
    payoutId: string,
    actorUserId: string | null,
  ): Promise<StaffFeePayout>;
  deleteStaffFeePayout(requesterRole: UserRole, payoutId: string): Promise<void>;
}

/**
 * Local Demo Repository backed by an in-memory cache synced with localStorage.
 * Enforces identical invariants, atomic operations, RLS isolation, and audit logs as PostgreSQL.
 */
export class LocalDemoClinicRepository implements ClinicRepository {
  private memoryState: ClinicDatabaseState | null = null;
  private memorySessionUserId: string | null = null;

  constructor(initialState?: ClinicDatabaseState) {
    if (initialState) {
      this.memoryState = initialState;
    }
    if (typeof window !== 'undefined') {
      cacheInvalidators.add(() => {
        this.memoryState = null;
      });
    }
  }

  getMode(): 'supabase' | 'demo' {
    return 'demo';
  }

  private normalizeDemoState(raw: ClinicDatabaseState): ClinicDatabaseState {
    const seed = createDemoSeedState();
    const seedAddressMap = new Map(seed.profiles.map((p) => [p.id, p.address]));
    const seedTreatmentCost = new Map(seed.treatments.map((t) => [t.id, t.cost_price]));
    const seedProductCost = new Map(seed.products.map((p) => [p.id, p.cost_price]));
    const seedBhpSell = new Map(seed.bhp_items.map((b) => [b.id, b.sell_price]));
    const seedFeeCost = new Map(seed.additional_fee_types.map((f) => [f.id, f.cost_price]));
    const staffNameMaps = {
      doctors: new Map((raw.doctors ?? []).map((d) => [d.id, d.full_name])),
      nurses: new Map((raw.nurses ?? []).map((n) => [n.id, n.full_name])),
      admins: new Map((raw.admins ?? []).map((a) => [a.id, a.full_name])),
    };

    if (!Array.isArray(raw.treatment_categories) || raw.treatment_categories.length === 0) {
      raw.treatment_categories = seed.treatment_categories;
    }
    if (!Array.isArray(raw.nurses)) {
      raw.nurses = seed.nurses;
    }
    if (!Array.isArray(raw.staff_fee_rules)) {
      raw.staff_fee_rules = seed.staff_fee_rules;
    }
    if (!Array.isArray(raw.staff_fee_payouts)) {
      raw.staff_fee_payouts = seed.staff_fee_payouts;
    }

    raw.treatments = raw.treatments.map((t) => ({
      ...t,
      cost_price: typeof t.cost_price === 'number' ? t.cost_price : (seedTreatmentCost.get(t.id) ?? 0),
    }));
    raw.products = raw.products.map((p) => ({
      ...p,
      cost_price: typeof p.cost_price === 'number' ? p.cost_price : (seedProductCost.get(p.id) ?? 0),
    }));
    raw.bhp_items = raw.bhp_items.map((b) => ({
      ...b,
      sell_price: typeof b.sell_price === 'number' ? b.sell_price : (seedBhpSell.get(b.id) ?? 0),
    }));
    raw.additional_fee_types = raw.additional_fee_types.map((f) => ({
      ...f,
      cost_price: typeof f.cost_price === 'number' ? f.cost_price : (seedFeeCost.get(f.id) ?? 0),
    }));

    raw.staff_fee_rules = raw.staff_fee_rules.map((r) => ({
      ...r,
      apply_ppn: typeof r.apply_ppn === 'boolean' ? r.apply_ppn : false,
      ppn_pct: typeof r.ppn_pct === 'number' ? r.ppn_pct : 0,
      apply_pph: typeof r.apply_pph === 'boolean' ? r.apply_pph : false,
      pph_pct: typeof r.pph_pct === 'number' ? r.pph_pct : 0,
    }));

    raw.staff_fee_payouts = raw.staff_fee_payouts.map((p) => ({
      ...p,
      gross_payout: typeof p.gross_payout === 'number' ? p.gross_payout : p.total_payout,
      ppn_pct: typeof p.ppn_pct === 'number' ? p.ppn_pct : 0,
      ppn_amount: typeof p.ppn_amount === 'number' ? p.ppn_amount : 0,
      pph_pct: typeof p.pph_pct === 'number' ? p.pph_pct : 0,
      pph_amount: typeof p.pph_amount === 'number' ? p.pph_amount : 0,
    }));

    raw.transactions = raw.transactions.map((tx) => {
      const txHeader = {
        doctor_id: tx.doctor_id ?? null,
        nurse_id: tx.nurse_id ?? null,
        handled_by_admin_id: tx.handled_by_admin_id ?? null,
      };
      const items = tx.items.map((item) => {
        const unitCost =
          typeof item.unit_cost_snapshot === 'number'
            ? item.unit_cost_snapshot
            : item.item_type === 'treatment'
              ? (seedTreatmentCost.get(item.reference_id) ?? 0)
              : (seedProductCost.get(item.reference_id) ?? 0);
        const lineCost =
          typeof item.line_cost_total === 'number'
            ? item.line_cost_total
            : mulMoney(unitCost, item.qty);
        const resolvedPerformer = resolveItemPerformer(item, txHeader, staffNameMaps);
        return {
          ...item,
          unit_cost_snapshot: unitCost,
          line_cost_total: lineCost,
          ...resolvedPerformer,
        };
      });
      return {
        ...tx,
        nurse_id: txHeader.nurse_id,
        handled_by_admin_id: txHeader.handled_by_admin_id,
        item_cost_total:
          typeof tx.item_cost_total === 'number'
            ? tx.item_cost_total
            : sumMoney(items.map((i) => i.line_cost_total)),
        items,
      };
    });

    raw.profiles = raw.profiles.map((p) => {
      const nextMenu = Array.isArray(p.menu_order) ? [...p.menu_order] : [...DEFAULT_MENU];
      if (p.role !== 'patient' && !nextMenu.includes('staff_fees')) {
        const reportsIdx = nextMenu.indexOf('reports');
        if (reportsIdx >= 0) nextMenu.splice(reportsIdx, 0, 'staff_fees');
        else nextMenu.push('staff_fees');
      }
      return {
        ...p,
        address: typeof p.address === 'string' && p.address.length > 0 ? p.address : (seedAddressMap.get(p.id) ?? ''),
        menu_order: nextMenu,
      };
    });

    const existingPerms = new Set(raw.rbac_permissions.map((r) => `${r.role}:${r.module_key}`));
    for (const perm of seed.rbac_permissions) {
      const key = `${perm.role}:${perm.module_key}`;
      if (!existingPerms.has(key)) {
        raw.rbac_permissions.push(perm);
        existingPerms.add(key);
      }
    }
    return raw;
  }

  private readState(): ClinicDatabaseState {
    if (this.memoryState) return this.memoryState;

    if (typeof window === 'undefined') {
      this.memoryState = createDemoSeedState();
      return this.memoryState;
    }

    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        this.memoryState = this.normalizeDemoState(JSON.parse(raw) as ClinicDatabaseState);
        return this.memoryState;
      } catch {
        // Re-seed corrupted localStorage below
      }
    }

    const seed = createDemoSeedState();
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
    this.memoryState = seed;
    return seed;
  }

  private writeState(
    next: ClinicDatabaseState,
    changedTables?: ClinicTableEvent | readonly ClinicTableEvent[],
  ): void {
    this.memoryState = next;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
    if (changedTables) {
      emitDemoChange(changedTables);
    }
  }

  private getSessionUserId(): string | null {
    if (typeof window === 'undefined') {
      return this.memorySessionUserId;
    }
    return window.localStorage.getItem(SESSION_KEY);
  }

  private setSessionUserId(userId: string | null): void {
    if (typeof window === 'undefined') {
      this.memorySessionUserId = userId;
      return;
    }
    if (userId) {
      window.localStorage.setItem(SESSION_KEY, userId);
    } else {
      window.localStorage.removeItem(SESSION_KEY);
    }
  }

  private appendAudit(
    state: ClinicDatabaseState,
    tableName: string,
    recordId: string,
    action: 'INSERT' | 'UPDATE' | 'DELETE',
    oldValues: Record<string, unknown> | null,
    newValues: Record<string, unknown> | null,
    performedBy: string | null,
  ): void {
    state.audit_logs.unshift({
      id: createId(),
      table_name: tableName,
      record_id: recordId,
      action,
      old_values: oldValues,
      new_values: newValues,
      performed_by: performedBy,
      performed_at: new Date().toISOString(),
    });
  }

  private patchUserProfile(userId: string, patch: Partial<UserProfile>): UserProfile {
    const state = this.readState();
    const idx = state.profiles.findIndex((p) => p.id === userId);
    const existing = idx !== -1 ? state.profiles[idx] : undefined;
    if (!existing) throw new Error('Profil pengguna tidak ditemukan.');

    const updated: UserProfile = {
      ...existing,
      ...patch,
      updated_at: new Date().toISOString(),
    };
    state.profiles[idx] = updated;
    this.writeState(state, 'settings');
    return updated;
  }

  private syncProfileSummary(
    state: ClinicDatabaseState,
    userId: string,
    patch: Partial<Pick<UserProfile, 'full_name' | 'email' | 'is_active'>>,
    now: string,
  ): void {
    const idx = state.profiles.findIndex((p) => p.id === userId);
    const prof = idx !== -1 ? state.profiles[idx] : undefined;
    if (prof) {
      state.profiles[idx] = { ...prof, ...patch, updated_at: now };
    }
  }

  private createUserLinkedAccount(
    state: ClinicDatabaseState,
    role: UserRole,
    fullName: string,
    email: string,
    isActive: boolean,
    now: string,
    address = '',
  ): string {
    const userId = createId();
    state.profiles.push({
      id: userId,
      auth_user_id: createId(),
      full_name: fullName,
      email,
      address,
      role,
      is_hidden: false,
      theme_config: { ...DEFAULT_THEME },
      menu_order:
        role === 'patient'
          ? ['dashboard', 'appointment', 'transaction', 'settings']
          : [...DEFAULT_MENU],
      is_active: isActive,
      created_at: now,
      updated_at: now,
    });
    state.credentials.push({
      user_id: userId,
      email: email.toLowerCase(),
      password: 'BlossomeUser2026!',
    });
    return userId;
  }

  private upsertCatalogItem<T extends { id: string }>(
    listKey:
      | 'treatment_categories'
      | 'treatments'
      | 'product_categories'
      | 'products'
      | 'bhp_items'
      | 'additional_fee_types',
    payload: Omit<T, 'id' | 'created_at'>,
    id: string | undefined,
    notFoundMsg: string,
    eventTable: ClinicTableEvent,
    extraCreateFields?: Partial<T>,
  ): T {
    const state = this.readState();
    const list = state[listKey] as unknown as T[];

    if (id) {
      const idx = list.findIndex((row) => row.id === id);
      const existing = idx !== -1 ? list[idx] : undefined;
      if (!existing) throw new Error(notFoundMsg);
      const updated: T = { ...existing, ...payload };
      list[idx] = updated;
      this.writeState(state, eventTable);
      return updated;
    }

    const created = {
      id: createId(),
      ...payload,
      ...extraCreateFields,
    } as T;
    list.push(created);
    this.writeState(state, eventTable);
    return created;
  }

  private deleteById<K extends 'doctors' | 'admins' | 'nurses' | 'patients' | 'treatment_categories' | 'treatments' | 'product_categories' | 'products' | 'bhp_items' | 'additional_fee_types' | 'staff_fee_rules' | 'staff_fee_payouts'>(
    key: K,
    id: string,
    eventTable: ClinicTableEvent,
    unlinkUser = false,
  ): void {
    const state = this.readState();
    const list = state[key] as Array<{ id: string; user_id?: string }>;
    const target = list.find((row) => row.id === id);
    if (!target) return;

    state[key] = list.filter((row) => row.id !== id) as ClinicDatabaseState[K];
    if (unlinkUser && target.user_id) {
      state.profiles = state.profiles.filter((p) => p.id !== target.user_id);
      state.credentials = state.credentials.filter((c) => c.user_id !== target.user_id);
    }
    this.writeState(state, eventTable);
  }

  async resetDemoData(): Promise<void> {
    this.writeState(createDemoSeedState(), ['master', 'appointments', 'transactions', 'settings']);
  }

  async getCurrentSession(): Promise<ClinicSessionState> {
    const state = this.readState();
    const userId = this.getSessionUserId();
    if (!userId) {
      return { profile: null, doctorDetail: null, patientDetail: null, adminDetail: null, mode: 'demo' };
    }
    const profile = state.profiles.find((p) => p.id === userId && p.is_active) ?? null;
    if (!profile) {
      this.setSessionUserId(null);
      return { profile: null, doctorDetail: null, patientDetail: null, adminDetail: null, mode: 'demo' };
    }
    return {
      profile,
      doctorDetail:
        profile.role === 'doctor' ? (state.doctors.find((d) => d.user_id === profile.id) ?? null) : null,
      patientDetail:
        profile.role === 'patient' ? (state.patients.find((p) => p.user_id === profile.id) ?? null) : null,
      adminDetail:
        profile.role === 'admin' || profile.role === 'superuser'
          ? (state.admins.find((a) => a.user_id === profile.id) ?? null)
          : null,
      mode: 'demo',
    };
  }

  async login(email: string, password: string): Promise<ClinicSessionState> {
    const parsed = LoginSchema.parse({ email: email.trim().toLowerCase(), password });
    const state = this.readState();
    const cred = state.credentials.find(
      (c) => c.email.toLowerCase() === parsed.email && c.password === parsed.password,
    );
    if (!cred) throw new Error('Email atau password tidak sesuai.');
    const profile = state.profiles.find((p) => p.id === cred.user_id);
    if (!profile || !profile.is_active) throw new Error('Akun tidak aktif atau tidak ditemukan.');
    this.setSessionUserId(profile.id);
    return this.getCurrentSession();
  }

  async logout(): Promise<void> {
    this.setSessionUserId(null);
  }

  async listVisibleUsers(requesterRole: UserRole): Promise<UserProfile[]> {
    const profiles = this.readState().profiles;
    return requesterRole === 'superuser'
      ? [...profiles]
      : profiles.filter((u) => !u.is_hidden);
  }

  private ensureRoleDetailRecord(
    state: ClinicDatabaseState,
    profile: UserProfile,
    now: string,
  ): void {
    const syncRow = <
      T extends {
        user_id: string;
        full_name: string;
        email?: string;
        address?: string;
        is_active: boolean;
      },
    >(
      list: T[],
    ) => {
      const idx = list.findIndex((r) => r.user_id === profile.id);
      const row = idx !== -1 ? list[idx] : undefined;
      if (!row) return false;
      list[idx] = {
        ...row,
        full_name: profile.full_name,
        ...(row.email !== undefined ? { email: profile.email } : {}),
        ...(row.address !== undefined && profile.address ? { address: profile.address } : {}),
        is_active: profile.is_active,
      };
      return true;
    };

    if (profile.role === 'doctor' && !syncRow(state.doctors)) {
      state.doctors.push({
        id: createId(),
        user_id: profile.id,
        full_name: profile.full_name,
        title: null,
        str_number: 'STR-PENDING',
        sip_number: 'SIP-PENDING',
        specialization: 'Estetika Medis',
        competencies: [],
        phone: '08000000000',
        email: profile.email,
        is_active: profile.is_active,
        created_at: now,
      });
    } else if (profile.role === 'admin' && !syncRow(state.admins)) {
      state.admins.push({
        id: createId(),
        user_id: profile.id,
        full_name: profile.full_name,
        position: 'Staf Klinik',
        shift: 'Pagi (08:30 - 16:30 WIB)',
        phone: '08000000000',
        email: profile.email,
        is_active: profile.is_active,
        created_at: now,
      });
    } else if (profile.role === 'patient' && !syncRow(state.patients)) {
      state.patients.push({
        id: createId(),
        user_id: profile.id,
        mr_number: generateMrNumber(new Date().getFullYear(), state.patients.length + 1),
        full_name: profile.full_name,
        birth_date: '1995-01-01',
        gender: 'P',
        phone: '08000000000',
        email: profile.email,
        address: profile.address || '-',
        allergies: 'Tidak ada',
        skin_type: 'Normal',
        clinical_notes: '',
        is_active: profile.is_active,
        created_at: now,
      });
    }
  }

  async saveUserAccount(
    requesterRole: UserRole,
    input: AccountInput,
    id?: string,
  ): Promise<UserProfile> {
    if (requesterRole !== 'superuser' && requesterRole !== 'admin') {
      throw new Error('Hanya Superuser atau Admin yang dapat mengelola akun.');
    }
    const parsed = AccountInputSchema.parse(input);
    const email = parsed.email.trim().toLowerCase();
    const fullName = parsed.full_name.trim();
    const address = parsed.address.trim();

    if (requesterRole === 'admin' && parsed.role === 'superuser') {
      throw new Error('Admin tidak memiliki izin menetapkan role Superuser.');
    }

    const state = this.readState();
    const duplicate = state.profiles.some(
      (p) => p.email.toLowerCase() === email && p.id !== id,
    );
    if (duplicate) {
      throw new Error('Email sudah terdaftar pada akun lain.');
    }

    const now = new Date().toISOString();
    const actor = this.getSessionUserId();

    if (id) {
      const idx = state.profiles.findIndex((p) => p.id === id);
      const existing = idx !== -1 ? state.profiles[idx] : undefined;
      if (!existing) throw new Error('Akun pengguna tidak ditemukan.');
      if (requesterRole === 'admin' && (existing.is_hidden || existing.role === 'superuser')) {
        throw new Error('Admin tidak memiliki izin mengubah akun Superuser.');
      }

      const updated: UserProfile = {
        ...existing,
        full_name: fullName,
        email,
        address,
        role: parsed.role,
        is_hidden: parsed.role === 'superuser',
        is_active: parsed.is_active,
        updated_at: now,
      };
      state.profiles[idx] = updated;

      const credIdx = state.credentials.findIndex((c) => c.user_id === id);
      const existingCred = credIdx !== -1 ? state.credentials[credIdx] : undefined;
      if (existingCred) {
        state.credentials[credIdx] = {
          ...existingCred,
          email,
          ...(parsed.password ? { password: parsed.password } : {}),
        };
      } else if (parsed.password) {
        state.credentials.push({ user_id: id, email, password: parsed.password });
      }

      this.ensureRoleDetailRecord(state, updated, now);
      this.appendAudit(state, 'users_profile', updated.id, 'UPDATE', existing, updated, actor);
      this.writeState(state, ['settings', 'master']);
      return updated;
    }

    if (!parsed.password || parsed.password.length < 8) {
      throw new Error('Password wajib diisi untuk akun baru (minimal 8 karakter).');
    }

    const created: UserProfile = {
      id: createId(),
      auth_user_id: createId(),
      full_name: fullName,
      email,
      address,
      role: parsed.role,
      is_hidden: parsed.role === 'superuser',
      theme_config: { ...DEFAULT_THEME },
      menu_order:
        parsed.role === 'patient'
          ? ['dashboard', 'appointment', 'transaction', 'settings']
          : [...DEFAULT_MENU],
      is_active: parsed.is_active,
      created_at: now,
      updated_at: now,
    };

    state.profiles.push(created);
    state.credentials.push({ user_id: created.id, email, password: parsed.password });
    this.ensureRoleDetailRecord(state, created, now);
    this.appendAudit(state, 'users_profile', created.id, 'INSERT', null, created, actor);
    this.writeState(state, ['settings', 'master']);
    return created;
  }

  async deleteUserAccount(
    requesterRole: UserRole,
    id: string,
    currentUserId?: string,
  ): Promise<void> {
    if (requesterRole !== 'superuser' && requesterRole !== 'admin') {
      throw new Error('Hanya Superuser atau Admin yang dapat menghapus akun.');
    }
    if (currentUserId && id === currentUserId) {
      throw new Error('Tidak dapat menghapus akun yang sedang digunakan.');
    }
    const state = this.readState();
    const target = state.profiles.find((p) => p.id === id);
    if (!target) return;

    if (requesterRole === 'admin' && (target.is_hidden || target.role === 'superuser')) {
      throw new Error('Admin tidak memiliki izin menghapus akun Superuser.');
    }
    if (target.role === 'superuser' && target.is_active) {
      const activeSuperusers = state.profiles.filter(
        (p) => p.role === 'superuser' && p.is_active,
      ).length;
      if (activeSuperusers <= 1) {
        throw new Error('Minimal satu Superuser aktif harus tetap tersedia.');
      }
    }

    state.profiles = state.profiles.filter((p) => p.id !== id);
    state.credentials = state.credentials.filter((c) => c.user_id !== id);
    state.doctors = state.doctors.filter((d) => d.user_id !== id);
    state.admins = state.admins.filter((a) => a.user_id !== id);
    state.patients = state.patients.filter((p) => p.user_id !== id);
    this.appendAudit(
      state,
      'users_profile',
      id,
      'DELETE',
      target,
      null,
      this.getSessionUserId(),
    );
    this.writeState(state, ['settings', 'master']);
  }

  async updateThemeConfig(userId: string, config: ThemeConfig): Promise<UserProfile> {
    return this.patchUserProfile(userId, { theme_config: ThemeConfigSchema.parse(config) });
  }

  async updateMenuOrder(userId: string, order: MenuKey[]): Promise<UserProfile> {
    return this.patchUserProfile(userId, { menu_order: MenuOrderSchema.parse(order) });
  }

  async changeOwnPassword(userId: string, input: ChangePasswordInput): Promise<void> {
    const parsed = ChangePasswordSchema.parse(input);
    const state = this.readState();
    const credIdx = state.credentials.findIndex((c) => c.user_id === userId);
    const existing = credIdx !== -1 ? state.credentials[credIdx] : undefined;
    if (!existing) throw new Error('Kredensial akun tidak ditemukan.');
    if (existing.password !== parsed.current_password) {
      throw new Error('Password saat ini tidak sesuai.');
    }
    state.credentials[credIdx] = { ...existing, password: parsed.new_password };
    this.writeState(state, 'settings');
  }

  async superuserResetPassword(
    requesterRole: UserRole,
    input: SuperuserResetPasswordInput,
  ): Promise<void> {
    if (requesterRole !== 'superuser') {
      throw new Error('Hanya Superuser yang dapat mereset password akun lain.');
    }
    const parsed = SuperuserResetPasswordSchema.parse(input);
    const state = this.readState();
    const credIdx = state.credentials.findIndex((c) => c.user_id === parsed.target_user_id);
    const existing = credIdx !== -1 ? state.credentials[credIdx] : undefined;
    if (!existing) throw new Error('Akun target tidak ditemukan.');
    state.credentials[credIdx] = { ...existing, password: parsed.new_password };
    this.writeState(state, 'settings');
  }

  async updateOwnPatientProfile(
    userId: string,
    patch: Pick<PatientInput, 'full_name' | 'phone' | 'address' | 'allergies' | 'skin_type'>,
  ): Promise<PatientDetail> {
    const state = this.readState();
    const patIdx = state.patients.findIndex((p) => p.user_id === userId);
    const existing = patIdx !== -1 ? state.patients[patIdx] : undefined;
    if (!existing) throw new Error('Data pasien tidak ditemukan.');

    const updated: PatientDetail = { ...existing, ...patch };
    state.patients[patIdx] = updated;
    this.syncProfileSummary(state, userId, { full_name: patch.full_name }, new Date().toISOString());
    this.writeState(state, 'master');
    return updated;
  }

  async listRbacPermissions(): Promise<RbacPermission[]> {
    return [...this.readState().rbac_permissions];
  }

  async updateRbacPermission(
    requesterRole: UserRole,
    permission: RbacPermission,
  ): Promise<RbacPermission> {
    const canManageRole =
      requesterRole === 'superuser' ||
      (requesterRole === 'admin' &&
        (permission.role === 'doctor' || permission.role === 'patient'));
    if (!canManageRole) {
      throw new Error('Hanya Superuser yang dapat mengubah matriks RBAC untuk role tersebut.');
    }
    const state = this.readState();
    const idx = state.rbac_permissions.findIndex(
      (r) => r.role === permission.role && r.module_key === permission.module_key,
    );
    if (idx === -1) state.rbac_permissions.push(permission);
    else state.rbac_permissions[idx] = permission;
    this.writeState(state, 'settings');
    return permission;
  }

  async listDoctors(): Promise<DoctorDetail[]> {
    return [...this.readState().doctors];
  }

  async saveDoctor(input: DoctorInput, id?: string): Promise<DoctorDetail> {
    const parsed = DoctorInputSchema.parse(input);
    const state = this.readState();
    const now = new Date().toISOString();

    if (id) {
      const idx = state.doctors.findIndex((d) => d.id === id);
      const existing = idx !== -1 ? state.doctors[idx] : undefined;
      if (!existing) throw new Error('Data dokter tidak ditemukan.');
      const updated: DoctorDetail = { ...existing, ...parsed, title: parsed.title ?? null };
      state.doctors[idx] = updated;
      this.syncProfileSummary(
        state,
        existing.user_id,
        { full_name: parsed.full_name, email: parsed.email, is_active: parsed.is_active },
        now,
      );
      this.writeState(state, 'master');
      return updated;
    }

    const userId = this.createUserLinkedAccount(
      state,
      'doctor',
      parsed.full_name,
      parsed.email,
      parsed.is_active,
      now,
    );
    const created: DoctorDetail = {
      id: createId(),
      user_id: userId,
      ...parsed,
      title: parsed.title ?? null,
      created_at: now,
    };
    state.doctors.push(created);
    this.writeState(state, 'master');
    return created;
  }

  async deleteDoctor(id: string): Promise<void> {
    this.deleteById('doctors', id, 'master', true);
  }

  async listAdmins(requesterRole: UserRole): Promise<AdminDetail[]> {
    const state = this.readState();
    if (requesterRole === 'superuser') return [...state.admins];
    const hiddenUserIds = new Set(state.profiles.filter((p) => p.is_hidden).map((p) => p.id));
    return state.admins.filter((a) => !hiddenUserIds.has(a.user_id));
  }

  async saveAdmin(input: AdminInput, id?: string): Promise<AdminDetail> {
    const parsed = AdminInputSchema.parse(input);
    const state = this.readState();
    const now = new Date().toISOString();

    if (id) {
      const idx = state.admins.findIndex((a) => a.id === id);
      const existing = idx !== -1 ? state.admins[idx] : undefined;
      if (!existing) throw new Error('Data admin tidak ditemukan.');
      const updated: AdminDetail = { ...existing, ...parsed };
      state.admins[idx] = updated;
      this.syncProfileSummary(
        state,
        existing.user_id,
        { full_name: parsed.full_name, email: parsed.email, is_active: parsed.is_active },
        now,
      );
      this.writeState(state, 'master');
      return updated;
    }

    const userId = this.createUserLinkedAccount(
      state,
      'admin',
      parsed.full_name,
      parsed.email,
      parsed.is_active,
      now,
    );
    const created: AdminDetail = { id: createId(), user_id: userId, ...parsed, created_at: now };
    state.admins.push(created);
    this.writeState(state, 'master');
    return created;
  }

  async deleteAdmin(id: string): Promise<void> {
    this.deleteById('admins', id, 'master', true);
  }

  async listNurses(): Promise<NurseDetail[]> {
    return [...this.readState().nurses];
  }

  async saveNurse(input: NurseInput, id?: string): Promise<NurseDetail> {
    const parsed = NurseInputSchema.parse(input);
    const state = this.readState();
    const now = new Date().toISOString();
    if (id) {
      const idx = state.nurses.findIndex((n) => n.id === id);
      const existing = idx !== -1 ? state.nurses[idx] : undefined;
      if (!existing) throw new Error('Data perawat tidak ditemukan.');
      const updated: NurseDetail = {
        ...existing,
        ...parsed,
        user_id: parsed.user_id ?? existing.user_id ?? null,
        email: parsed.email ?? existing.email ?? '',
      };
      state.nurses[idx] = updated;
      this.appendAudit(state, 'nurses_detail', updated.id, 'UPDATE', existing, updated, this.getSessionUserId());
      this.writeState(state, 'master');
      return updated;
    }

    const created: NurseDetail = {
      id: createId(),
      user_id: parsed.user_id ?? null,
      full_name: parsed.full_name,
      str_number: parsed.str_number,
      shift: parsed.shift,
      phone: parsed.phone,
      email: parsed.email ?? '',
      address: parsed.address,
      is_active: parsed.is_active,
      created_at: now,
    };
    state.nurses.push(created);
    this.appendAudit(state, 'nurses_detail', created.id, 'INSERT', null, created, this.getSessionUserId());
    this.writeState(state, 'master');
    return created;
  }

  async deleteNurse(id: string): Promise<void> {
    this.deleteById('nurses', id, 'master');
  }

  async listPatients(): Promise<PatientDetail[]> {
    return [...this.readState().patients];
  }

  async savePatient(input: PatientInput, id?: string): Promise<PatientDetail> {
    const parsed = PatientInputSchema.parse(input);
    const state = this.readState();
    const now = new Date().toISOString();

    if (id) {
      const idx = state.patients.findIndex((p) => p.id === id);
      const existing = idx !== -1 ? state.patients[idx] : undefined;
      if (!existing) throw new Error('Data pasien tidak ditemukan.');
      const updated: PatientDetail = {
        ...existing,
        ...parsed,
        mr_number: parsed.mr_number || existing.mr_number,
        email: parsed.email || existing.email || '',
      };
      state.patients[idx] = updated;
      this.syncProfileSummary(
        state,
        existing.user_id,
        { full_name: parsed.full_name, is_active: parsed.is_active },
        now,
      );
      this.writeState(state, 'master');
      return updated;
    }

    const mrNumber = parsed.mr_number || generateMrNumber(new Date().getFullYear(), state.patients.length + 1);
    const email =
      parsed.email && parsed.email.length > 0
        ? parsed.email
        : `${mrNumber.toLowerCase()}@patient.blossome.clinic`;
    const userId = this.createUserLinkedAccount(
      state,
      'patient',
      parsed.full_name,
      email,
      parsed.is_active,
      now,
      parsed.address,
    );
    const created: PatientDetail = {
      id: createId(),
      user_id: userId,
      mr_number: mrNumber,
      full_name: parsed.full_name,
      birth_date: parsed.birth_date,
      gender: parsed.gender,
      phone: parsed.phone,
      email,
      address: parsed.address,
      allergies: parsed.allergies,
      skin_type: parsed.skin_type,
      clinical_notes: parsed.clinical_notes,
      is_active: parsed.is_active,
      created_at: now,
    };
    state.patients.push(created);
    this.writeState(state, 'master');
    return created;
  }

  async deletePatient(id: string): Promise<void> {
    this.deleteById('patients', id, 'master', true);
  }

  async listTreatmentCategories(): Promise<TreatmentCategoryItem[]> {
    return [...this.readState().treatment_categories];
  }

  async saveTreatmentCategory(
    input: TreatmentCategoryInput,
    id?: string,
  ): Promise<TreatmentCategoryItem> {
    const parsed = TreatmentCategoryInputSchema.parse(input);
    const normalizedName = parsed.name.trim();
    const state = this.readState();
    const duplicate = state.treatment_categories.some(
      (c) => c.name.toLowerCase() === normalizedName.toLowerCase() && c.id !== id,
    );
    if (duplicate) {
      throw new Error('Nama kategori treatment sudah terdaftar.');
    }

    if (id) {
      const idx = state.treatment_categories.findIndex((c) => c.id === id);
      const existing = idx !== -1 ? state.treatment_categories[idx] : undefined;
      if (!existing) throw new Error('Kategori treatment tidak ditemukan.');
      const updated: TreatmentCategoryItem = {
        ...existing,
        ...parsed,
        name: normalizedName,
      };
      state.treatment_categories[idx] = updated;
      if (existing.name !== normalizedName) {
        state.treatments = state.treatments.map((t) =>
          t.category === existing.name ? { ...t, category: normalizedName } : t,
        );
      }
      this.writeState(state, 'master');
      return updated;
    }

    const created: TreatmentCategoryItem = {
      id: createId(),
      ...parsed,
      name: normalizedName,
    };
    state.treatment_categories.push(created);
    this.writeState(state, 'master');
    return created;
  }

  async deleteTreatmentCategory(id: string): Promise<void> {
    const state = this.readState();
    const target = state.treatment_categories.find((c) => c.id === id);
    if (!target) return;
    if (state.treatments.some((t) => t.category === target.name)) {
      throw new Error('Kategori masih digunakan oleh data treatment aktif.');
    }
    this.deleteById('treatment_categories', id, 'master');
  }

  async listTreatments(): Promise<Treatment[]> {
    return [...this.readState().treatments];
  }

  async saveTreatment(input: TreatmentInput, id?: string): Promise<Treatment> {
    return this.upsertCatalogItem<Treatment>(
      'treatments',
      TreatmentInputSchema.parse(input),
      id,
      'Treatment tidak ditemukan.',
      'master',
      { created_at: new Date().toISOString() },
    );
  }

  async deleteTreatment(id: string): Promise<void> {
    this.deleteById('treatments', id, 'master');
  }

  async listProductCategories(): Promise<ProductCategory[]> {
    return [...this.readState().product_categories];
  }

  async saveProductCategory(input: ProductCategoryInput, id?: string): Promise<ProductCategory> {
    const parsed = ProductCategoryInputSchema.parse(input);
    const normalizedName = parsed.name.trim();
    const duplicate = this.readState().product_categories.some(
      (c) => c.name.toLowerCase() === normalizedName.toLowerCase() && c.id !== id,
    );
    if (duplicate) {
      throw new Error('Nama kategori produk sudah terdaftar.');
    }
    return this.upsertCatalogItem<ProductCategory>(
      'product_categories',
      { ...parsed, name: normalizedName },
      id,
      'Kategori produk tidak ditemukan.',
      'master',
    );
  }

  async deleteProductCategory(id: string): Promise<void> {
    if (this.readState().products.some((p) => p.category_id === id)) {
      throw new Error('Kategori masih digunakan oleh produk aktif.');
    }
    this.deleteById('product_categories', id, 'master');
  }

  async listProducts(): Promise<Product[]> {
    return [...this.readState().products];
  }

  async saveProduct(input: ProductInput, id?: string): Promise<Product> {
    return this.upsertCatalogItem<Product>(
      'products',
      ProductInputSchema.parse(input),
      id,
      'Produk tidak ditemukan.',
      'products',
      { created_at: new Date().toISOString() },
    );
  }

  async deleteProduct(id: string): Promise<void> {
    this.deleteById('products', id, 'products');
  }

  async listBhpItems(): Promise<BhpItem[]> {
    return [...this.readState().bhp_items];
  }

  async saveBhpItem(input: BhpInput, id?: string): Promise<BhpItem> {
    return this.upsertCatalogItem<BhpItem>(
      'bhp_items',
      BhpInputSchema.parse(input),
      id,
      'Item BHP tidak ditemukan.',
      'bhp_items',
      { created_at: new Date().toISOString() },
    );
  }

  async deleteBhpItem(id: string): Promise<void> {
    this.deleteById('bhp_items', id, 'bhp_items');
  }

  async listAdditionalFeeTypes(): Promise<AdditionalFeeType[]> {
    return [...this.readState().additional_fee_types];
  }

  async saveAdditionalFeeType(
    requesterRole: UserRole,
    input: AdditionalFeeInput,
    id?: string,
  ): Promise<AdditionalFeeType> {
    if (requesterRole !== 'superuser') {
      throw new Error('Hanya Superuser yang dapat menambah atau mengubah komponen biaya opsional.');
    }
    return this.upsertCatalogItem<AdditionalFeeType>(
      'additional_fee_types',
      AdditionalFeeInputSchema.parse(input),
      id,
      'Komponen biaya tidak ditemukan.',
      'settings',
      { created_by: this.getSessionUserId() },
    );
  }

  async deleteAdditionalFeeType(requesterRole: UserRole, id: string): Promise<void> {
    if (requesterRole !== 'superuser') {
      throw new Error('Hanya Superuser yang dapat menghapus komponen biaya opsional.');
    }
    this.deleteById('additional_fee_types', id, 'settings');
  }

  async listDoctorSchedules(): Promise<DoctorSchedule[]> {
    return [...this.readState().doctor_schedules].sort((a, b) =>
      `${a.practice_date} ${a.start_time}`.localeCompare(`${b.practice_date} ${b.start_time}`),
    );
  }

  async saveDoctorSchedule(input: DoctorScheduleInput, id?: string): Promise<DoctorSchedule> {
    const parsed = DoctorScheduleInputSchema.parse(input);
    const state = this.readState();
    const actor = this.getSessionUserId();

    if (id) {
      const idx = state.doctor_schedules.findIndex((s) => s.id === id);
      const existing = idx !== -1 ? state.doctor_schedules[idx] : undefined;
      if (!existing) throw new Error('Jadwal praktik tidak ditemukan.');
      const updated: DoctorSchedule = { ...existing, ...parsed };
      state.doctor_schedules[idx] = updated;
      this.appendAudit(state, 'doctor_schedules', updated.id, 'UPDATE', existing, updated, actor);
      this.writeState(state, 'doctor_schedules');
      return updated;
    }

    const created: DoctorSchedule = {
      id: createId(),
      ...parsed,
      created_at: new Date().toISOString(),
    };
    state.doctor_schedules.push(created);
    this.appendAudit(state, 'doctor_schedules', created.id, 'INSERT', null, created, actor);
    this.writeState(state, 'doctor_schedules');
    return created;
  }

  async toggleScheduleStatus(id: string, status: 'available' | 'closed'): Promise<DoctorSchedule> {
    const state = this.readState();
    const idx = state.doctor_schedules.findIndex((s) => s.id === id);
    const existing = idx !== -1 ? state.doctor_schedules[idx] : undefined;
    if (!existing) throw new Error('Jadwal praktik tidak ditemukan.');
    const updated: DoctorSchedule = { ...existing, status };
    state.doctor_schedules[idx] = updated;
    this.appendAudit(
      state,
      'doctor_schedules',
      updated.id,
      'UPDATE',
      existing,
      updated,
      this.getSessionUserId(),
    );
    this.writeState(state, 'doctor_schedules');
    return updated;
  }

  async deleteDoctorSchedule(id: string): Promise<void> {
    const state = this.readState();
    const target = state.doctor_schedules.find((s) => s.id === id);
    if (!target) return;
    const hasActiveBooking = state.appointments.some(
      (a) =>
        a.schedule_id === id &&
        a.status !== 'cancelled' &&
        a.status !== 'no_show',
    );
    if (hasActiveBooking) {
      throw new Error('Jadwal masih memiliki appointment aktif dan tidak dapat dihapus.');
    }
    state.doctor_schedules = state.doctor_schedules.filter((s) => s.id !== id);
    this.appendAudit(
      state,
      'doctor_schedules',
      id,
      'DELETE',
      target,
      null,
      this.getSessionUserId(),
    );
    this.writeState(state, 'doctor_schedules');
  }

  async getAvailableDoctorSlots(doctorId: string, date: string): Promise<AvailableSlot[]> {
    const state = this.readState();
    const schedules = state.doctor_schedules
      .filter((s) => s.doctor_id === doctorId && s.practice_date === date && s.status === 'available')
      .sort((a, b) => a.start_time.localeCompare(b.start_time));

    const occupiedStartTimes = new Set(
      state.appointments
        .filter(
          (a) =>
            a.doctor_id === doctorId &&
            a.appointment_date === date &&
            a.status !== 'cancelled' &&
            a.status !== 'no_show',
        )
        .map((a) => a.start_time.slice(0, 5)),
    );

    const slots: AvailableSlot[] = [];
    for (const sched of schedules) {
      for (const win of generateTimeSlots(sched.start_time, sched.end_time, sched.slot_duration_min)) {
        if (!occupiedStartTimes.has(win.start_time)) {
          slots.push({
            schedule_id: sched.id,
            doctor_id: sched.doctor_id,
            practice_date: sched.practice_date,
            start_time: win.start_time,
            end_time: win.end_time,
            slot_duration_min: sched.slot_duration_min,
          });
        }
      }
    }
    return slots;
  }

  async listAppointmentsForRole(session: ClinicSessionState): Promise<AppointmentEnriched[]> {
    const state = this.readState();
    const role = session.profile?.role;
    if (!role || !session.profile) return [];

    let filtered = state.appointments;
    if (role === 'doctor') {
      const docId = session.doctorDetail?.id;
      filtered = docId ? filtered.filter((a) => a.doctor_id === docId) : [];
    } else if (role === 'patient') {
      const patId = session.patientDetail?.id;
      filtered = patId ? filtered.filter((a) => a.patient_id === patId) : [];
    }

    const docMap = new Map(state.doctors.map((d) => [d.id, d]));
    const patMap = new Map(state.patients.map((p) => [p.id, p]));
    const trtMap = new Map(state.treatments.map((t) => [t.id, t]));

    return filtered
      .map((apt): AppointmentEnriched => {
        const doc = docMap.get(apt.doctor_id);
        const pat = patMap.get(apt.patient_id);
        const trt = apt.treatment_id ? trtMap.get(apt.treatment_id) : undefined;
        return {
          ...apt,
          doctor_name: doc?.full_name ?? 'Dokter',
          doctor_specialization: doc?.specialization ?? '-',
          patient_name: pat?.full_name ?? 'Pasien',
          patient_mr_number: pat?.mr_number ?? '-',
          patient_allergies: pat?.allergies ?? 'Tidak ada',
          patient_skin_type: pat?.skin_type ?? '-',
          patient_phone: pat?.phone ?? '-',
          treatment_name: trt?.name ?? null,
          treatment_price: trt?.base_price ?? null,
        };
      })
      .sort((a, b) =>
        `${b.appointment_date} ${b.start_time}`.localeCompare(`${a.appointment_date} ${a.start_time}`),
      );
  }

  async createBookingAtomic(
    session: ClinicSessionState,
    input: CreateBookingInput,
  ): Promise<Appointment> {
    if (!session.profile) throw new Error('Sesi tidak valid.');
    const parsed = CreateBookingInputSchema.parse(input);
    if (session.profile.role === 'patient' && session.patientDetail?.id !== parsed.patient_id) {
      throw new Error('Pasien hanya dapat melakukan booking untuk profilnya sendiri.');
    }

    const state = this.readState();
    const sched = state.doctor_schedules.find((s) => s.id === parsed.schedule_id);
    if (!sched) throw new Error('Jadwal praktik dokter tidak ditemukan.');
    if (sched.status !== 'available') throw new Error('Jadwal praktik dokter sedang ditutup.');
    if (sched.doctor_id !== parsed.doctor_id || sched.practice_date !== parsed.appointment_date) {
      throw new Error('Jadwal praktik tidak sesuai dengan dokter atau tanggal.');
    }

    const normalizedStart = parsed.start_time.slice(0, 5);
    const conflict = state.appointments.some(
      (a) =>
        a.doctor_id === parsed.doctor_id &&
        a.appointment_date === parsed.appointment_date &&
        a.start_time.slice(0, 5) === normalizedStart &&
        a.status !== 'cancelled' &&
        a.status !== 'no_show',
    );
    if (conflict) throw new Error('Slot waktu tersebut sudah dibooking oleh pasien lain.');

    const now = new Date();
    const datePrefix = parsed.appointment_date.replace(/-/g, '');
    const seq =
      state.appointments.filter((a) => a.booking_code.startsWith(`BK-${datePrefix}-`)).length + 1;

    const created: Appointment = {
      id: createId(),
      booking_code: generateBookingCode(now, seq).replace(/^BK-\d{8}-/, `BK-${datePrefix}-`),
      schedule_id: parsed.schedule_id,
      doctor_id: parsed.doctor_id,
      patient_id: parsed.patient_id,
      treatment_id: parsed.treatment_id,
      appointment_date: parsed.appointment_date,
      start_time: normalizedStart,
      end_time: parsed.end_time.slice(0, 5),
      status: 'booked',
      notes: parsed.notes,
      created_by: session.profile.id,
      created_at: now.toISOString(),
    };

    state.appointments.push(created);
    this.appendAudit(state, 'appointments', created.id, 'INSERT', null, created, session.profile.id);
    this.writeState(state, 'appointments');
    return created;
  }

  async updateAppointmentStatus(
    session: ClinicSessionState,
    appointmentId: string,
    status: AppointmentStatus,
  ): Promise<Appointment> {
    if (!session.profile) throw new Error('Sesi tidak valid.');
    const state = this.readState();
    const idx = state.appointments.findIndex((a) => a.id === appointmentId);
    const existing = idx !== -1 ? state.appointments[idx] : undefined;
    if (!existing) throw new Error('Appointment tidak ditemukan.');

    if (session.profile.role === 'doctor' && existing.doctor_id !== session.doctorDetail?.id) {
      throw new Error('Dokter hanya dapat memperbarui status pasiennya sendiri.');
    }
    if (session.profile.role === 'patient' && existing.patient_id !== session.patientDetail?.id) {
      throw new Error('Pasien hanya dapat memperbarui booking milik sendiri.');
    }

    const updated: Appointment = { ...existing, status };
    state.appointments[idx] = updated;
    this.appendAudit(
      state,
      'appointments',
      updated.id,
      'UPDATE',
      existing,
      updated,
      session.profile.id,
    );
    this.writeState(state, 'appointments');
    return updated;
  }

  async listTransactionsForRole(session: ClinicSessionState): Promise<TransactionRecord[]> {
    const state = this.readState();
    const role = session.profile?.role;
    if (!role) return [];

    let list = state.transactions;
    if (role === 'patient') {
      const patId = session.patientDetail?.id;
      list = patId ? list.filter((t) => t.patient_id === patId) : [];
    } else if (role === 'doctor') {
      const docId = session.doctorDetail?.id;
      list = docId ? list.filter((t) => t.doctor_id === docId) : [];
    }

    return [...list].sort((a, b) => b.transaction_datetime.localeCompare(a.transaction_datetime));
  }

  async finalizeTransactionAtomic(
    session: ClinicSessionState,
    input: FinalizeTransactionInput,
  ): Promise<TransactionRecord> {
    if (!session.profile || !['superuser', 'admin', 'doctor'].includes(session.profile.role)) {
      throw new Error('Peran Anda tidak memiliki akses membuat transaksi.');
    }

    const parsed = FinalizeTransactionInputSchema.parse(input);
    const state = this.readState();

    // Clone master stocks so any failure rolls back completely (atomic semantics)
    const nextProducts = state.products.map((p) => ({ ...p }));
    const nextBhp = state.bhp_items.map((b) => ({ ...b }));
    const treatmentMap = new Map(state.treatments.map((t) => [t.id, t]));
    const productMap = new Map(nextProducts.map((p) => [p.id, p]));
    const bhpMap = new Map(nextBhp.map((b) => [b.id, b]));
    const staffNameMaps = {
      doctors: new Map(state.doctors.map((d) => [d.id, d.full_name])),
      nurses: new Map(state.nurses.map((n) => [n.id, n.full_name])),
      admins: new Map(state.admins.map((a) => [a.id, a.full_name])),
    };
    const txHeader = {
      doctor_id: parsed.doctor_id ?? null,
      nurse_id: parsed.nurse_id ?? null,
      handled_by_admin_id: parsed.handled_by_admin_id ?? null,
    };

    const txId = createId();
    const itemSnapshots: TransactionRecord['items'] = [];
    const bhpSnapshots: TransactionRecord['bhp_usages'] = [];
    const feeTypeMap = new Map(state.additional_fee_types.map((f) => [f.id, f]));
    const feeSnapshots: TransactionRecord['additional_fees'] = parsed.additional_fees.map((fee) => ({
      id: createId(),
      transaction_id: txId,
      fee_type_id: fee.fee_type_id,
      fee_name_snapshot: fee.fee_name,
      unit_cost_snapshot: fee.fee_type_id ? (feeTypeMap.get(fee.fee_type_id)?.cost_price ?? 0) : 0,
      amount: fee.amount,
    }));

    for (const item of parsed.items) {
      const resolvedPerformer = resolveItemPerformer(item, txHeader, staffNameMaps);
      if (item.item_type === 'treatment') {
        const trt = treatmentMap.get(item.reference_id);
        if (!trt) throw new Error(`Treatment "${item.item_name}" tidak ditemukan.`);
        const unitCost = trt.cost_price ?? 0;
        itemSnapshots.push({
          id: createId(),
          transaction_id: txId,
          item_type: 'treatment',
          reference_id: trt.id,
          item_name_snapshot: trt.name,
          qty: item.qty,
          unit_price_snapshot: trt.base_price,
          unit_cost_snapshot: unitCost,
          line_total: mulMoney(trt.base_price, item.qty),
          line_cost_total: mulMoney(unitCost, item.qty),
          ...resolvedPerformer,
        });
      } else {
        const prod = productMap.get(item.reference_id);
        if (!prod) throw new Error(`Produk "${item.item_name}" tidak ditemukan.`);
        if (prod.stock_qty < item.qty) {
          throw new Error(
            `Stok produk "${prod.name}" tidak mencukupi (tersedia ${prod.stock_qty} ${prod.unit}).`,
          );
        }
        prod.stock_qty = subMoney(prod.stock_qty, item.qty);
        const unitCost = prod.cost_price ?? 0;
        itemSnapshots.push({
          id: createId(),
          transaction_id: txId,
          item_type: 'product',
          reference_id: prod.id,
          item_name_snapshot: prod.name,
          qty: item.qty,
          unit_price_snapshot: prod.sell_price,
          unit_cost_snapshot: unitCost,
          line_total: mulMoney(prod.sell_price, item.qty),
          line_cost_total: mulMoney(unitCost, item.qty),
          ...resolvedPerformer,
        });
      }
    }

    for (const bhpUsage of parsed.bhp_usages) {
      const bhp = bhpMap.get(bhpUsage.bhp_id);
      if (!bhp) throw new Error(`Item BHP "${bhpUsage.bhp_name}" tidak ditemukan.`);
      if (bhp.stock_qty < bhpUsage.qty_used) {
        throw new Error(
          `Stok BHP "${bhp.name}" tidak mencukupi (tersedia ${bhp.stock_qty} ${bhp.unit}).`,
        );
      }
      bhp.stock_qty = subMoney(bhp.stock_qty, bhpUsage.qty_used);
      bhpSnapshots.push({
        id: createId(),
        transaction_id: txId,
        bhp_id: bhp.id,
        bhp_name_snapshot: bhp.name,
        qty_used: bhpUsage.qty_used,
        unit_cost_snapshot: bhp.unit_cost,
        total_bhp_cost: mulMoney(bhp.unit_cost, bhpUsage.qty_used),
      });
    }

    const totals = calculateTransactionTotals({
      itemLineTotals: itemSnapshots.map((i) => i.line_total),
      additionalFeeAmounts: feeSnapshots.map((f) => f.amount),
      discountAmount: parsed.discount_amount,
      bhpLineCosts: bhpSnapshots.map((b) => b.total_bhp_cost),
    });

    const cashReceived =
      parsed.payment_method === 'cash' ? parsed.cash_received : totals.grandTotal;
    const changeAmount =
      parsed.payment_method === 'cash'
        ? calculateCashChange(parsed.cash_received, totals.grandTotal)
        : 0;

    if (parsed.payment_method === 'cash' && cashReceived < totals.grandTotal) {
      throw new Error('Nominal tunai kurang dari Grand Total tagihan.');
    }

    const now = new Date();
    const todayPrefix = generateInvoiceNumber(now, 1).slice(0, 16);
    const seq =
      state.transactions.filter((t) => t.invoice_number.startsWith(todayPrefix)).length + 1;
    const invoiceNumber = generateInvoiceNumber(now, seq);
    const nowIso = now.toISOString();

    const itemCostTotal = sumMoney(itemSnapshots.map((i) => i.line_cost_total));
    const handledAdminId =
      parsed.handled_by_admin_id ??
      (session.profile.role === 'admin' ? (session.adminDetail?.id ?? null) : null);

    const createdTx: TransactionRecord = {
      id: txId,
      invoice_number: invoiceNumber,
      appointment_id: parsed.appointment_id,
      patient_id: parsed.patient_id,
      doctor_id: parsed.doctor_id,
      nurse_id: parsed.nurse_id ?? null,
      handled_by_admin_id: handledAdminId,
      transaction_datetime: nowIso,
      subtotal: totals.subtotal,
      discount_amount: totals.discountAmount,
      additional_fee_total: totals.additionalFeeTotal,
      grand_total: totals.grandTotal,
      item_cost_total: itemCostTotal,
      bhp_cost_total: totals.bhpCostTotal,
      payment_method: parsed.payment_method,
      payment_status: 'paid',
      cash_received: cashReceived,
      change_amount: changeAmount,
      payment_reference: parsed.payment_method === 'cash' ? null : parsed.payment_reference,
      created_by: session.profile.id,
      created_at: nowIso,
      items: itemSnapshots,
      bhp_usages: bhpSnapshots,
      additional_fees: feeSnapshots,
    };

    state.products = nextProducts;
    state.bhp_items = nextBhp;
    state.transactions.unshift(createdTx);

    state.cashflow_ledger.unshift({
      id: createId(),
      transaction_id: txId,
      entry_datetime: nowIso,
      flow_type: 'inflow',
      payment_method: parsed.payment_method,
      amount: totals.grandTotal,
      description: `Pembayaran Invoice ${invoiceNumber}`,
    });

    if (totals.bhpCostTotal > 0) {
      state.cashflow_ledger.unshift({
        id: createId(),
        transaction_id: txId,
        entry_datetime: nowIso,
        flow_type: 'outflow_bhp',
        payment_method: null,
        amount: totals.bhpCostTotal,
        description: `Beban BHP Tindakan ${invoiceNumber}`,
      });
    }

    if (parsed.appointment_id) {
      const aptIdx = state.appointments.findIndex((a) => a.id === parsed.appointment_id);
      const apt = aptIdx !== -1 ? state.appointments[aptIdx] : undefined;
      if (apt && apt.status !== 'cancelled' && apt.status !== 'no_show') {
        const updatedApt: Appointment = { ...apt, status: 'completed' };
        state.appointments[aptIdx] = updatedApt;
        this.appendAudit(state, 'appointments', apt.id, 'UPDATE', apt, updatedApt, session.profile.id);
      }
    }

    this.appendAudit(state, 'transactions', createdTx.id, 'INSERT', null, createdTx, session.profile.id);
    this.writeState(state, [
      'transactions',
      'cashflow_ledger',
      'products',
      'bhp_items',
      'appointments',
    ]);
    return createdTx;
  }

  async cancelTransaction(
    session: ClinicSessionState,
    transactionId: string,
  ): Promise<TransactionRecord> {
    if (!session.profile || !['superuser', 'admin'].includes(session.profile.role)) {
      throw new Error('Hanya Admin atau Superuser yang dapat membatalkan transaksi.');
    }
    const state = this.readState();
    const idx = state.transactions.findIndex((t) => t.id === transactionId);
    const existing = idx !== -1 ? state.transactions[idx] : undefined;
    if (!existing) throw new Error('Transaksi tidak ditemukan.');

    const updated: TransactionRecord = { ...existing, payment_status: 'cancelled' };
    state.transactions[idx] = updated;
    this.appendAudit(
      state,
      'transactions',
      updated.id,
      'UPDATE',
      existing,
      updated,
      session.profile.id,
    );
    this.writeState(state, 'transactions');
    return updated;
  }

  async listCashflowLedger(): Promise<CashflowLedgerEntry[]> {
    return [...this.readState().cashflow_ledger].sort((a, b) =>
      b.entry_datetime.localeCompare(a.entry_datetime),
    );
  }

  async listAuditLogs(requesterRole: UserRole): Promise<AuditLogEntry[]> {
    if (requesterRole !== 'superuser') {
      throw new Error('Audit trail hanya dapat diakses oleh Superuser.');
    }
    return [...this.readState().audit_logs].sort((a, b) =>
      b.performed_at.localeCompare(a.performed_at),
    );
  }

  async listStaffFeeRules(): Promise<StaffFeeRule[]> {
    return [...this.readState().staff_fee_rules];
  }

  async saveStaffFeeRule(
    requesterRole: UserRole,
    input: StaffFeeRuleInput,
    id?: string,
  ): Promise<StaffFeeRule> {
    if (requesterRole !== 'superuser' && requesterRole !== 'admin') {
      throw new Error('Hanya Admin atau Superuser yang dapat mengatur skema fee karyawan.');
    }
    const parsed = enforceStaffFeeSchemeConstraints(StaffFeeRuleInputSchema.parse(input));
    const state = this.readState();
    const now = new Date().toISOString();
    const actor = this.getSessionUserId();

    const targetIdx = id
      ? state.staff_fee_rules.findIndex((r) => r.id === id)
      : state.staff_fee_rules.findIndex(
          (r) => r.staff_role === parsed.staff_role && r.staff_id === parsed.staff_id,
        );

    if (targetIdx !== -1) {
      const existing = state.staff_fee_rules[targetIdx]!;
      const updated: StaffFeeRule = {
        ...existing,
        ...parsed,
        updated_at: now,
      };
      state.staff_fee_rules[targetIdx] = updated;
      this.appendAudit(state, 'staff_fee_rules', updated.id, 'UPDATE', existing, updated, actor);
      this.writeState(state, 'staff_fees');
      return updated;
    }

    const created: StaffFeeRule = {
      id: createId(),
      ...parsed,
      created_at: now,
      updated_at: now,
    };
    state.staff_fee_rules.push(created);
    this.appendAudit(state, 'staff_fee_rules', created.id, 'INSERT', null, created, actor);
    this.writeState(state, 'staff_fees');
    return created;
  }

  async deleteStaffFeeRule(requesterRole: UserRole, id: string): Promise<void> {
    if (requesterRole !== 'superuser' && requesterRole !== 'admin') {
      throw new Error('Hanya Admin atau Superuser yang dapat menghapus aturan fee karyawan.');
    }
    this.deleteById('staff_fee_rules', id, 'staff_fees');
  }

  async applyRoleFeeDefaults(
    requesterRole: UserRole,
    params: {
      staffRole: StaffFeeRole;
      salaryScheme?: SalaryScheme;
      baseMonthlySalary?: number;
      treatmentPct: number;
      productPct: number;
      commissionBasis?: CommissionBasis;
      commissionScope?: CommissionScope;
      applyPpn?: boolean;
      ppnPct?: number;
      applyPph?: boolean;
      pphPct?: number;
    },
  ): Promise<StaffFeeRule[]> {
    if (requesterRole !== 'superuser' && requesterRole !== 'admin') {
      throw new Error('Hanya Admin atau Superuser yang dapat mengubah persentase komisi masal.');
    }
    if (params.treatmentPct < 0 || params.treatmentPct > 100 || params.productPct < 0 || params.productPct > 100) {
      throw new Error('Persentase komisi harus antara 0% hingga 100%.');
    }
    const state = this.readState();
    const now = new Date().toISOString();
    const actor = this.getSessionUserId();

    const members =
      params.staffRole === 'doctor'
        ? state.doctors.filter((d) => d.is_active).map((d) => ({ id: d.id, name: d.full_name }))
        : params.staffRole === 'nurse'
          ? state.nurses.filter((n) => n.is_active).map((n) => ({ id: n.id, name: n.full_name }))
          : state.admins.filter((a) => a.is_active).map((a) => ({ id: a.id, name: a.full_name }));

    const result: StaffFeeRule[] = [];
    for (const member of members) {
      const idx = state.staff_fee_rules.findIndex(
        (r) => r.staff_role === params.staffRole && r.staff_id === member.id,
      );
      if (idx !== -1) {
        const existing = state.staff_fee_rules[idx]!;
        const nextScheme = params.salaryScheme ?? existing.salary_scheme;
        const updated: StaffFeeRule = enforceStaffFeeSchemeConstraints({
          ...existing,
          staff_name: member.name,
          salary_scheme: nextScheme,
          base_monthly_salary:
            nextScheme !== 'monthly_net'
              ? 0
              : (params.baseMonthlySalary ?? existing.base_monthly_salary),
          allowance_amount: nextScheme !== 'monthly_net' ? 0 : existing.allowance_amount,
          treatment_commission_pct:
            nextScheme === 'monthly_net' ? 0 : params.treatmentPct,
          product_commission_pct:
            nextScheme === 'monthly_net' ? 0 : params.productPct,
          commission_basis: params.commissionBasis ?? existing.commission_basis,
          commission_scope: params.commissionScope ?? existing.commission_scope,
          apply_ppn: params.applyPpn ?? existing.apply_ppn ?? false,
          ppn_pct:
            params.applyPpn === false
              ? 0
              : (params.ppnPct ?? existing.ppn_pct ?? 0),
          apply_pph: params.applyPph ?? existing.apply_pph ?? false,
          pph_pct:
            params.applyPph === false
              ? 0
              : (params.pphPct ?? existing.pph_pct ?? 0),
          updated_at: now,
        });
        state.staff_fee_rules[idx] = updated;
        result.push(updated);
      } else {
        const nextScheme = params.salaryScheme ?? 'commission_only';
        const created: StaffFeeRule = enforceStaffFeeSchemeConstraints({
          id: createId(),
          staff_id: member.id,
          staff_role: params.staffRole,
          staff_name: member.name,
          salary_scheme: nextScheme,
          base_monthly_salary:
            nextScheme !== 'monthly_net' ? 0 : (params.baseMonthlySalary ?? 0),
          allowance_amount: 0,
          treatment_commission_pct:
            nextScheme === 'monthly_net' ? 0 : params.treatmentPct,
          product_commission_pct:
            nextScheme === 'monthly_net' ? 0 : params.productPct,
          commission_basis: params.commissionBasis ?? 'revenue',
          commission_scope: params.commissionScope ?? 'assigned_only',
          apply_ppn: params.applyPpn ?? false,
          ppn_pct: params.applyPpn ? (params.ppnPct ?? 0) : 0,
          apply_pph: params.applyPph ?? false,
          pph_pct: params.applyPph ? (params.pphPct ?? 0) : 0,
          notes: `Persentase default peran ${params.staffRole}`,
          is_active: true,
          created_at: now,
          updated_at: now,
        });
        state.staff_fee_rules.push(created);
        result.push(created);
      }
    }

    this.appendAudit(
      state,
      'staff_fee_rules',
      members[0]?.id ?? createId(),
      'UPDATE',
      null,
      params,
      actor,
    );
    this.writeState(state, 'staff_fees');
    return result;
  }

  async listStaffFeePayouts(): Promise<StaffFeePayout[]> {
    return [...this.readState().staff_fee_payouts].sort((a, b) =>
      b.created_at.localeCompare(a.created_at),
    );
  }

  async saveStaffFeePayout(
    requesterRole: UserRole,
    actorUserId: string | null,
    input: StaffFeePayoutInput,
  ): Promise<StaffFeePayout> {
    if (requesterRole !== 'superuser' && requesterRole !== 'admin') {
      throw new Error('Hanya Admin atau Superuser yang dapat menerbitkan slip fee karyawan.');
    }
    const parsed = StaffFeePayoutInputSchema.parse(input);
    const state = this.readState();
    const now = new Date();
    const nowIso = now.toISOString();
    const prefix = generateSlipNumber(now, 1).slice(0, 14);
    const seq = state.staff_fee_payouts.filter((p) => p.slip_number.startsWith(prefix)).length + 1;
    const slipNumber = parsed.slip_number || generateSlipNumber(now, seq);

    const created: StaffFeePayout = {
      id: createId(),
      slip_number: slipNumber,
      staff_id: parsed.staff_id,
      staff_role: parsed.staff_role,
      staff_name: parsed.staff_name,
      period_start: parsed.period_start,
      period_end: parsed.period_end,
      salary_scheme: parsed.salary_scheme,
      base_salary_paid: parsed.base_salary_paid,
      allowance_paid: parsed.allowance_paid,
      treatment_sales_base: parsed.treatment_sales_base,
      treatment_commission_pct: parsed.treatment_commission_pct,
      treatment_commission_amount: parsed.treatment_commission_amount,
      product_sales_base: parsed.product_sales_base,
      product_commission_pct: parsed.product_commission_pct,
      product_commission_amount: parsed.product_commission_amount,
      gross_payout: parsed.gross_payout,
      ppn_pct: parsed.ppn_pct,
      ppn_amount: parsed.ppn_amount,
      pph_pct: parsed.pph_pct,
      pph_amount: parsed.pph_amount,
      total_payout: parsed.total_payout,
      status: parsed.status,
      paid_at: parsed.status === 'paid' ? (parsed.paid_at ?? nowIso) : null,
      notes: parsed.notes,
      created_by: actorUserId,
      created_at: nowIso,
    };

    state.staff_fee_payouts.unshift(created);
    if (created.status === 'paid' && created.total_payout > 0) {
      state.cashflow_ledger.unshift({
        id: createId(),
        transaction_id: null,
        entry_datetime: nowIso,
        flow_type: 'outflow_staff_fee',
        payment_method: 'transfer',
        amount: created.total_payout,
        description: `Pembayaran Slip Fee ${created.slip_number} (${created.staff_name})`,
      });
    }

    this.appendAudit(state, 'staff_fee_payouts', created.id, 'INSERT', null, created, actorUserId);
    this.writeState(state, ['staff_fees', 'cashflow_ledger']);
    return created;
  }

  async markStaffFeePayoutPaid(
    requesterRole: UserRole,
    payoutId: string,
    actorUserId: string | null,
  ): Promise<StaffFeePayout> {
    if (requesterRole !== 'superuser' && requesterRole !== 'admin') {
      throw new Error('Hanya Admin atau Superuser yang dapat menyelesaikan pembayaran slip fee.');
    }
    const state = this.readState();
    const idx = state.staff_fee_payouts.findIndex((p) => p.id === payoutId);
    const existing = idx !== -1 ? state.staff_fee_payouts[idx] : undefined;
    if (!existing) throw new Error('Slip fee karyawan tidak ditemukan.');
    if (existing.status === 'paid') return existing;

    const nowIso = new Date().toISOString();
    const updated: StaffFeePayout = {
      ...existing,
      status: 'paid',
      paid_at: nowIso,
    };
    state.staff_fee_payouts[idx] = updated;

    if (updated.total_payout > 0) {
      state.cashflow_ledger.unshift({
        id: createId(),
        transaction_id: null,
        entry_datetime: nowIso,
        flow_type: 'outflow_staff_fee',
        payment_method: 'transfer',
        amount: updated.total_payout,
        description: `Pembayaran Slip Fee ${updated.slip_number} (${updated.staff_name})`,
      });
    }

    this.appendAudit(state, 'staff_fee_payouts', updated.id, 'UPDATE', existing, updated, actorUserId);
    this.writeState(state, ['staff_fees', 'cashflow_ledger']);
    return updated;
  }

  async deleteStaffFeePayout(requesterRole: UserRole, payoutId: string): Promise<void> {
    if (requesterRole !== 'superuser' && requesterRole !== 'admin') {
      throw new Error('Hanya Admin atau Superuser yang dapat menghapus draft slip fee.');
    }
    const state = this.readState();
    const target = state.staff_fee_payouts.find((p) => p.id === payoutId);
    if (!target) return;
    if (target.status === 'paid') {
      throw new Error('Slip fee yang sudah dibayar tidak dapat dihapus demi integritas kas.');
    }
    this.deleteById('staff_fee_payouts', payoutId, 'staff_fees');
  }
}

/**
 * Production Supabase Repository calling PostgreSQL tables & atomic RPCs.
 */
export class SupabaseClinicRepository implements ClinicRepository {
  getMode(): 'supabase' | 'demo' {
    return 'supabase';
  }

  private client() {
    return createBrowserSupabaseClient();
  }

  private async listRows<T>(table: string, orderCol?: string, ascending = true): Promise<T[]> {
    let query = this.client().from(table).select('*');
    if (orderCol) query = query.order(orderCol, { ascending });
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data as T[]) ?? [];
  }

  private async upsertRow<T>(
    table: string,
    payload: Record<string, unknown>,
    id?: string,
  ): Promise<T> {
    const sb = this.client();
    const { data, error } = id
      ? await sb.from(table).update(payload).eq('id', id).select('*').single()
      : await sb.from(table).insert(payload).select('*').single();
    if (error) throw new Error(error.message);
    return data as T;
  }

  private async deleteRow(table: string, id: string): Promise<void> {
    const { error } = await this.client().from(table).delete().eq('id', id);
    if (error) throw new Error(error.message);
  }

  async resetDemoData(): Promise<void> {
    // No-op in production Supabase mode
  }

  async getCurrentSession(): Promise<ClinicSessionState> {
    const supabase = this.client();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { profile: null, doctorDetail: null, patientDetail: null, adminDetail: null, mode: 'supabase' };
    }

    const { data: profileData } = await supabase
      .from('users_profile')
      .select('*')
      .eq('auth_user_id', user.id)
      .single();

    const profile = (profileData as UserProfile | null) ?? null;
    if (!profile) {
      return { profile: null, doctorDetail: null, patientDetail: null, adminDetail: null, mode: 'supabase' };
    }

    let doctorDetail: DoctorDetail | null = null;
    let patientDetail: PatientDetail | null = null;
    let adminDetail: AdminDetail | null = null;

    if (profile.role === 'doctor') {
      const { data } = await supabase
        .from('doctors_detail')
        .select('*')
        .eq('user_id', profile.id)
        .maybeSingle();
      doctorDetail = (data as DoctorDetail | null) ?? null;
    } else if (profile.role === 'patient') {
      const { data } = await supabase
        .from('patients_detail')
        .select('*')
        .eq('user_id', profile.id)
        .maybeSingle();
      patientDetail = (data as PatientDetail | null) ?? null;
    } else if (profile.role === 'admin') {
      const { data } = await supabase
        .from('admins_detail')
        .select('*')
        .eq('user_id', profile.id)
        .maybeSingle();
      adminDetail = (data as AdminDetail | null) ?? null;
    }

    return { profile, doctorDetail, patientDetail, adminDetail, mode: 'supabase' };
  }

  async login(email: string, password: string): Promise<ClinicSessionState> {
    const parsed = LoginSchema.parse({ email: email.trim().toLowerCase(), password });
    const { error } = await this.client().auth.signInWithPassword({
      email: parsed.email,
      password: parsed.password,
    });
    if (error) throw new Error(error.message);
    return this.getCurrentSession();
  }

  async logout(): Promise<void> {
    await this.client().auth.signOut();
  }

  async listVisibleUsers(requesterRole: UserRole): Promise<UserProfile[]> {
    let query = this.client().from('users_profile').select('*');
    if (requesterRole !== 'superuser') query = query.eq('is_hidden', false);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data as UserProfile[]) ?? [];
  }

  async saveUserAccount(
    requesterRole: UserRole,
    input: AccountInput,
    id?: string,
  ): Promise<UserProfile> {
    if (requesterRole !== 'superuser' && requesterRole !== 'admin') {
      throw new Error('Hanya Superuser atau Admin yang dapat mengelola akun.');
    }
    const parsed = AccountInputSchema.parse(input);
    if (requesterRole === 'admin' && parsed.role === 'superuser') {
      throw new Error('Admin tidak memiliki izin menetapkan role Superuser.');
    }
    if (!id) {
      throw new Error(
        'Pembuatan akun baru pada mode Supabase memerlukan Auth Admin provisioning endpoint di backend.',
      );
    }
    return this.upsertRow<UserProfile>(
      'users_profile',
      {
        full_name: parsed.full_name.trim(),
        email: parsed.email.trim().toLowerCase(),
        address: parsed.address.trim(),
        role: parsed.role,
        is_active: parsed.is_active,
      },
      id,
    );
  }

  async deleteUserAccount(
    requesterRole: UserRole,
    id: string,
    currentUserId?: string,
  ): Promise<void> {
    if (requesterRole !== 'superuser' && requesterRole !== 'admin') {
      throw new Error('Hanya Superuser atau Admin yang dapat menghapus akun.');
    }
    if (currentUserId && id === currentUserId) {
      throw new Error('Tidak dapat menghapus akun yang sedang digunakan.');
    }
    return this.deleteRow('users_profile', id);
  }

  async updateThemeConfig(userId: string, config: ThemeConfig): Promise<UserProfile> {
    return this.upsertRow<UserProfile>(
      'users_profile',
      { theme_config: ThemeConfigSchema.parse(config) },
      userId,
    );
  }

  async updateMenuOrder(userId: string, order: MenuKey[]): Promise<UserProfile> {
    return this.upsertRow<UserProfile>(
      'users_profile',
      { menu_order: MenuOrderSchema.parse(order) },
      userId,
    );
  }

  async changeOwnPassword(_userId: string, input: ChangePasswordInput): Promise<void> {
    const parsed = ChangePasswordSchema.parse(input);
    const { error } = await this.client().auth.updateUser({ password: parsed.new_password });
    if (error) throw new Error(error.message);
  }

  async superuserResetPassword(
    requesterRole: UserRole,
    input: SuperuserResetPasswordInput,
  ): Promise<void> {
    if (requesterRole !== 'superuser') {
      throw new Error('Hanya Superuser yang dapat mereset password akun lain.');
    }
    SuperuserResetPasswordSchema.parse(input);
    throw new Error(
      'Reset password lintas akun pada Supabase memerlukan Admin Service Role endpoint di backend.',
    );
  }

  async updateOwnPatientProfile(
    userId: string,
    patch: Pick<PatientInput, 'full_name' | 'phone' | 'address' | 'allergies' | 'skin_type'>,
  ): Promise<PatientDetail> {
    const supabase = this.client();
    await supabase.from('users_profile').update({ full_name: patch.full_name }).eq('id', userId);
    const { data, error } = await supabase
      .from('patients_detail')
      .update({
        phone: patch.phone,
        address: patch.address,
        allergies: patch.allergies,
        skin_type: patch.skin_type,
      })
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as PatientDetail;
  }

  async listRbacPermissions(): Promise<RbacPermission[]> {
    return this.listRows<RbacPermission>('rbac_permissions');
  }

  async updateRbacPermission(
    requesterRole: UserRole,
    permission: RbacPermission,
  ): Promise<RbacPermission> {
    const canManageRole =
      requesterRole === 'superuser' ||
      (requesterRole === 'admin' &&
        (permission.role === 'doctor' || permission.role === 'patient'));
    if (!canManageRole) {
      throw new Error('Hanya Superuser yang dapat mengubah matriks RBAC untuk role tersebut.');
    }
    const { data, error } = await this.client()
      .from('rbac_permissions')
      .upsert(permission, { onConflict: 'role,module_key' })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as RbacPermission;
  }

  async listDoctors(): Promise<DoctorDetail[]> {
    const { data, error } = await this.client()
      .from('doctors_detail')
      .select('*, users_profile(full_name, email)')
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return ((data ?? []) as Array<DoctorDetail & { users_profile?: { full_name?: string; email?: string } }>).map(
      (row) => ({
        ...row,
        full_name: row.users_profile?.full_name ?? row.full_name ?? 'Dokter',
        email: row.email ?? row.users_profile?.email ?? '',
      }),
    );
  }

  async saveDoctor(input: DoctorInput, id?: string): Promise<DoctorDetail> {
    const parsed = DoctorInputSchema.parse(input);
    if (!id) {
      throw new Error('Pembuatan akun dokter baru memerlukan provisioning Auth user di Supabase.');
    }
    return this.upsertRow<DoctorDetail>(
      'doctors_detail',
      {
        title: parsed.title ?? null,
        str_number: parsed.str_number,
        sip_number: parsed.sip_number,
        specialization: parsed.specialization,
        competencies: parsed.competencies,
        phone: parsed.phone,
        email: parsed.email,
        is_active: parsed.is_active,
      },
      id,
    );
  }

  async deleteDoctor(id: string): Promise<void> {
    return this.deleteRow('doctors_detail', id);
  }

  async listAdmins(): Promise<AdminDetail[]> {
    const { data, error } = await this.client()
      .from('admins_detail')
      .select('*, users_profile!inner(full_name, email, is_hidden)')
      .eq('users_profile.is_hidden', false);
    if (error) throw new Error(error.message);
    return ((data ?? []) as Array<AdminDetail & { users_profile?: { full_name?: string; email?: string } }>).map(
      (row) => ({
        ...row,
        full_name: row.users_profile?.full_name ?? row.full_name ?? 'Admin',
        email: row.email ?? row.users_profile?.email ?? '',
      }),
    );
  }

  async saveAdmin(input: AdminInput, id?: string): Promise<AdminDetail> {
    const parsed = AdminInputSchema.parse(input);
    if (!id) {
      throw new Error('Pembuatan akun admin baru memerlukan provisioning Auth user di Supabase.');
    }
    return this.upsertRow<AdminDetail>(
      'admins_detail',
      {
        position: parsed.position,
        shift: parsed.shift,
        phone: parsed.phone,
        email: parsed.email,
        is_active: parsed.is_active,
      },
      id,
    );
  }

  async deleteAdmin(id: string): Promise<void> {
    return this.deleteRow('admins_detail', id);
  }

  async listNurses(): Promise<NurseDetail[]> {
    return this.listRows<NurseDetail>('nurses_detail', 'full_name', true);
  }

  async saveNurse(input: NurseInput, id?: string): Promise<NurseDetail> {
    return this.upsertRow<NurseDetail>('nurses_detail', NurseInputSchema.parse(input), id);
  }

  async deleteNurse(id: string): Promise<void> {
    return this.deleteRow('nurses_detail', id);
  }

  async listPatients(): Promise<PatientDetail[]> {
    const { data, error } = await this.client()
      .from('patients_detail')
      .select('*, users_profile(full_name, email)')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return ((data ?? []) as Array<PatientDetail & { users_profile?: { full_name?: string; email?: string } }>).map(
      (row) => ({
        ...row,
        full_name: row.users_profile?.full_name ?? row.full_name ?? 'Pasien',
        email: row.users_profile?.email ?? row.email ?? '',
      }),
    );
  }

  async savePatient(input: PatientInput, id?: string): Promise<PatientDetail> {
    const parsed = PatientInputSchema.parse(input);
    if (!id) {
      throw new Error('Pembuatan akun pasien baru memerlukan provisioning Auth user di Supabase.');
    }
    return this.upsertRow<PatientDetail>(
      'patients_detail',
      {
        birth_date: parsed.birth_date,
        gender: parsed.gender,
        phone: parsed.phone,
        address: parsed.address,
        allergies: parsed.allergies,
        skin_type: parsed.skin_type,
        clinical_notes: parsed.clinical_notes,
        is_active: parsed.is_active,
      },
      id,
    );
  }

  async deletePatient(id: string): Promise<void> {
    return this.deleteRow('patients_detail', id);
  }

  async listTreatmentCategories(): Promise<TreatmentCategoryItem[]> {
    return this.listRows<TreatmentCategoryItem>('treatment_categories', 'name', true);
  }

  async saveTreatmentCategory(
    input: TreatmentCategoryInput,
    id?: string,
  ): Promise<TreatmentCategoryItem> {
    return this.upsertRow<TreatmentCategoryItem>(
      'treatment_categories',
      TreatmentCategoryInputSchema.parse(input),
      id,
    );
  }

  async deleteTreatmentCategory(id: string): Promise<void> {
    return this.deleteRow('treatment_categories', id);
  }

  async listTreatments(): Promise<Treatment[]> {
    return this.listRows<Treatment>('treatments', 'category', true);
  }

  async saveTreatment(input: TreatmentInput, id?: string): Promise<Treatment> {
    return this.upsertRow<Treatment>('treatments', TreatmentInputSchema.parse(input), id);
  }

  async deleteTreatment(id: string): Promise<void> {
    return this.deleteRow('treatments', id);
  }

  async listProductCategories(): Promise<ProductCategory[]> {
    return this.listRows<ProductCategory>('product_categories', 'name', true);
  }

  async saveProductCategory(input: ProductCategoryInput, id?: string): Promise<ProductCategory> {
    return this.upsertRow<ProductCategory>(
      'product_categories',
      ProductCategoryInputSchema.parse(input),
      id,
    );
  }

  async deleteProductCategory(id: string): Promise<void> {
    return this.deleteRow('product_categories', id);
  }

  async listProducts(): Promise<Product[]> {
    return this.listRows<Product>('products', 'name', true);
  }

  async saveProduct(input: ProductInput, id?: string): Promise<Product> {
    return this.upsertRow<Product>('products', ProductInputSchema.parse(input), id);
  }

  async deleteProduct(id: string): Promise<void> {
    return this.deleteRow('products', id);
  }

  async listBhpItems(): Promise<BhpItem[]> {
    return this.listRows<BhpItem>('bhp_items', 'name', true);
  }

  async saveBhpItem(input: BhpInput, id?: string): Promise<BhpItem> {
    return this.upsertRow<BhpItem>('bhp_items', BhpInputSchema.parse(input), id);
  }

  async deleteBhpItem(id: string): Promise<void> {
    return this.deleteRow('bhp_items', id);
  }

  async listAdditionalFeeTypes(): Promise<AdditionalFeeType[]> {
    return this.listRows<AdditionalFeeType>('additional_fee_types', 'name', true);
  }

  async saveAdditionalFeeType(
    requesterRole: UserRole,
    input: AdditionalFeeInput,
    id?: string,
  ): Promise<AdditionalFeeType> {
    if (requesterRole !== 'superuser') {
      throw new Error('Hanya Superuser yang dapat mengubah komponen biaya tambahan.');
    }
    return this.upsertRow<AdditionalFeeType>(
      'additional_fee_types',
      AdditionalFeeInputSchema.parse(input),
      id,
    );
  }

  async deleteAdditionalFeeType(requesterRole: UserRole, id: string): Promise<void> {
    if (requesterRole !== 'superuser') {
      throw new Error('Hanya Superuser yang dapat menghapus komponen biaya tambahan.');
    }
    return this.deleteRow('additional_fee_types', id);
  }

  async listDoctorSchedules(): Promise<DoctorSchedule[]> {
    return this.listRows<DoctorSchedule>('doctor_schedules', 'practice_date', true);
  }

  async saveDoctorSchedule(input: DoctorScheduleInput, id?: string): Promise<DoctorSchedule> {
    return this.upsertRow<DoctorSchedule>(
      'doctor_schedules',
      DoctorScheduleInputSchema.parse(input),
      id,
    );
  }

  async toggleScheduleStatus(id: string, status: 'available' | 'closed'): Promise<DoctorSchedule> {
    return this.upsertRow<DoctorSchedule>('doctor_schedules', { status }, id);
  }

  async deleteDoctorSchedule(id: string): Promise<void> {
    return this.deleteRow('doctor_schedules', id);
  }

  async getAvailableDoctorSlots(doctorId: string, date: string): Promise<AvailableSlot[]> {
    const { data, error } = await this.client().rpc('get_available_doctor_slots', {
      p_doctor_id: doctorId,
      p_date: date,
    });
    if (error) throw new Error(error.message);
    return (data as AvailableSlot[]) ?? [];
  }

  async listAppointmentsForRole(_session: ClinicSessionState): Promise<AppointmentEnriched[]> {
    const { data, error } = await this.client()
      .from('appointments')
      .select(
        '*, doctors_detail(specialization, users_profile(full_name)), patients_detail(mr_number, allergies, skin_type, phone, users_profile(full_name)), treatments(name, base_price)',
      )
      .order('appointment_date', { ascending: false });
    if (error) throw new Error(error.message);
    interface RawApt extends Appointment {
      doctors_detail?: { specialization?: string; users_profile?: { full_name?: string } };
      patients_detail?: {
        mr_number?: string;
        allergies?: string;
        skin_type?: string;
        phone?: string;
        users_profile?: { full_name?: string };
      };
      treatments?: { name?: string; base_price?: number } | null;
    }
    return ((data ?? []) as RawApt[]).map((row) => ({
      ...row,
      doctor_name: row.doctors_detail?.users_profile?.full_name ?? 'Dokter',
      doctor_specialization: row.doctors_detail?.specialization ?? '-',
      patient_name: row.patients_detail?.users_profile?.full_name ?? 'Pasien',
      patient_mr_number: row.patients_detail?.mr_number ?? '-',
      patient_allergies: row.patients_detail?.allergies ?? 'Tidak ada',
      patient_skin_type: row.patients_detail?.skin_type ?? '-',
      patient_phone: row.patients_detail?.phone ?? '-',
      treatment_name: row.treatments?.name ?? null,
      treatment_price: row.treatments?.base_price ?? null,
    }));
  }

  async createBookingAtomic(
    _session: ClinicSessionState,
    input: CreateBookingInput,
  ): Promise<Appointment> {
    const parsed = CreateBookingInputSchema.parse(input);
    const { data, error } = await this.client().rpc('create_booking_atomic', {
      p_schedule_id: parsed.schedule_id,
      p_doctor_id: parsed.doctor_id,
      p_patient_id: parsed.patient_id,
      p_treatment_id: parsed.treatment_id,
      p_appointment_date: parsed.appointment_date,
      p_start_time: parsed.start_time,
      p_end_time: parsed.end_time,
      p_notes: parsed.notes,
    });
    if (error) throw new Error(error.message);
    return data as Appointment;
  }

  async updateAppointmentStatus(
    _session: ClinicSessionState,
    appointmentId: string,
    status: AppointmentStatus,
  ): Promise<Appointment> {
    return this.upsertRow<Appointment>('appointments', { status }, appointmentId);
  }

  async listTransactionsForRole(): Promise<TransactionRecord[]> {
    const { data, error } = await this.client()
      .from('transactions')
      .select(
        '*, items:transaction_items(*), bhp_usages:transaction_bhp_usages(*), additional_fees:transaction_additional_fees(*)',
      )
      .order('transaction_datetime', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as TransactionRecord[]) ?? [];
  }

  async finalizeTransactionAtomic(
    _session: ClinicSessionState,
    input: FinalizeTransactionInput,
  ): Promise<TransactionRecord> {
    const parsed = FinalizeTransactionInputSchema.parse(input);
    const { data, error } = await this.client().rpc('finalize_transaction_atomic', {
      p_payload: parsed,
    });
    if (error) throw new Error(error.message);
    return data as TransactionRecord;
  }

  async cancelTransaction(
    _session: ClinicSessionState,
    transactionId: string,
  ): Promise<TransactionRecord> {
    return this.upsertRow<TransactionRecord>(
      'transactions',
      { payment_status: 'cancelled' },
      transactionId,
    );
  }

  async listCashflowLedger(): Promise<CashflowLedgerEntry[]> {
    return this.listRows<CashflowLedgerEntry>('cashflow_ledger', 'entry_datetime', false);
  }

  async listAuditLogs(requesterRole: UserRole): Promise<AuditLogEntry[]> {
    if (requesterRole !== 'superuser') {
      throw new Error('Audit trail hanya dapat diakses oleh Superuser.');
    }
    const { data, error } = await this.client()
      .from('audit_logs')
      .select('*')
      .order('performed_at', { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    return (data as AuditLogEntry[]) ?? [];
  }

  async listStaffFeeRules(): Promise<StaffFeeRule[]> {
    return this.listRows<StaffFeeRule>('staff_fee_rules', 'staff_name', true);
  }

  async saveStaffFeeRule(
    requesterRole: UserRole,
    input: StaffFeeRuleInput,
    id?: string,
  ): Promise<StaffFeeRule> {
    if (requesterRole !== 'superuser' && requesterRole !== 'admin') {
      throw new Error('Hanya Admin atau Superuser yang dapat mengatur skema fee karyawan.');
    }
    const parsed = enforceStaffFeeSchemeConstraints(StaffFeeRuleInputSchema.parse(input));
    const payload = { ...parsed, updated_at: new Date().toISOString() };
    if (id) {
      return this.upsertRow<StaffFeeRule>('staff_fee_rules', payload, id);
    }
    const { data, error } = await this.client()
      .from('staff_fee_rules')
      .upsert(payload, { onConflict: 'staff_role,staff_id' })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as StaffFeeRule;
  }

  async deleteStaffFeeRule(requesterRole: UserRole, id: string): Promise<void> {
    if (requesterRole !== 'superuser' && requesterRole !== 'admin') {
      throw new Error('Hanya Admin atau Superuser yang dapat menghapus aturan fee.');
    }
    return this.deleteRow('staff_fee_rules', id);
  }

  async applyRoleFeeDefaults(
    requesterRole: UserRole,
    params: {
      staffRole: StaffFeeRole;
      salaryScheme?: SalaryScheme;
      baseMonthlySalary?: number;
      treatmentPct: number;
      productPct: number;
      commissionBasis?: CommissionBasis;
      commissionScope?: CommissionScope;
      applyPpn?: boolean;
      ppnPct?: number;
      applyPph?: boolean;
      pphPct?: number;
    },
  ): Promise<StaffFeeRule[]> {
    if (requesterRole !== 'superuser' && requesterRole !== 'admin') {
      throw new Error('Hanya Admin atau Superuser yang dapat mengubah persentase masal.');
    }
    const existingRules = await this.listStaffFeeRules();
    const members =
      params.staffRole === 'doctor'
        ? (await this.listDoctors()).filter((d) => d.is_active).map((d) => ({ id: d.id, name: d.full_name }))
        : params.staffRole === 'nurse'
          ? (await this.listNurses()).filter((n) => n.is_active).map((n) => ({ id: n.id, name: n.full_name }))
          : (await this.listAdmins()).filter((a) => a.is_active).map((a) => ({ id: a.id, name: a.full_name }));

    const saved: StaffFeeRule[] = [];
    for (const member of members) {
      const prev = existingRules.find(
        (r) => r.staff_role === params.staffRole && r.staff_id === member.id,
      );
      const nextScheme = params.salaryScheme ?? prev?.salary_scheme ?? 'commission_only';
      const updated = await this.saveStaffFeeRule(
        requesterRole,
        {
          staff_id: member.id,
          staff_role: params.staffRole,
          staff_name: member.name,
          salary_scheme: nextScheme,
          base_monthly_salary:
            nextScheme !== 'monthly_net'
              ? 0
              : (params.baseMonthlySalary ?? prev?.base_monthly_salary ?? 0),
          allowance_amount: nextScheme !== 'monthly_net' ? 0 : (prev?.allowance_amount ?? 0),
          treatment_commission_pct:
            nextScheme === 'monthly_net' ? 0 : params.treatmentPct,
          product_commission_pct:
            nextScheme === 'monthly_net' ? 0 : params.productPct,
          commission_basis: params.commissionBasis ?? prev?.commission_basis ?? 'revenue',
          commission_scope: params.commissionScope ?? prev?.commission_scope ?? 'assigned_only',
          apply_ppn: params.applyPpn ?? prev?.apply_ppn ?? false,
          ppn_pct: params.applyPpn === false ? 0 : (params.ppnPct ?? prev?.ppn_pct ?? 0),
          apply_pph: params.applyPph ?? prev?.apply_pph ?? false,
          pph_pct: params.applyPph === false ? 0 : (params.pphPct ?? prev?.pph_pct ?? 0),
          notes: prev?.notes ?? '',
          is_active: prev?.is_active ?? true,
        },
        prev?.id,
      );
      saved.push(updated);
    }
    return saved;
  }

  async listStaffFeePayouts(): Promise<StaffFeePayout[]> {
    return this.listRows<StaffFeePayout>('staff_fee_payouts', 'created_at', false);
  }

  async saveStaffFeePayout(
    requesterRole: UserRole,
    actorUserId: string | null,
    input: StaffFeePayoutInput,
  ): Promise<StaffFeePayout> {
    if (requesterRole !== 'superuser' && requesterRole !== 'admin') {
      throw new Error('Hanya Admin atau Superuser yang dapat menerbitkan slip fee karyawan.');
    }
    const parsed = StaffFeePayoutInputSchema.parse(input);
    const existing = await this.listStaffFeePayouts();
    const now = new Date();
    const slipNumber = parsed.slip_number || generateSlipNumber(now, existing.length + 1);
    const created = await this.upsertRow<StaffFeePayout>('staff_fee_payouts', {
      ...parsed,
      slip_number: slipNumber,
      paid_at: parsed.status === 'paid' ? (parsed.paid_at ?? now.toISOString()) : null,
      created_by: actorUserId,
    });
    if (created.status === 'paid' && created.total_payout > 0) {
      await this.upsertRow('cashflow_ledger', {
        transaction_id: null,
        entry_datetime: now.toISOString(),
        flow_type: 'outflow_staff_fee',
        payment_method: 'transfer',
        amount: created.total_payout,
        description: `Pembayaran Slip Fee ${created.slip_number} (${created.staff_name})`,
      });
    }
    return created;
  }

  async markStaffFeePayoutPaid(
    requesterRole: UserRole,
    payoutId: string,
  ): Promise<StaffFeePayout> {
    if (requesterRole !== 'superuser' && requesterRole !== 'admin') {
      throw new Error('Hanya Admin atau Superuser yang dapat menyelesaikan pembayaran slip fee.');
    }
    const nowIso = new Date().toISOString();
    const updated = await this.upsertRow<StaffFeePayout>(
      'staff_fee_payouts',
      { status: 'paid', paid_at: nowIso },
      payoutId,
    );
    if (updated.total_payout > 0) {
      await this.upsertRow('cashflow_ledger', {
        transaction_id: null,
        entry_datetime: nowIso,
        flow_type: 'outflow_staff_fee',
        payment_method: 'transfer',
        amount: updated.total_payout,
        description: `Pembayaran Slip Fee ${updated.slip_number} (${updated.staff_name})`,
      });
    }
    return updated;
  }

  async deleteStaffFeePayout(requesterRole: UserRole, payoutId: string): Promise<void> {
    if (requesterRole !== 'superuser' && requesterRole !== 'admin') {
      throw new Error('Hanya Admin atau Superuser yang dapat menghapus draft slip fee.');
    }
    return this.deleteRow('staff_fee_payouts', payoutId);
  }
}

let singletonRepo: ClinicRepository | null = null;

export function getClinicRepository(): ClinicRepository {
  if (!singletonRepo) {
    singletonRepo = isSupabaseConfigured()
      ? new SupabaseClinicRepository()
      : new LocalDemoClinicRepository();
  }
  return singletonRepo;
}
