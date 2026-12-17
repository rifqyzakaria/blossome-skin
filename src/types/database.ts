import type {
  AdditionalFeeType,
  AdminDetail,
  Appointment,
  AuditLogEntry,
  BhpItem,
  CashflowLedgerEntry,
  DoctorDetail,
  DoctorSchedule,
  NurseDetail,
  PatientDetail,
  Product,
  ProductCategory,
  RbacPermission,
  StaffFeePayout,
  StaffFeeRule,
  TransactionRecord,
  Treatment,
  TreatmentCategoryItem,
  UserProfile,
} from '@/lib/schemas';

export * from '@/lib/schemas';

export interface DemoCredentialRecord {
  user_id: string;
  email: string;
  password: string;
}

export interface ClinicDatabaseState {
  profiles: UserProfile[];
  credentials: DemoCredentialRecord[];
  rbac_permissions: RbacPermission[];
  doctors: DoctorDetail[];
  admins: AdminDetail[];
  nurses: NurseDetail[];
  patients: PatientDetail[];
  treatment_categories: TreatmentCategoryItem[];
  treatments: Treatment[];
  product_categories: ProductCategory[];
  products: Product[];
  bhp_items: BhpItem[];
  additional_fee_types: AdditionalFeeType[];
  doctor_schedules: DoctorSchedule[];
  appointments: Appointment[];
  transactions: TransactionRecord[];
  cashflow_ledger: CashflowLedgerEntry[];
  staff_fee_rules: StaffFeeRule[];
  staff_fee_payouts: StaffFeePayout[];
  audit_logs: AuditLogEntry[];
}

export interface AppointmentEnriched extends Appointment {
  doctor_name: string;
  doctor_specialization: string;
  patient_name: string;
  patient_mr_number: string;
  patient_allergies: string;
  patient_skin_type: string;
  patient_phone: string;
  treatment_name: string | null;
  treatment_price: number | null;
}

export interface ClinicSessionState {
  profile: UserProfile | null;
  doctorDetail: DoctorDetail | null;
  patientDetail: PatientDetail | null;
  adminDetail: AdminDetail | null;
  mode: 'supabase' | 'demo';
}
