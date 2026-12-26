export type Role = 'PUBLIC_CARD' | 'OPERATOR' | 'CO_ADMIN' | 'OWNER_ADMIN';

export type Category =
  | 'BINH_CHUA_CHAY'
  | 'HOP_CUU_HOA'
  | 'DEN_EXIT'
  | 'CHIEU_SANG_SU_CO'
  | 'TRANG_THIET_BI_CA_NHAN';

export type ComputedStatus = 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED' | 'DEFECTIVE' | 'DECOMMISSIONED';

export type InspectionResult = 'PASS' | 'FAIL';

export interface SubZone {
  code: string;
  name: string;
}

export interface DutyPosition {
  code: string;
  name: string;
  sub_zones: SubZone[];
}

export interface AppConfig {
  tenant_id: string;
  organization_name: string;
  department_name: string;
  logo_base64: string;
  duty_positions: DutyPosition[];
  expiry_warning_days: number;
  period_start_day?: number;
  require_paper_card_sign: boolean;
  recharge_cycle_months: Record<string, number>;
  schema_version: string;
  owner_activated: boolean;
  last_backup_at: string;
  app_base_url?: string;
  forward_api_url?: string;
}

export interface User {
  id: string;
  username: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  last_login_at?: string;
  created_at?: string;
  updated_at?: string;
}

export interface Workspace {
  workspace_id: string;
  api_url: string;
  tenant_id: string;
  org_name: string;
  app_base_url?: string;
  added_at: string;
}

export interface AuthState {
  token: string;
  user: User;
  expires_at: string;
}

export interface CabinetComponent {
  name: string;
  quantity: number;
  note?: string;
}

export interface Device {
  id: string;
  tenant_id?: string;
  qr_code_id: string;
  stt_excel?: number | null;
  duty_position: string;
  sub_zone: string;
  category: Category;
  elevation_section: string;
  room_corridor: string;
  location_detail: string;
  device_code: string;
  device_name: string;
  specifications: string;
  origin_country: string;
  commissioned_date: string;
  inspection_stamp_no: string;
  cabinet_components: CabinetComponent[] | null;
  total_bulbs: number | null;
  coordination_note: string;
  quantity: number;
  last_recharge_date: string;
  expiry_date: string;
  decommissioned_reason?: string;
  decommissioned_at?: string;
  decommissioned?: boolean;
  last_inspected_at: string;
  last_inspected_by: string;
  last_inspection_month: string;
  last_inspection_result: InspectionResult | 'UNCHECKED' | string;
  last_note: string;
  created_at?: string;
  updated_at?: string;
  computed_status: ComputedStatus;
  inspected_in_period?: boolean;
  period_result?: InspectionResult | '' | string;
  needs_refill?: boolean;
  needs_replacement?: boolean;
}

export interface ChecklistItemResult {
  item_code: string;
  item_label: string;
  status: InspectionResult;
}

export interface EvidenceImage {
  id?: string;
  drive_file_id?: string;
  url?: string;
  uploaded?: boolean;
  name?: string;
}

export interface Inspection {
  id: string;
  device_id: string;
  qr_code_id: string;
  duty_position: string;
  sub_zone: string;
  category: Category;
  inspection_month: string;
  captured_at_device: string;
  synced_at_server?: string;
  inspector_id?: string;
  inspector_name: string;
  result: InspectionResult;
  checklist_details: ChecklistItemResult[];
  measured_weight_kg?: number | null;
  yellow_gauge_note?: boolean;
  cssc_total_bulbs?: number | null;
  cssc_passed_bulbs?: number | null;
  cssc_failed_bulbs?: number | null;
  note?: string;
  evidence_images: EvidenceImage[];
  paper_card_signed?: boolean;
  need_refill?: boolean;
  voided?: boolean;
  void_reason?: string;
  voided_by?: string;
  voided_at?: string;
}

export interface Replacement {
  id: string;
  device_id: string;
  qr_code_id: string;
  replaced_at: string;
  confirmed_by_name: string;
  action_type: 'NEW_REPLACEMENT' | 'RECHARGE_MAINTENANCE' | string;
  old_specs_snapshot: Record<string, unknown>;
  new_specs_snapshot: Record<string, unknown>;
  reason: string;
  evidence_images?: EvidenceImage[];
  synced_at_server?: string;
}

export interface DashboardData {
  period: string;
  total: number;
  inspected: number;
  passed: number;
  failed: number;
  uninspected: number;
  progress_percent: number;
  need_recharge: number;
  need_replacement: number;
  by_status: Record<string, number>;
  by_position: Array<{
    duty_position: string;
    name: string;
    total: number;
    inspected: number;
    passed: number;
    failed: number;
    uninspected: number;
  }>;
  generated_at?: string;
}

export interface DeviceDetail {
  device: Device;
  inspections: Inspection[];
  total_inspections: number;
  replacements: Replacement[];
  period: string;
  duty_positions: DutyPosition[];
}

export interface PublicCardData {
  organization_name: string;
  department_name: string;
  logo_base64: string;
  qr_code_id: string;
  computed_status: ComputedStatus;
  message?: string;
  device_code?: string;
  device_name?: string;
  category?: string;
  duty_position?: string;
  sub_zone?: string;
  location_detail?: string;
  room_corridor?: string;
  elevation_section?: string;
  specifications?: string;
  origin_country?: string;
  commissioned_date?: string;
  inspection_stamp_no?: string;
  last_recharge_date?: string;
  expiry_date?: string;
  last_inspected_at?: string;
  last_inspected_by?: string;
  last_inspection_result?: string;
  inspections?: Array<{
    inspection_month: string;
    captured_at_device: string;
    result: InspectionResult;
    inspector_name: string;
    note: string;
  }>;
}

export interface ImportRowResult {
  row: number;
  status: 'CREATED' | 'UPDATED' | 'UNCHANGED' | 'ERROR';
  device_code?: string;
  qr_code_id?: string;
  message?: string;
}

export interface ImportResult {
  import_id: string;
  file_name: string;
  total_rows: number;
  created_count: number;
  updated_count: number;
  skipped_count: number;
  error_count: number;
  status: 'SUCCESS' | 'PARTIAL' | 'FAILED';
  results: ImportRowResult[];
}

export interface AuditLog {
  id: string;
  created_at: string;
  entity_type: string;
  entity_id: string;
  action: string;
  actor_name: string;
  actor_role: string;
  reason: string;
  changes_summary: string;
}

export interface SeedDevice {
  qr_code_id: string;
  stt_excel: number | null;
  duty_position: string;
  sub_zone: string;
  category: Category;
  elevation_section: string;
  room_corridor: string;
  location_detail: string;
  device_code: string;
  device_name: string;
  specifications: string;
  origin_country: string;
  commissioned_date: string | null;
  inspection_stamp_no: string;
  cabinet_components: CabinetComponent[] | null;
  total_bulbs: number | null;
  coordination_note: string;
  quantity: number;
  last_recharge_date: string | null;
  expiry_date: string | null;
}

export interface SeedFile {
  meta: {
    generated_at: string;
    schema_version: string;
    total_devices: number;
    counts_by_sub_zone: Record<string, number>;
    counts_by_category: Record<string, number>;
    counts_by_sub_zone_category: Record<string, Record<string, number>>;
  };
  duty_positions: DutyPosition[];
  devices: SeedDevice[];
}
