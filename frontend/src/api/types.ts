/** DTOs returned by the ForgeSpec API. Mirrors backend/src; keep in sync when the API changes. */

export type Role = 'viewer' | 'editor' | 'admin';
export type Severity = 'error' | 'warning';
export type BomStatus = 'active' | 'deprecated' | 'removed';
export type RuleKind = 'single' | 'pair' | 'aggregate';

export interface User {
  id: string;
  email: string;
  name: string;
  /** Chosen @handle, lower-case; null until the person sets one. */
  username?: string | null;
  /** Profile picture as a data URL; null when none was uploaded. */
  avatar?: string | null;
  /** False until the email code is entered (Google and GitHub accounts start verified). */
  email_verified?: boolean;
  created_at: string;
}

export interface InviteLink {
  id: string;
  role: Role;
  uses: number;
  expires_at: string;
  created_at?: string;
  created_by_name?: string;
}

export interface InviteLinkPreview {
  project: { name: string };
  invited_by: string;
  role: Role;
  expires_at: string;
}

export interface AuthSession {
  access_token: string;
  refresh_token: string;
  token_type: 'Bearer';
  user: User;
}

// ---------- component library ----------

export interface SpecValue {
  raw: string;
  value: number | null;
  unit: string | null;
  /** ok | ambiguous | failed come from the parser, manual from a user override/entry */
  status: 'ok' | 'ambiguous' | 'failed' | 'manual';
  note?: string;
}
export type BomSpecValue = SpecValue & { overridden: boolean };

export interface SupplyRisk {
  level: 'none' | 'warning' | 'high';
  reasons: string[];
}

export interface Component {
  id: string;
  source: 'api' | 'custom';
  owner_id: string | null;
  mpn: string;
  manufacturer: string;
  name: string;
  category: string;
  description: string;
  package_type: string;
  datasheet_url: string;
  lifecycle_status: string;
  stock: number | null;
  price: number | null;
  specs: Record<string, SpecValue>;
  supply_risk: SupplyRisk;
  created_at: string;
  updated_at: string;
}

export interface SearchParams {
  q?: string;
  category?: string;
  manufacturer?: string;
  /** e.g. "voltage_max:gte:5" (ops: gte, lte, eq) */
  spec?: string | string[];
  source?: 'api' | 'custom';
  limit?: number;
  offset?: number;
}

export interface SearchResult {
  results: Component[];
  total: number;
  provider: string;
  warnings: string[];
  /** Present when nothing matched: offer the Custom Part Creator (US-03). */
  not_found?: boolean;
  message?: string;
  suggestion?: 'create_custom_part';
}

export interface CustomPartInput {
  name: string;
  mpn?: string;
  manufacturer?: string;
  category?: string;
  description?: string;
  package_type?: string;
  datasheet_url?: string;
  lifecycle_status?: string;
  stock?: number | null;
  price?: number | null;
  /** number (canonical unit) or string such as "3.3V" / "100mA" */
  specs?: Record<string, number | string>;
}

export interface ParsedQuantity {
  raw: string;
  value: number | null;
  unit: string | null;
  dimension: string | null;
  status: 'ok' | 'ambiguous' | 'failed';
  note?: string;
}

export interface AttributeDef {
  key: string;
  label: string;
  type: 'number' | 'string';
  dimension?: string;
  unit?: string;
  group: 'electrical' | 'physical' | 'general' | 'item';
  description: string;
}

// ---------- projects & BOM ----------

export interface ProjectMetrics {
  component_count: number;
  estimated_cost: number;
  error_count: number;
  member_count?: number;
}

export interface Project {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
  role: Role;
  metrics: ProjectMetrics;
}

export interface Template {
  id: string;
  name: string;
  description: string;
  created_at: string;
  item_count: number;
}

export interface ItemIssue {
  rule_id: string;
  rule_name: string;
  severity: Severity;
  message: string;
  /** attribute keys to highlight on the row (US-09) */
  attributes: string[];
  item_ids: string[];
}

export interface BomItem {
  id: string;
  project_id: string;
  component_id: string;
  quantity: number;
  unit_price: number | null;
  unit_price_override: number | null;
  line_total: number | null;
  supplier_url: string;
  designator: string;
  rail: string;
  /** Other rails the part is also wired to (its main one is `rail`). */
  extra_rails: string[];
  notes: string;
  status: BomStatus;
  created_at: string;
  updated_at: string;
  component: Pick<Component, 'id' | 'mpn' | 'manufacturer' | 'name' | 'category' | 'package_type' | 'datasheet_url' | 'lifecycle_status' | 'stock' | 'source' | 'supply_risk'> & { description?: string };
  specs: Record<string, BomSpecValue>;
  compatibility: { status: 'ok' | 'warning' | 'error'; issues: ItemIssue[] };
}

export interface BomTotals {
  component_count: number;
  total_quantity: number;
  estimated_cost: number;
  unpriced_items: number;
  error_count: number;
}

export interface AddItemInput {
  /** provide exactly one of component_id or mpn */
  component_id?: string;
  mpn?: string;
  quantity?: number;
  unit_price?: number | null;
  supplier_url?: string;
  designator?: string;
  rail?: string;
  extra_rails?: string[];
  notes?: string;
}

export interface ItemPatch {
  quantity?: number;
  unit_price?: number | null;
  supplier_url?: string;
  designator?: string;
  rail?: string;
  extra_rails?: string[];
  notes?: string;
  status?: BomStatus;
}

export type BulkPatch = Omit<ItemPatch, 'designator'>;

// ---------- rules & compatibility ----------

export interface EvaluationSummary {
  errors: number;
  warnings: number;
  passed: number;
  skipped: number;
}

export interface ReportEntry {
  rule_id: string;
  rule_name: string;
  severity: Severity;
  status: 'passed' | 'failed' | 'skipped';
  message: string;
  attributes: string[];
  items: { id: string; mpn: string; designator: string }[];
}

export interface CompatibilityReport {
  summary: EvaluationSummary;
  errors: ReportEntry[];
  warnings: ReportEntry[];
  passed: ReportEntry[];
  skipped: ReportEntry[];
  evaluated_at: string | null;
}

export interface Rule {
  id: string;
  project_id: string | null;
  name: string;
  description: string;
  /** What the rule is about: voltage, current, physical, or custom for a project's own rules. */
  category: string;
  severity: Severity;
  kind: RuleKind;
  applies_a: string;
  applies_b: string;
  formula: string;
  enabled: boolean;
  builtin: boolean;
  created_at: string;
  updated_at: string;
  /** Who made it; built-in rules have none. */
  created_by?: string | null;
  /** In a project's list: whether this project uses it. */
  active?: boolean;
  /** In the rule library: the user's projects that use it. */
  project_ids?: string[];
}

export interface RuleInput {
  name: string;
  description?: string;
  /** The group it is listed under, e.g. "Aerodynamics". */
  category?: string;
  severity: Severity;
  kind: RuleKind;
  applies_a?: string;
  applies_b?: string;
  formula: string;
  enabled?: boolean;
}

export interface RuleBuilderMeta {
  attributes: AttributeDef[];
  kinds: { kind: RuleKind; description: string }[];
  functions: string[];
  operators: string[];
}

// ---------- versions ----------

export interface VersionSummary {
  id: string;
  number: number;
  summary: string;
  created_at: string;
  author_id: string;
  author_name: string;
  item_count: number;
}

export interface SnapshotItem {
  item_id: string;
  component_id: string;
  mpn: string;
  name: string;
  manufacturer: string;
  category: string;
  quantity: number;
  unit_price: number | null;
  designator: string;
  rail: string;
  status: string;
  specs: Record<string, number>;
}

export interface FieldChange {
  field: string;
  previous: unknown;
  current: unknown;
}

export interface VersionDiff {
  from: { label: string; version: Omit<VersionSummary, 'id' | 'author_id' | 'item_count'> & { id: string } | null };
  to: { label: string; version: Omit<VersionSummary, 'id' | 'author_id' | 'item_count'> & { id: string } | null };
  summary: string;
  added: SnapshotItem[];
  removed: SnapshotItem[];
  modified: { item_id: string; mpn: string; name: string; changes: FieldChange[]; previous: SnapshotItem; current: SnapshotItem }[];
  unchanged: number;
}

// ---------- team, notifications, misc ----------

export interface Member {
  user_id: string;
  name: string;
  email: string;
  username?: string | null;
  avatar?: string | null;
  role: Role;
  created_at?: string;
}

export interface Notification {
  id: string;
  project_id: string | null;
  type: 'bom_updated' | 'critical_error' | 'member_invited' | 'role_changed' | 'backup_restored' | 'invitation' | 'invitation_accepted' | 'invitation_declined';
  title: string;
  body: string;
  read: boolean;
  created_at: string;
  /** Set on an invitation: the notification offers Accept and Decline while this is pending. */
  invitation_id: string | null;
  invitation_status: InvitationStatus | null;
  invitation_role: Role | null;
}

export type InvitationStatus = 'pending' | 'accepted' | 'declined' | 'cancelled';

/** A registered user found by name or email when picking collaborators. */
export interface CollaboratorHit {
  id: string;
  name: string;
  email: string;
  /** Already on the project, or already has a pending invitation. */
  state: 'member' | 'invited' | null;
}

export interface PendingInvitation {
  id: string;
  role: Role;
  status: InvitationStatus;
  created_at: string;
  user_id: string;
  name: string;
  email: string;
}

export interface ExportInfo {
  id: string;
  filename: string;
  format: 'csv' | 'pdf';
  expires_at: string;
  item_count: number;
  download_url: string;
}

export interface ExportOptions {
  format: 'csv' | 'pdf';
  include_deprecated?: boolean;
  include_removed?: boolean;
}

export interface Backup {
  id: string;
  size_bytes: number;
  created_at: string;
  created_by_name?: string;
  item_count?: number;
}

export interface SubAssembly {
  id: string;
  name: string;
  description: string;
  created_at: string;
  source_project_id: string | null;
  item_count: number;
  /** What is inside, for the card. */
  preview: { designator: string; mpn: string; rail: string }[];
}

/** How a group of parts was laid out and wired, keyed by BOM item id when saving. */
export interface SubAssemblyLayoutInput {
  positions: Record<string, { x: number; y: number }>;
  links: [string, string][];
  rails: Record<string, { x: number; y: number; width: number }>;
}

/** The same layout as stored: parts are counted by their position in the group (0, 1, 2 ...). */
export interface SubAssemblyLayout {
  positions?: Record<string, { x: number; y: number }>;
  links?: [number, number][];
  rails?: Record<string, { x: number; y: number; width: number }>;
}

export interface AuditEntry {
  id: string;
  action: string;
  entity: string;
  entity_id: string | null;
  detail: Record<string, unknown>;
  created_at: string;
  user_id: string | null;
  user_name: string | null;
}

// ---- Shop ----

export interface ShopPart {
  id: string;
  name: string;
  blurb: string;
  /** Rupiah. */
  price: number;
  /** Made by the ForgeSpec team. */
  house?: boolean;
  specs: Record<string, number>;
}

export interface ShopSlot {
  id: string;
  label: string;
  qty: number;
  required: boolean;
  options: string[];
}

export interface ShopPackage {
  id: string;
  name: string;
  summary: string;
  badge?: string;
  picks: Record<string, string | null>;
}

export interface ShopKit {
  id: string;
  name: string;
  tagline: string;
  description: string;
  tags: string[];
  slots: ShopSlot[];
  packages: ShopPackage[];
}

export interface ShopKitSummary {
  id: string;
  name: string;
  tagline: string;
  tags: string[];
  from_price: number;
  /** The normal price, shown crossed out next to the sale price. */
  list_price?: number;
  packages: number;
  house: boolean;
}

export interface ShopOrderLine {
  slot: string;
  part_id: string;
  qty: number;
}

/** A structured address. In Indonesia it is pinned to a village; the server fills in the names. */
export interface ShopPlace {
  /** ISO 3166 code, e.g. "ID". */
  country: string;
  street: string;
  /** Block, RT/RW, landmark. */
  detail?: string;
  village_id?: string;
  province?: string;
  city?: string;
  district?: string;
  village?: string;
  postal_code: string;
}

export interface ShopContact {
  name: string;
  phone: string;
  /** One line; the server writes it from `place` when one is sent. */
  address?: string;
  place?: ShopPlace;
  note?: string;
}

export type ShopStage = 'placed' | 'confirmed' | 'packed' | 'shipped' | 'delivered' | 'cancelled';

export interface ShopTracking {
  stage: ShopStage;
  /** No warehouse updates yet: the stages follow the order's age. */
  simulated: boolean;
  steps: { id: Exclude<ShopStage, 'cancelled'>; label: string; detail: string; at: string | null }[];
  /** Newest first. */
  events: { at: string; text: string; place?: string }[];
  courier: string | null;
  resi: string | null;
  eta: string | null;
}

export interface GeoPlace {
  id: string;
  name: string;
}
export interface GeoCity extends GeoPlace {
  kind: string;
}
export interface GeoVillage extends GeoPlace {
  postal: string;
}
export interface GeoHit {
  province: GeoPlace;
  city: GeoCity;
  district: GeoPlace;
  village: GeoVillage;
}

export interface ShopOrder {
  id: string;
  number: number;
  kit_id: string;
  package_id: string | null;
  lines: (ShopOrderLine & { name: string; price: number })[];
  contact: ShopContact;
  subtotal: number;
  shipping: number;
  total: number;
  acknowledged: string[];
  status: string;
  created_at: string;
  tracking: ShopTracking;
}
