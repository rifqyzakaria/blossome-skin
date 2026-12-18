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
  MarketingInputSchema,
  MenuOrderSchema,
  NurseInputSchema,
  PatientInputSchema,
  ProductCategoryInputSchema,
  ProductInputSchema,
  StaffFeePayoutInputSchema,
  StaffFeeRuleInputSchema,
  StockAdjustmentInputSchema,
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
  type ClinicNotification,
  type CommissionBasis,
  type CommissionScope,
  type CreateBookingInput,
  type DoctorDetail,
  type DoctorInput,
  type DoctorSchedule,
  type DoctorScheduleInput,
  type FinalizeTransactionInput,
  type MarketingDetail,
  type MarketingInput,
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
  type StockAdjustmentInput,
  type StockMovement,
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
  buildDefaultUsername,
  normalizePhone,
  normalizeUsername,
} from '@/lib/utils/identifier';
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

/** Ensures strict separation between monthly net salary, percentage commission, and per-patient referral schemes. */
function enforceStaffFeeSchemeConstraints<
  T extends {
    salary_scheme: SalaryScheme;
    base_monthly_salary: number;
    allowance_amount: number;
    treatment_commission_pct: number;
    product_commission_pct: number;
    patient_referral_fee?: number;
  },
>(rule: T): T {
  const isMonthlyNet = rule.salary_scheme === 'monthly_net';
  const isReferral = rule.salary_scheme === 'per_patient_referral';
  return {
    ...rule,
    base_monthly_salary: isMonthlyNet ? rule.base_monthly_salary : 0,
    allowance_amount: isMonthlyNet ? rule.allowance_amount : 0,
    treatment_commission_pct: isMonthlyNet || isReferral ? 0 : rule.treatment_commission_pct,
    product_commission_pct: isMonthlyNet || isReferral ? 0 : rule.product_commission_pct,
    patient_referral_fee: isReferral ? (rule.patient_referral_fee ?? 0) : 0,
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
  | 'stock_movements'
  | 'notifications'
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
  login(identifier: string, password: string): Promise<ClinicSessionState>;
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

  listMarketers(): Promise<MarketingDetail[]>;
  saveMarketer(input: MarketingInput, id?: string): Promise<MarketingDetail>;
  deleteMarketer(id: string): Promise<void>;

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

  listStockMovements(limit?: number): Promise<StockMovement[]>;
  adjustInventoryStock(
    session: ClinicSessionState,
    input: StockAdjustmentInput,
  ): Promise<{ stock_before: number; stock_after: number; movement: StockMovement }>;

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
    options?: { nurseId?: string | null },
  ): Promise<Appointment>;

  // Notifications
  listNotificationsForSession(session: ClinicSessionState): Promise<ClinicNotification[]>;
  markNotificationRead(id: string): Promise<void>;
  markAllNotificationsRead(session: ClinicSessionState): Promise<void>;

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
      patientReferralFee?: number;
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
    if (!Array.isArray(raw.marketers)) {
      raw.marketers = seed.marketers;
    }
    if (!Array.isArray(raw.notifications)) {
      raw.notifications = seed.notifications;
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
      min_stock: typeof b.min_stock === 'number' ? b.min_stock : 10,
    }));
    if (!Array.isArray(raw.stock_movements)) {
      raw.stock_movements = seed.stock_movements;
    }
    raw.additional_fee_types = raw.additional_fee_types.map((f) => ({
      ...f,
      cost_price: typeof f.cost_price === 'number' ? f.cost_price : (seedFeeCost.get(f.id) ?? 0),
    }));

    raw.staff_fee_rules = raw.staff_fee_rules.map((r) => ({
      ...r,
      patient_referral_fee:
        typeof r.patient_referral_fee === 'number' ? r.patient_referral_fee : 0,
      apply_ppn: typeof r.apply_ppn === 'boolean' ? r.apply_ppn : false,
      ppn_pct: typeof r.ppn_pct === 'number' ? r.ppn_pct : 0,
      apply_pph: typeof r.apply_pph === 'boolean' ? r.apply_pph : false,
      pph_pct: typeof r.pph_pct === 'number' ? r.pph_pct : 0,
    }));

    raw.staff_fee_payouts = raw.staff_fee_payouts.map((p) => ({
      ...p,
      referral_patient_count:
        typeof p.referral_patient_count === 'number' ? p.referral_patient_count : 0,
      patient_referral_fee:
        typeof p.patient_referral_fee === 'number' ? p.patient_referral_fee : 0,
      referral_fee_amount:
        typeof p.referral_fee_amount === 'number' ? p.referral_fee_amount : 0,
      gross_payout: typeof p.gross_payout === 'number' ? p.gross_payout : p.total_payout,
      ppn_pct: typeof p.ppn_pct === 'number' ? p.ppn_pct : 0,
      ppn_amount: typeof p.ppn_amount === 'number' ? p.ppn_amount : 0,
      pph_pct: typeof p.pph_pct === 'number' ? p.pph_pct : 0,
      pph_amount: typeof p.pph_amount === 'number' ? p.pph_amount : 0,
    }));

    raw.patients = (raw.patients ?? []).map((p) => ({
      ...p,
      referred_by_marketing_id: p.referred_by_marketing_id ?? null,
    }));

    raw.appointments = (raw.appointments ?? []).map((a) => ({
      ...a,
      nurse_id: a.nurse_id ?? null,
      started_at: a.started_at ?? null,
      treatment_completed_at: a.treatment_completed_at ?? null,
      closed_at: a.closed_at ?? null,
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
        marketing_id: tx.marketing_id ?? null,
        item_cost_total:
          typeof tx.item_cost_total === 'number'
            ? tx.item_cost_total
            : sumMoney(items.map((i) => i.line_cost_total)),
        items,
      };
    });

    const seedProfileMap = new Map(seed.profiles.map((sp) => [sp.id, sp]));
    raw.profiles = raw.profiles.map((p) => {
      const seedProf = seedProfileMap.get(p.id);
      const nextMenu = Array.isArray(p.menu_order) ? [...p.menu_order] : [...DEFAULT_MENU];
      if (p.role !== 'patient' && p.role !== 'nurse' && !nextMenu.includes('staff_fees')) {
        const reportsIdx = nextMenu.indexOf('reports');
        if (reportsIdx >= 0) nextMenu.splice(reportsIdx, 0, 'staff_fees');
        else nextMenu.push('staff_fees');
      }
      return {
        ...p,
        username:
          typeof p.username === 'string' && p.username.length > 0
            ? p.username
            : (seedProf?.username ?? buildDefaultUsername(p.email, p.full_name)),
        phone:
          typeof p.phone === 'string' && p.phone.length > 0
            ? p.phone
            : (seedProf?.phone ?? ''),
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
    phone = '',
    username?: string,
  ): string {
    const userId = createId();
    const resolvedUsername =
      username && username.trim().length > 0
        ? normalizeUsername(username)
        : buildDefaultUsername(email, fullName);
    state.profiles.push({
      id: userId,
      auth_user_id: createId(),
      full_name: fullName,
      username: resolvedUsername,
      email,
      phone: phone ? normalizePhone(phone) : '',
      address,
      role,
      is_hidden: false,
      theme_config: { ...DEFAULT_THEME },
      menu_order:
        role === 'patient'
          ? ['dashboard', 'appointment', 'transaction', 'settings']
          : role === 'nurse'
            ? ['dashboard', 'appointment', 'staff_fees', 'settings']
            : role === 'marketing'
              ? ['dashboard', 'appointment', 'transaction', 'staff_fees', 'master', 'settings']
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

  private deleteById<K extends 'doctors' | 'admins' | 'nurses' | 'marketers' | 'patients' | 'treatment_categories' | 'treatments' | 'product_categories' | 'products' | 'bhp_items' | 'additional_fee_types' | 'staff_fee_rules' | 'staff_fee_payouts'>(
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
      return {
        profile: null,
        doctorDetail: null,
        nurseDetail: null,
        marketingDetail: null,
        patientDetail: null,
        adminDetail: null,
        mode: 'demo',
      };
    }
    const profile = state.profiles.find((p) => p.id === userId && p.is_active) ?? null;
    if (!profile) {
      this.setSessionUserId(null);
      return {
        profile: null,
        doctorDetail: null,
        nurseDetail: null,
        marketingDetail: null,
        patientDetail: null,
        adminDetail: null,
        mode: 'demo',
      };
    }
    return {
      profile,
      doctorDetail:
        profile.role === 'doctor' ? (state.doctors.find((d) => d.user_id === profile.id) ?? null) : null,
      nurseDetail:
        profile.role === 'nurse' ? (state.nurses.find((n) => n.user_id === profile.id) ?? null) : null,
      marketingDetail:
        profile.role === 'marketing'
          ? (state.marketers.find((m) => m.user_id === profile.id) ?? null)
          : null,
      patientDetail:
        profile.role === 'patient' ? (state.patients.find((p) => p.user_id === profile.id) ?? null) : null,
      adminDetail:
        profile.role === 'admin' || profile.role === 'superuser'
          ? (state.admins.find((a) => a.user_id === profile.id) ?? null)
          : null,
      mode: 'demo',
    };
  }

  async login(identifier: string, password: string): Promise<ClinicSessionState> {
    const parsed = LoginSchema.parse({ identifier: identifier.trim(), password });
    const state = this.readState();
    const rawId = parsed.identifier.trim();
    const lowerId = rawId.toLowerCase();
    const normalizedPhoneId = normalizePhone(rawId);

    const findPhoneMatch = (profile: UserProfile): boolean => {
      if (!normalizedPhoneId || normalizedPhoneId.length < 8) return false;
      if (profile.phone && normalizePhone(profile.phone) === normalizedPhoneId) return true;
      const doc = state.doctors.find((d) => d.user_id === profile.id);
      if (doc && normalizePhone(doc.phone) === normalizedPhoneId) return true;
      const adm = state.admins.find((a) => a.user_id === profile.id);
      if (adm && normalizePhone(adm.phone) === normalizedPhoneId) return true;
      const nrs = state.nurses.find((n) => n.user_id === profile.id);
      if (nrs && normalizePhone(nrs.phone) === normalizedPhoneId) return true;
      const mkt = state.marketers.find((m) => m.user_id === profile.id);
      if (mkt && normalizePhone(mkt.phone) === normalizedPhoneId) return true;
      const pat = state.patients.find((p) => p.user_id === profile.id);
      if (pat && normalizePhone(pat.phone) === normalizedPhoneId) return true;
      return false;
    };

    const profile = state.profiles.find(
      (p) =>
        p.email.toLowerCase() === lowerId ||
        (p.username && p.username.toLowerCase() === lowerId) ||
        findPhoneMatch(p),
    );
    if (!profile) {
      throw new Error('Akun tidak ditemukan. Periksa username, email, atau no. HP.');
    }
    const cred = state.credentials.find(
      (c) => c.user_id === profile.id && c.password === parsed.password,
    );
    if (!cred) throw new Error('Username, email, no. HP, atau password tidak sesuai.');
    if (!profile.is_active) throw new Error('Akun tidak aktif atau tidak ditemukan.');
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
        phone: profile.phone || '08000000000',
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
        phone: profile.phone || '08000000000',
        email: profile.email,
        is_active: profile.is_active,
        created_at: now,
      });
    } else if (profile.role === 'nurse' && !syncRow(state.nurses.filter((n): n is typeof n & { user_id: string } => Boolean(n.user_id)))) {
      const existingByEmailIdx = state.nurses.findIndex(
        (n) => !n.user_id && n.email?.toLowerCase() === profile.email.toLowerCase(),
      );
      if (existingByEmailIdx !== -1) {
        const cur = state.nurses[existingByEmailIdx]!;
        state.nurses[existingByEmailIdx] = {
          ...cur,
          user_id: profile.id,
          full_name: profile.full_name,
          phone: profile.phone || cur.phone,
          is_active: profile.is_active,
        };
      } else {
        state.nurses.push({
          id: createId(),
          user_id: profile.id,
          full_name: profile.full_name,
          str_number: 'STR-PENDING',
          shift: 'Pagi (08:30 - 16:30 WIB)',
          phone: profile.phone || '08000000000',
          email: profile.email,
          address: profile.address || '-',
          is_active: profile.is_active,
          created_at: now,
        });
      }
    } else if (profile.role === 'marketing' && !syncRow(state.marketers.filter((m): m is typeof m & { user_id: string } => Boolean(m.user_id)))) {
      const existingByEmailIdx = state.marketers.findIndex(
        (m) => !m.user_id && m.email?.toLowerCase() === profile.email.toLowerCase(),
      );
      if (existingByEmailIdx !== -1) {
        const cur = state.marketers[existingByEmailIdx]!;
        state.marketers[existingByEmailIdx] = {
          ...cur,
          user_id: profile.id,
          full_name: profile.full_name,
          phone: profile.phone || cur.phone,
          is_active: profile.is_active,
        };
      } else {
        state.marketers.push({
          id: createId(),
          user_id: profile.id,
          full_name: profile.full_name,
          referral_code: `MKT-${String(state.marketers.length + 1).padStart(3, '0')}`,
          phone: profile.phone || '08000000000',
          email: profile.email,
          address: profile.address || '-',
          default_patient_fee: 100000,
          is_active: profile.is_active,
          created_at: now,
        });
      }
    } else if (profile.role === 'patient' && !syncRow(state.patients)) {
      state.patients.push({
        id: createId(),
        user_id: profile.id,
        mr_number: generateMrNumber(new Date().getFullYear(), state.patients.length + 1),
        full_name: profile.full_name,
        birth_date: '1995-01-01',
        gender: 'P',
        phone: profile.phone || '08000000000',
        email: profile.email,
        address: profile.address || '-',
        allergies: 'Tidak ada',
        skin_type: 'Normal',
        clinical_notes: '',
        referred_by_marketing_id: null,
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
    const username = parsed.username?.trim()
      ? normalizeUsername(parsed.username)
      : buildDefaultUsername(email, fullName);
    const phone = parsed.phone ? normalizePhone(parsed.phone) : '';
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
    const duplicateUsername = state.profiles.some(
      (p) => p.username && p.username.toLowerCase() === username && p.id !== id,
    );
    if (duplicateUsername) {
      throw new Error('Username sudah digunakan akun lain.');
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
        username,
        email,
        phone,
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
      username,
      email,
      phone,
      address,
      role: parsed.role,
      is_hidden: parsed.role === 'superuser',
      theme_config: { ...DEFAULT_THEME },
      menu_order:
        parsed.role === 'patient'
          ? ['dashboard', 'appointment', 'transaction', 'settings']
          : parsed.role === 'nurse'
            ? ['dashboard', 'appointment', 'staff_fees', 'settings']
            : parsed.role === 'marketing'
              ? ['dashboard', 'appointment', 'transaction', 'staff_fees', 'master', 'settings']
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
    state.nurses = state.nurses.filter((n) => n.user_id !== id);
    state.marketers = state.marketers.filter((m) => m.user_id !== id);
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
        (permission.role === 'doctor' ||
          permission.role === 'nurse' ||
          permission.role === 'marketing' ||
          permission.role === 'patient'));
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

  async listMarketers(): Promise<MarketingDetail[]> {
    return [...this.readState().marketers];
  }

  async saveMarketer(input: MarketingInput, id?: string): Promise<MarketingDetail> {
    const parsed = MarketingInputSchema.parse(input);
    const state = this.readState();
    const now = new Date().toISOString();

    if (id) {
      const idx = state.marketers.findIndex((m) => m.id === id);
      const existing = idx !== -1 ? state.marketers[idx] : undefined;
      if (!existing) throw new Error('Data marketing tidak ditemukan.');
      const updated: MarketingDetail = {
        ...existing,
        ...parsed,
        user_id: parsed.user_id ?? existing.user_id ?? null,
        email: parsed.email ?? existing.email ?? '',
      };
      state.marketers[idx] = updated;
      if (updated.user_id) {
        this.syncProfileSummary(
          state,
          updated.user_id,
          { full_name: parsed.full_name, is_active: parsed.is_active },
          now,
        );
      }
      this.appendAudit(state, 'marketers_detail', updated.id, 'UPDATE', existing, updated, this.getSessionUserId());
      this.writeState(state, 'master');
      return updated;
    }

    const email =
      parsed.email && parsed.email.length > 0
        ? parsed.email
        : `${parsed.referral_code.toLowerCase()}@marketing.blossome.clinic`;
    const userId =
      parsed.user_id ??
      this.createUserLinkedAccount(
        state,
        'marketing',
        parsed.full_name,
        email,
        parsed.is_active,
        now,
        parsed.address,
        parsed.phone,
      );
    const created: MarketingDetail = {
      id: createId(),
      user_id: userId,
      full_name: parsed.full_name,
      referral_code: parsed.referral_code,
      phone: parsed.phone,
      email: parsed.email ?? '',
      address: parsed.address,
      default_patient_fee: parsed.default_patient_fee,
      is_active: parsed.is_active,
      created_at: now,
    };
    state.marketers.push(created);
    this.appendAudit(state, 'marketers_detail', created.id, 'INSERT', null, created, this.getSessionUserId());
    this.writeState(state, 'master');
    return created;
  }

  async deleteMarketer(id: string): Promise<void> {
    this.deleteById('marketers', id, 'master', true);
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
      parsed.phone,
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
      referred_by_marketing_id: parsed.referred_by_marketing_id ?? null,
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
    } else if (role === 'marketing') {
      const mktId = session.marketingDetail?.id;
      const myUserId = session.profile.id;
      const patRefMap = new Map(state.patients.map((p) => [p.id, p.referred_by_marketing_id ?? null]));
      filtered = filtered.filter(
        (a) =>
          (mktId && patRefMap.get(a.patient_id) === mktId) ||
          a.created_by === myUserId,
      );
    }

    const docMap = new Map(state.doctors.map((d) => [d.id, d]));
    const nurseMap = new Map(state.nurses.map((n) => [n.id, n]));
    const mktMap = new Map(state.marketers.map((m) => [m.id, m]));
    const patMap = new Map(state.patients.map((p) => [p.id, p]));
    const trtMap = new Map(state.treatments.map((t) => [t.id, t]));

    return filtered
      .map((apt): AppointmentEnriched => {
        const doc = docMap.get(apt.doctor_id);
        const nurse = apt.nurse_id ? nurseMap.get(apt.nurse_id) : undefined;
        const pat = patMap.get(apt.patient_id);
        const refMktId = pat?.referred_by_marketing_id ?? null;
        const mkt = refMktId ? mktMap.get(refMktId) : undefined;
        const trt = apt.treatment_id ? trtMap.get(apt.treatment_id) : undefined;
        return {
          ...apt,
          nurse_id: apt.nurse_id ?? null,
          doctor_name: doc?.full_name ?? 'Dokter',
          doctor_specialization: doc?.specialization ?? '-',
          nurse_name: nurse?.full_name ?? null,
          patient_name: pat?.full_name ?? 'Pasien',
          patient_mr_number: pat?.mr_number ?? '-',
          patient_allergies: pat?.allergies ?? 'Tidak ada',
          patient_skin_type: pat?.skin_type ?? '-',
          patient_phone: pat?.phone ?? '-',
          referred_by_marketing_id: refMktId,
          marketing_name: mkt?.full_name ?? null,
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
    const nowIso = now.toISOString();
    const datePrefix = parsed.appointment_date.replace(/-/g, '');
    const seq =
      state.appointments.filter((a) => a.booking_code.startsWith(`BK-${datePrefix}-`)).length + 1;

    const created: Appointment = {
      id: createId(),
      booking_code: generateBookingCode(now, seq).replace(/^BK-\d{8}-/, `BK-${datePrefix}-`),
      schedule_id: parsed.schedule_id,
      doctor_id: parsed.doctor_id,
      nurse_id: null,
      patient_id: parsed.patient_id,
      treatment_id: parsed.treatment_id,
      appointment_date: parsed.appointment_date,
      start_time: normalizedStart,
      end_time: parsed.end_time.slice(0, 5),
      status: 'booked',
      notes: parsed.notes,
      started_at: null,
      treatment_completed_at: null,
      closed_at: null,
      created_by: session.profile.id,
      created_at: nowIso,
    };

    state.appointments.push(created);

    const doc = state.doctors.find((d) => d.id === created.doctor_id);
    const pat = state.patients.find((p) => p.id === created.patient_id);
    const patLabel = pat?.full_name ?? 'Pasien';
    const docLabel = doc?.full_name ?? 'Dokter';
    const timeLabel = `${created.appointment_date} ${created.start_time} WIB`;

    state.notifications.unshift(
      {
        id: createId(),
        recipient_role: 'doctor',
        recipient_user_id: doc?.user_id ?? null,
        title: 'Booking Baru',
        message: `${patLabel} dijadwalkan pada ${timeLabel} (${created.booking_code}).`,
        category: 'booking',
        appointment_id: created.id,
        transaction_id: null,
        action_url: '/appointment?tab=list',
        is_read: false,
        created_at: nowIso,
      },
      {
        id: createId(),
        recipient_role: 'admin',
        recipient_user_id: null,
        title: 'Booking Baru',
        message: `${patLabel} booking dengan ${docLabel} (${timeLabel}).`,
        category: 'booking',
        appointment_id: created.id,
        transaction_id: null,
        action_url: '/appointment?tab=list',
        is_read: false,
        created_at: nowIso,
      },
      {
        id: createId(),
        recipient_role: 'nurse',
        recipient_user_id: null,
        title: 'Booking Baru',
        message: `Siapkan tindakan untuk ${patLabel} bersama ${docLabel} (${timeLabel}).`,
        category: 'booking',
        appointment_id: created.id,
        transaction_id: null,
        action_url: '/appointment?tab=list',
        is_read: false,
        created_at: nowIso,
      },
    );

    this.appendAudit(state, 'appointments', created.id, 'INSERT', null, created, session.profile.id);
    this.writeState(state, ['appointments', 'notifications']);
    return created;
  }

  async updateAppointmentStatus(
    session: ClinicSessionState,
    appointmentId: string,
    status: AppointmentStatus,
    options?: { nurseId?: string | null },
  ): Promise<Appointment> {
    if (!session.profile) throw new Error('Sesi tidak valid.');
    const state = this.readState();
    const idx = state.appointments.findIndex((a) => a.id === appointmentId);
    const existing = idx !== -1 ? state.appointments[idx] : undefined;
    if (!existing) throw new Error('Appointment tidak ditemukan.');

    if (session.profile.role === 'doctor' && existing.doctor_id !== session.doctorDetail?.id) {
      throw new Error('Dokter hanya dapat memperbarui status pasiennya sendiri.');
    }
    if (session.profile.role === 'patient') {
      if (existing.patient_id !== session.patientDetail?.id) {
        throw new Error('Pasien hanya dapat memperbarui booking milik sendiri.');
      }
      if (status !== 'cancelled') {
        throw new Error('Pasien hanya dapat membatalkan booking.');
      }
    }
    if (session.profile.role === 'marketing') {
      throw new Error('Marketing tidak memiliki izin mengubah status tindakan.');
    }

    const validNext: Record<AppointmentStatus, AppointmentStatus[]> = {
      booked: ['checked_in', 'in_treatment', 'cancelled', 'no_show'],
      checked_in: ['in_treatment', 'cancelled', 'no_show'],
      in_treatment: ['awaiting_payment', 'completed'],
      awaiting_payment: ['completed'],
      completed: [],
      cancelled: [],
      no_show: [],
    };
    if (existing.status !== status && !validNext[existing.status].includes(status)) {
      throw new Error(`Transisi status dari ${existing.status} ke ${status} tidak valid.`);
    }

    const nowIso = new Date().toISOString();
    const resolvedNurseId =
      options?.nurseId !== undefined
        ? options.nurseId
        : (existing.nurse_id ??
          (session.profile.role === 'nurse' ? (session.nurseDetail?.id ?? null) : null));

    const updated: Appointment = {
      ...existing,
      status,
      nurse_id: resolvedNurseId,
      started_at:
        status === 'in_treatment' ? (existing.started_at ?? nowIso) : existing.started_at ?? null,
      treatment_completed_at:
        status === 'awaiting_payment'
          ? (existing.treatment_completed_at ?? nowIso)
          : status === 'completed'
            ? (existing.treatment_completed_at ?? nowIso)
            : existing.treatment_completed_at ?? null,
      closed_at: status === 'completed' ? (existing.closed_at ?? nowIso) : existing.closed_at ?? null,
    };
    state.appointments[idx] = updated;

    const doc = state.doctors.find((d) => d.id === updated.doctor_id);
    const pat = state.patients.find((p) => p.id === updated.patient_id);
    const nurse = updated.nurse_id ? state.nurses.find((n) => n.id === updated.nurse_id) : undefined;
    const patLabel = pat?.full_name ?? 'Pasien';

    if (status === 'checked_in' && existing.status !== 'checked_in') {
      state.notifications.unshift(
        {
          id: createId(),
          recipient_role: 'doctor',
          recipient_user_id: doc?.user_id ?? null,
          title: 'Pasien Sudah Check-In',
          message: `${patLabel} (${updated.booking_code}) telah hadir dan siap tindakan.`,
          category: 'check_in',
          appointment_id: updated.id,
          transaction_id: null,
          action_url: '/appointment?tab=list',
          is_read: false,
          created_at: nowIso,
        },
        {
          id: createId(),
          recipient_role: 'nurse',
          recipient_user_id: nurse?.user_id ?? null,
          title: 'Pasien Siap Tindakan',
          message: `${patLabel} (${updated.booking_code}) telah check-in${nurse ? ` (Perawat: ${nurse.full_name})` : ''}.`,
          category: 'check_in',
          appointment_id: updated.id,
          transaction_id: null,
          action_url: '/appointment?tab=list',
          is_read: false,
          created_at: nowIso,
        },
      );
    } else if (status === 'in_treatment' && existing.status !== 'in_treatment') {
      state.notifications.unshift({
        id: createId(),
        recipient_role: 'admin',
        recipient_user_id: null,
        title: 'Treatment Dimulai',
        message: `${patLabel} (${updated.booking_code}) sedang menjalani treatment bersama ${doc?.full_name ?? 'Dokter'}.`,
        category: 'treatment_start',
        appointment_id: updated.id,
        transaction_id: null,
        action_url: '/appointment?tab=list',
        is_read: false,
        created_at: nowIso,
      });
    } else if (status === 'awaiting_payment' && existing.status !== 'awaiting_payment') {
      state.notifications.unshift({
        id: createId(),
        recipient_role: 'admin',
        recipient_user_id: null,
        title: 'Treatment Selesai — Siap Closed Bill',
        message: `${patLabel} (${updated.booking_code}) selesai treatment. Lanjutkan pembayaran & closed bill.`,
        category: 'ready_billing',
        appointment_id: updated.id,
        transaction_id: null,
        action_url: `/transaction?tab=new&appointmentId=${updated.id}`,
        is_read: false,
        created_at: nowIso,
      });
    }

    this.appendAudit(
      state,
      'appointments',
      updated.id,
      'UPDATE',
      existing,
      updated,
      session.profile.id,
    );
    this.writeState(state, ['appointments', 'notifications']);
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
    } else if (role === 'nurse') {
      const nurseId = session.nurseDetail?.id;
      list = nurseId
        ? list.filter(
            (t) =>
              t.nurse_id === nurseId ||
              t.items.some((i) => i.performer_role === 'nurse' && i.performer_id === nurseId),
          )
        : [];
    } else if (role === 'marketing') {
      const mktId = session.marketingDetail?.id;
      const patRefMap = new Map(state.patients.map((p) => [p.id, p.referred_by_marketing_id ?? null]));
      list = mktId
        ? list.filter(
            (t) =>
              t.marketing_id === mktId ||
              (!t.marketing_id && patRefMap.get(t.patient_id) === mktId),
          )
        : [];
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
    const pendingMovements: Array<{
      item_type: 'product' | 'bhp';
      item_id: string;
      item_code: string;
      item_name: string;
      unit: string;
      qty: number;
      stock_before: number;
      stock_after: number;
    }> = [];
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
        const beforeQty = prod.stock_qty;
        prod.stock_qty = subMoney(prod.stock_qty, item.qty);
        pendingMovements.push({
          item_type: 'product',
          item_id: prod.id,
          item_code: prod.sku,
          item_name: prod.name,
          unit: prod.unit,
          qty: item.qty,
          stock_before: beforeQty,
          stock_after: prod.stock_qty,
        });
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
      const beforeBhpQty = bhp.stock_qty;
      bhp.stock_qty = subMoney(bhp.stock_qty, bhpUsage.qty_used);
      pendingMovements.push({
        item_type: 'bhp',
        item_id: bhp.id,
        item_code: bhp.code,
        item_name: bhp.name,
        unit: bhp.unit,
        qty: bhpUsage.qty_used,
        stock_before: beforeBhpQty,
        stock_after: bhp.stock_qty,
      });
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
    const patientRow = state.patients.find((p) => p.id === parsed.patient_id);
    const resolvedMarketingId =
      parsed.marketing_id ?? patientRow?.referred_by_marketing_id ?? null;

    const createdTx: TransactionRecord = {
      id: txId,
      invoice_number: invoiceNumber,
      appointment_id: parsed.appointment_id,
      patient_id: parsed.patient_id,
      doctor_id: parsed.doctor_id,
      nurse_id: parsed.nurse_id ?? null,
      handled_by_admin_id: handledAdminId,
      marketing_id: resolvedMarketingId,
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
        const updatedApt: Appointment = {
          ...apt,
          nurse_id: apt.nurse_id ?? parsed.nurse_id ?? null,
          status: 'completed',
          treatment_completed_at: apt.treatment_completed_at ?? nowIso,
          closed_at: nowIso,
        };
        state.appointments[aptIdx] = updatedApt;
        this.appendAudit(state, 'appointments', apt.id, 'UPDATE', apt, updatedApt, session.profile.id);
      }
    }

    const doc = parsed.doctor_id ? state.doctors.find((d) => d.id === parsed.doctor_id) : undefined;
    const mkt = resolvedMarketingId
      ? state.marketers.find((m) => m.id === resolvedMarketingId)
      : undefined;
    const patLabel = patientRow?.full_name ?? 'Pasien';

    if (patientRow?.user_id) {
      state.notifications.unshift({
        id: createId(),
        recipient_role: 'patient',
        recipient_user_id: patientRow.user_id,
        title: 'Closed Bill Selesai',
        message: `Pembayaran ${invoiceNumber} telah lunas.`,
        category: 'closed_bill',
        appointment_id: parsed.appointment_id,
        transaction_id: createdTx.id,
        action_url: '/transaction?tab=history',
        is_read: false,
        created_at: nowIso,
      });
    }
    if (doc?.user_id) {
      state.notifications.unshift({
        id: createId(),
        recipient_role: 'doctor',
        recipient_user_id: doc.user_id,
        title: 'Closed Bill Pasien',
        message: `Tagihan ${patLabel} (${invoiceNumber}) telah lunas.`,
        category: 'closed_bill',
        appointment_id: parsed.appointment_id,
        transaction_id: createdTx.id,
        action_url: '/transaction?tab=history',
        is_read: false,
        created_at: nowIso,
      });
    }
    if (mkt) {
      state.notifications.unshift({
        id: createId(),
        recipient_role: 'marketing',
        recipient_user_id: mkt.user_id ?? null,
        title: 'Fee Pasien Closed Bill',
        message: `${patLabel} telah closed bill (${invoiceNumber}). Fee referral tercatat.`,
        category: 'closed_bill',
        appointment_id: parsed.appointment_id,
        transaction_id: createdTx.id,
        action_url: '/staff-fees?tab=summary',
        is_read: false,
        created_at: nowIso,
      });
    }

    if (pendingMovements.length > 0) {
      const createdMovements: StockMovement[] = pendingMovements.map((m) => ({
        id: createId(),
        item_type: m.item_type,
        item_id: m.item_id,
        item_code: m.item_code,
        item_name: m.item_name,
        unit: m.unit,
        movement_type: 'out',
        qty_change: -m.qty,
        stock_before: m.stock_before,
        stock_after: m.stock_after,
        notes: `Transaksi ${invoiceNumber}`,
        actor_id: session.profile?.id ?? null,
        actor_name: session.profile?.full_name ?? 'Sistem',
        created_at: nowIso,
      }));
      state.stock_movements = [...createdMovements, ...(state.stock_movements ?? [])];
    }

    this.appendAudit(state, 'transactions', createdTx.id, 'INSERT', null, createdTx, session.profile.id);
    this.writeState(state, [
      'transactions',
      'cashflow_ledger',
      'products',
      'bhp_items',
      'stock_movements',
      'appointments',
      'notifications',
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
      patientReferralFee?: number;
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
        ? state.doctors.filter((d) => d.is_active).map((d) => ({ id: d.id, name: d.full_name, fee: 0 }))
        : params.staffRole === 'nurse'
          ? state.nurses.filter((n) => n.is_active).map((n) => ({ id: n.id, name: n.full_name, fee: 0 }))
          : params.staffRole === 'marketing'
            ? state.marketers
                .filter((m) => m.is_active)
                .map((m) => ({ id: m.id, name: m.full_name, fee: m.default_patient_fee }))
            : state.admins.filter((a) => a.is_active).map((a) => ({ id: a.id, name: a.full_name, fee: 0 }));

    const result: StaffFeeRule[] = [];
    for (const member of members) {
      const idx = state.staff_fee_rules.findIndex(
        (r) => r.staff_role === params.staffRole && r.staff_id === member.id,
      );
      if (idx !== -1) {
        const existing = state.staff_fee_rules[idx]!;
        const nextScheme =
          params.staffRole === 'marketing'
            ? 'per_patient_referral'
            : (params.salaryScheme ?? existing.salary_scheme);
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
            nextScheme === 'monthly_net' || nextScheme === 'per_patient_referral'
              ? 0
              : params.treatmentPct,
          product_commission_pct:
            nextScheme === 'monthly_net' || nextScheme === 'per_patient_referral'
              ? 0
              : params.productPct,
          patient_referral_fee:
            nextScheme === 'per_patient_referral'
              ? (params.patientReferralFee ?? existing.patient_referral_fee ?? member.fee)
              : 0,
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
        const nextScheme =
          params.staffRole === 'marketing'
            ? 'per_patient_referral'
            : (params.salaryScheme ?? 'commission_only');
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
            nextScheme === 'monthly_net' || nextScheme === 'per_patient_referral'
              ? 0
              : params.treatmentPct,
          product_commission_pct:
            nextScheme === 'monthly_net' || nextScheme === 'per_patient_referral'
              ? 0
              : params.productPct,
          patient_referral_fee:
            nextScheme === 'per_patient_referral'
              ? (params.patientReferralFee ?? member.fee)
              : 0,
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
      referral_patient_count: parsed.referral_patient_count,
      patient_referral_fee: parsed.patient_referral_fee,
      referral_fee_amount: parsed.referral_fee_amount,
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

  async listNotificationsForSession(session: ClinicSessionState): Promise<ClinicNotification[]> {
    const profile = session.profile;
    if (!profile) return [];
    const list = this.readState().notifications ?? [];
    return list
      .filter((n) => {
        if (profile.role === 'superuser') return true;
        if (n.recipient_user_id) {
          return n.recipient_user_id === profile.id;
        }
        return n.recipient_role === profile.role;
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 50);
  }

  async markNotificationRead(id: string): Promise<void> {
    const state = this.readState();
    const idx = state.notifications.findIndex((n) => n.id === id);
    if (idx !== -1) {
      state.notifications[idx] = { ...state.notifications[idx]!, is_read: true };
      this.writeState(state, 'notifications');
    }
  }

  async markAllNotificationsRead(session: ClinicSessionState): Promise<void> {
    const profile = session.profile;
    if (!profile) return;
    const state = this.readState();
    let changed = false;
    state.notifications = state.notifications.map((n) => {
      const matches =
        profile.role === 'superuser' ||
        (n.recipient_user_id ? n.recipient_user_id === profile.id : n.recipient_role === profile.role);
      if (matches && !n.is_read) {
        changed = true;
        return { ...n, is_read: true };
      }
      return n;
    });
    if (changed) {
      this.writeState(state, 'notifications');
    }
  }

  async listStockMovements(limit = 150): Promise<StockMovement[]> {
    return [...(this.readState().stock_movements ?? [])]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  }

  async adjustInventoryStock(
    session: ClinicSessionState,
    input: StockAdjustmentInput,
  ): Promise<{ stock_before: number; stock_after: number; movement: StockMovement }> {
    const profile = session.profile;
    if (!profile) throw new Error('Sesi tidak valid.');
    const parsed = StockAdjustmentInputSchema.parse(input);

    const canAdjust =
      profile.role === 'superuser' ||
      profile.role === 'admin' ||
      (profile.role === 'nurse' && parsed.item_type === 'bhp');
    if (!canAdjust) {
      throw new Error('Anda tidak memiliki izin mengubah stok item ini.');
    }

    const state = this.readState();
    const nowIso = new Date().toISOString();
    let itemCode = '';
    let itemName = '';
    let unit = 'pcs';
    let stockBefore = 0;
    let stockAfter = 0;

    if (parsed.item_type === 'product') {
      const idx = state.products.findIndex((p) => p.id === parsed.item_id);
      const target = idx !== -1 ? state.products[idx] : undefined;
      if (!target) throw new Error('Produk tidak ditemukan.');
      stockBefore = target.stock_qty;
      stockAfter =
        parsed.movement_type === 'in'
          ? stockBefore + parsed.qty
          : parsed.movement_type === 'out'
            ? subMoney(stockBefore, parsed.qty)
            : parsed.qty;
      if (stockAfter < 0) {
        throw new Error(`Stok produk tidak mencukupi (tersedia ${stockBefore} ${target.unit}).`);
      }
      itemCode = target.sku;
      itemName = target.name;
      unit = target.unit;
      state.products[idx] = { ...target, stock_qty: stockAfter };
    } else {
      const idx = state.bhp_items.findIndex((b) => b.id === parsed.item_id);
      const target = idx !== -1 ? state.bhp_items[idx] : undefined;
      if (!target) throw new Error('Item BHP tidak ditemukan.');
      stockBefore = target.stock_qty;
      stockAfter =
        parsed.movement_type === 'in'
          ? stockBefore + parsed.qty
          : parsed.movement_type === 'out'
            ? subMoney(stockBefore, parsed.qty)
            : parsed.qty;
      if (stockAfter < 0) {
        throw new Error(`Stok BHP tidak mencukupi (tersedia ${stockBefore} ${target.unit}).`);
      }
      itemCode = target.code;
      itemName = target.name;
      unit = target.unit;
      state.bhp_items[idx] = { ...target, stock_qty: stockAfter };
    }

    const movement: StockMovement = {
      id: createId(),
      item_type: parsed.item_type,
      item_id: parsed.item_id,
      item_code: itemCode,
      item_name: itemName,
      unit,
      movement_type: parsed.movement_type,
      qty_change: subMoney(stockAfter, stockBefore),
      stock_before: stockBefore,
      stock_after: stockAfter,
      notes: parsed.notes,
      actor_id: profile.id,
      actor_name: profile.full_name,
      created_at: nowIso,
    };

    state.stock_movements = [movement, ...(state.stock_movements ?? [])];
    this.appendAudit(
      state,
      parsed.item_type === 'product' ? 'products' : 'bhp_items',
      parsed.item_id,
      'UPDATE',
      { stock_qty: stockBefore },
      { stock_qty: stockAfter, movement_type: parsed.movement_type, notes: parsed.notes },
      profile.id,
    );
    this.writeState(state, ['products', 'bhp_items', 'stock_movements']);

    return { stock_before: stockBefore, stock_after: stockAfter, movement };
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
      data: { session: activeSession },
    } = await supabase.auth.getSession();
    let user = activeSession?.user ?? null;
    if (!user) {
      const {
        data: { user: fetchedUser },
      } = await supabase.auth.getUser();
      user = fetchedUser ?? null;
    }
    if (!user) {
      return {
        profile: null,
        doctorDetail: null,
        nurseDetail: null,
        marketingDetail: null,
        patientDetail: null,
        adminDetail: null,
        mode: 'supabase',
      };
    }

    const { data: profileData, error: profileErr } = await supabase
      .from('users_profile')
      .select('*')
      .eq('auth_user_id', user.id)
      .single();

    if (profileErr && profileErr.code !== 'PGRST116') {
      throw new Error(profileErr.message);
    }

    const profile = (profileData as UserProfile | null) ?? null;
    if (!profile) {
      return {
        profile: null,
        doctorDetail: null,
        nurseDetail: null,
        marketingDetail: null,
        patientDetail: null,
        adminDetail: null,
        mode: 'supabase',
      };
    }

    let doctorDetail: DoctorDetail | null = null;
    let nurseDetail: NurseDetail | null = null;
    let marketingDetail: MarketingDetail | null = null;
    let patientDetail: PatientDetail | null = null;
    let adminDetail: AdminDetail | null = null;

    if (profile.role === 'doctor') {
      const { data } = await supabase
        .from('doctors_detail')
        .select('*')
        .eq('user_id', profile.id)
        .maybeSingle();
      doctorDetail = (data as DoctorDetail | null) ?? null;
    } else if (profile.role === 'nurse') {
      const { data } = await supabase
        .from('nurses_detail')
        .select('*')
        .eq('user_id', profile.id)
        .maybeSingle();
      nurseDetail = (data as NurseDetail | null) ?? null;
    } else if (profile.role === 'marketing') {
      const { data } = await supabase
        .from('marketers_detail')
        .select('*')
        .eq('user_id', profile.id)
        .maybeSingle();
      marketingDetail = (data as MarketingDetail | null) ?? null;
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

    return {
      profile,
      doctorDetail,
      nurseDetail,
      marketingDetail,
      patientDetail,
      adminDetail,
      mode: 'supabase',
    };
  }

  async login(identifier: string, password: string): Promise<ClinicSessionState> {
    const parsed = LoginSchema.parse({ identifier: identifier.trim(), password });
    const rawId = parsed.identifier.trim();
    let targetEmail = rawId.toLowerCase();

    if (!rawId.includes('@')) {
      const { data: resolvedEmail, error: rpcErr } = await this.client().rpc(
        'resolve_login_email',
        { p_identifier: rawId },
      );
      if (rpcErr) {
        throw new Error(rpcErr.message);
      }
      if (!resolvedEmail || typeof resolvedEmail !== 'string') {
        throw new Error('Akun tidak ditemukan. Periksa username, email, atau no. HP.');
      }
      targetEmail = resolvedEmail.trim().toLowerCase();
    }

    const { error } = await this.client().auth.signInWithPassword({
      email: targetEmail,
      password: parsed.password,
    });
    if (error) throw new Error(error.message);

    const nextSession = await this.getCurrentSession();
    if (!nextSession.profile) {
      await this.client().auth.signOut().catch(() => undefined);
      throw new Error('Profil akun tidak ditemukan atau tidak aktif. Hubungi admin.');
    }
    return nextSession;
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
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        profile?: UserProfile;
        error?: string;
      };
      if (!res.ok || !payload.profile) {
        throw new Error(payload.error ?? 'Gagal membuat akun baru.');
      }
      return payload.profile;
    }
    return this.upsertRow<UserProfile>(
      'users_profile',
      {
        full_name: parsed.full_name.trim(),
        username: parsed.username?.trim()
          ? normalizeUsername(parsed.username)
          : buildDefaultUsername(parsed.email.trim().toLowerCase(), parsed.full_name.trim()),
        email: parsed.email.trim().toLowerCase(),
        phone: parsed.phone ? normalizePhone(parsed.phone) : '',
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
    const res = await fetch(`/api/users?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!res.ok) {
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.status === 500) {
        return this.deleteRow('users_profile', id);
      }
      throw new Error(payload.error ?? 'Gagal menghapus akun.');
    }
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
        (permission.role === 'doctor' ||
          permission.role === 'nurse' ||
          permission.role === 'marketing' ||
          permission.role === 'patient'));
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

  async listMarketers(): Promise<MarketingDetail[]> {
    return this.listRows<MarketingDetail>('marketers_detail', 'full_name', true);
  }

  async saveMarketer(input: MarketingInput, id?: string): Promise<MarketingDetail> {
    return this.upsertRow<MarketingDetail>(
      'marketers_detail',
      MarketingInputSchema.parse(input),
      id,
    );
  }

  async deleteMarketer(id: string): Promise<void> {
    return this.deleteRow('marketers_detail', id);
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
        referred_by_marketing_id: parsed.referred_by_marketing_id ?? null,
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
        '*, doctors_detail(specialization, users_profile(full_name)), nurses_detail(full_name), patients_detail(mr_number, allergies, skin_type, phone, referred_by_marketing_id, marketers_detail(full_name), users_profile(full_name)), treatments(name, base_price)',
      )
      .order('appointment_date', { ascending: false });
    if (error) throw new Error(error.message);
    interface RawApt extends Appointment {
      doctors_detail?: { specialization?: string; users_profile?: { full_name?: string } };
      nurses_detail?: { full_name?: string } | null;
      patients_detail?: {
        mr_number?: string;
        allergies?: string;
        skin_type?: string;
        phone?: string;
        referred_by_marketing_id?: string | null;
        marketers_detail?: { full_name?: string } | null;
        users_profile?: { full_name?: string };
      };
      treatments?: { name?: string; base_price?: number } | null;
    }
    return ((data ?? []) as RawApt[]).map((row) => ({
      ...row,
      nurse_id: row.nurse_id ?? null,
      doctor_name: row.doctors_detail?.users_profile?.full_name ?? 'Dokter',
      doctor_specialization: row.doctors_detail?.specialization ?? '-',
      nurse_name: row.nurses_detail?.full_name ?? null,
      patient_name: row.patients_detail?.users_profile?.full_name ?? 'Pasien',
      patient_mr_number: row.patients_detail?.mr_number ?? '-',
      patient_allergies: row.patients_detail?.allergies ?? 'Tidak ada',
      patient_skin_type: row.patients_detail?.skin_type ?? '-',
      patient_phone: row.patients_detail?.phone ?? '-',
      referred_by_marketing_id: row.patients_detail?.referred_by_marketing_id ?? null,
      marketing_name: row.patients_detail?.marketers_detail?.full_name ?? null,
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
    session: ClinicSessionState,
    appointmentId: string,
    status: AppointmentStatus,
    options?: { nurseId?: string | null },
  ): Promise<Appointment> {
    const nowIso = new Date().toISOString();
    const patch: Record<string, unknown> = { status };
    if (options?.nurseId !== undefined) {
      patch.nurse_id = options.nurseId;
    } else if (session.profile?.role === 'nurse' && session.nurseDetail?.id) {
      patch.nurse_id = session.nurseDetail.id;
    }
    if (status === 'in_treatment') {
      patch.started_at = nowIso;
    } else if (status === 'awaiting_payment') {
      patch.treatment_completed_at = nowIso;
    } else if (status === 'completed') {
      patch.closed_at = nowIso;
    }

    const updated = await this.upsertRow<Appointment>('appointments', patch, appointmentId);

    const sb = this.client();
    const [{ data: docRow }, { data: patRow }, { data: nurseRow }] = await Promise.all([
      sb.from('doctors_detail').select('user_id, users_profile(full_name)').eq('id', updated.doctor_id).maybeSingle(),
      sb.from('patients_detail').select('users_profile(full_name)').eq('id', updated.patient_id).maybeSingle(),
      updated.nurse_id
        ? sb.from('nurses_detail').select('user_id, full_name').eq('id', updated.nurse_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const docUserId = (docRow as { user_id?: string } | null)?.user_id ?? null;
    const docName =
      (docRow as { users_profile?: { full_name?: string } } | null)?.users_profile?.full_name ?? 'Dokter';
    const patName =
      (patRow as { users_profile?: { full_name?: string } } | null)?.users_profile?.full_name ?? 'Pasien';
    const nurseInfo = nurseRow as { user_id?: string | null; full_name?: string } | null;

    const notifRows: Array<Record<string, unknown>> = [];
    if (status === 'checked_in') {
      notifRows.push(
        {
          recipient_role: 'doctor',
          recipient_user_id: docUserId,
          title: 'Pasien Sudah Check-In',
          message: `${patName} (${updated.booking_code}) telah hadir dan siap tindakan.`,
          category: 'check_in',
          appointment_id: updated.id,
          action_url: '/appointment?tab=list',
        },
        {
          recipient_role: 'nurse',
          recipient_user_id: nurseInfo?.user_id ?? null,
          title: 'Pasien Siap Tindakan',
          message: `${patName} (${updated.booking_code}) telah check-in${nurseInfo?.full_name ? ` (Perawat: ${nurseInfo.full_name})` : ''}.`,
          category: 'check_in',
          appointment_id: updated.id,
          action_url: '/appointment?tab=list',
        },
      );
    } else if (status === 'in_treatment') {
      notifRows.push({
        recipient_role: 'admin',
        recipient_user_id: null,
        title: 'Treatment Dimulai',
        message: `${patName} (${updated.booking_code}) sedang menjalani treatment bersama ${docName}.`,
        category: 'treatment_start',
        appointment_id: updated.id,
        action_url: '/appointment?tab=list',
      });
    } else if (status === 'awaiting_payment') {
      notifRows.push({
        recipient_role: 'admin',
        recipient_user_id: null,
        title: 'Treatment Selesai — Siap Closed Bill',
        message: `${patName} (${updated.booking_code}) selesai treatment. Lanjutkan pembayaran & closed bill.`,
        category: 'ready_billing',
        appointment_id: updated.id,
        action_url: `/transaction?tab=new&appointmentId=${updated.id}`,
      });
    }

    if (notifRows.length > 0) {
      await sb.from('clinic_notifications').insert(notifRows);
    }

    return updated;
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
      patientReferralFee?: number;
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
        ? (await this.listDoctors()).filter((d) => d.is_active).map((d) => ({ id: d.id, name: d.full_name, fee: 0 }))
        : params.staffRole === 'nurse'
          ? (await this.listNurses()).filter((n) => n.is_active).map((n) => ({ id: n.id, name: n.full_name, fee: 0 }))
          : params.staffRole === 'marketing'
            ? (await this.listMarketers())
                .filter((m) => m.is_active)
                .map((m) => ({ id: m.id, name: m.full_name, fee: m.default_patient_fee }))
            : (await this.listAdmins()).filter((a) => a.is_active).map((a) => ({ id: a.id, name: a.full_name, fee: 0 }));

    const saved: StaffFeeRule[] = [];
    for (const member of members) {
      const prev = existingRules.find(
        (r) => r.staff_role === params.staffRole && r.staff_id === member.id,
      );
      const nextScheme =
        params.staffRole === 'marketing'
          ? 'per_patient_referral'
          : (params.salaryScheme ?? prev?.salary_scheme ?? 'commission_only');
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
            nextScheme === 'monthly_net' || nextScheme === 'per_patient_referral'
              ? 0
              : params.treatmentPct,
          product_commission_pct:
            nextScheme === 'monthly_net' || nextScheme === 'per_patient_referral'
              ? 0
              : params.productPct,
          patient_referral_fee:
            nextScheme === 'per_patient_referral'
              ? (params.patientReferralFee ?? prev?.patient_referral_fee ?? member.fee)
              : 0,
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

  async listNotificationsForSession(session: ClinicSessionState): Promise<ClinicNotification[]> {
    const profile = session.profile;
    if (!profile) return [];
    const { data, error } = await this.client()
      .from('clinic_notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    return ((data as ClinicNotification[]) ?? []).filter((n) => {
      if (profile.role === 'superuser') return true;
      if (n.recipient_user_id) return n.recipient_user_id === profile.id;
      return n.recipient_role === profile.role;
    });
  }

  async markNotificationRead(id: string): Promise<void> {
    const { error } = await this.client()
      .from('clinic_notifications')
      .update({ is_read: true })
      .eq('id', id);
    if (error) throw new Error(error.message);
  }

  async markAllNotificationsRead(session: ClinicSessionState): Promise<void> {
    const profile = session.profile;
    if (!profile) return;
    const sb = this.client();
    if (profile.role === 'superuser') {
      await sb.from('clinic_notifications').update({ is_read: true }).eq('is_read', false);
      return;
    }
    await sb
      .from('clinic_notifications')
      .update({ is_read: true })
      .eq('is_read', false)
      .or(`recipient_user_id.eq.${profile.id},and(recipient_user_id.is.null,recipient_role.eq.${profile.role})`);
  }

  async listStockMovements(limit = 150): Promise<StockMovement[]> {
    const { data, error } = await this.client()
      .from('stock_movements')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) {
      // Graceful fallback when migration 010 is not yet applied
      if (error.code === '42P01' || error.code === 'PGRST205') return [];
      throw new Error(error.message);
    }
    return (data as StockMovement[]) ?? [];
  }

  async adjustInventoryStock(
    session: ClinicSessionState,
    input: StockAdjustmentInput,
  ): Promise<{ stock_before: number; stock_after: number; movement: StockMovement }> {
    const profile = session.profile;
    if (!profile) throw new Error('Sesi tidak valid.');
    const parsed = StockAdjustmentInputSchema.parse(input);
    const sb = this.client();

    const { data, error } = await sb.rpc('adjust_inventory_stock', {
      p_item_type: parsed.item_type,
      p_item_id: parsed.item_id,
      p_movement_type: parsed.movement_type,
      p_qty: parsed.qty,
      p_notes: parsed.notes,
    });

    if (!error && data) {
      return data as { stock_before: number; stock_after: number; movement: StockMovement };
    }

    // Fallback when RPC migration 010 is not yet deployed
    if (error && (error.code === '42883' || error.code === 'PGRST202')) {
      const table = parsed.item_type === 'product' ? 'products' : 'bhp_items';
      const { data: row, error: fetchErr } = await sb
        .from(table)
        .select('*')
        .eq('id', parsed.item_id)
        .single();
      if (fetchErr || !row) throw new Error(fetchErr?.message ?? 'Item tidak ditemukan.');

      const record = row as Record<string, unknown>;
      const stockBefore = Number(record.stock_qty ?? 0);
      const stockAfter =
        parsed.movement_type === 'in'
          ? stockBefore + parsed.qty
          : parsed.movement_type === 'out'
            ? subMoney(stockBefore, parsed.qty)
            : parsed.qty;
      if (stockAfter < 0) {
        throw new Error(`Stok tidak mencukupi (tersedia ${stockBefore}).`);
      }

      const { error: updErr } = await sb
        .from(table)
        .update({ stock_qty: stockAfter })
        .eq('id', parsed.item_id);
      if (updErr) throw new Error(updErr.message);

      const fallbackMovement: StockMovement = {
        id: createId(),
        item_type: parsed.item_type,
        item_id: parsed.item_id,
        item_code: String(parsed.item_type === 'product' ? (record.sku ?? '-') : (record.code ?? '-')),
        item_name: String(record.name ?? 'Item'),
        unit: String(record.unit ?? 'pcs'),
        movement_type: parsed.movement_type,
        qty_change: subMoney(stockAfter, stockBefore),
        stock_before: stockBefore,
        stock_after: stockAfter,
        notes: parsed.notes,
        actor_id: profile.id,
        actor_name: profile.full_name,
        created_at: new Date().toISOString(),
      };
      return { stock_before: stockBefore, stock_after: stockAfter, movement: fallbackMovement };
    }

    throw new Error(error?.message ?? 'Gagal memperbarui stok.');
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
