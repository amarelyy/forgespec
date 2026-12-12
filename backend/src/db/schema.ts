/**
 * PostgreSQL schema (Data Layer of the component diagram).
 * Ids are app-generated UUID strings. Spec values live in jsonb because
 * component attributes are open-ended (custom parts, distributor extras).
 */
export const SCHEMA_SQL = `
create table if not exists users (
  id text primary key,
  email text not null unique,
  name text not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);

alter table users add column if not exists google_sub text;
create unique index if not exists users_google_sub on users (google_sub);
alter table users add column if not exists github_id text;
create unique index if not exists users_github_id on users (github_id);

create table if not exists refresh_tokens (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists projects (
  id text primary key,
  owner_id text not null references users(id),
  name text not null,
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists project_members (
  project_id text not null references projects(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  role text not null,
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create table if not exists components (
  id text primary key,
  source text not null,
  owner_id text references users(id),
  mpn text not null,
  manufacturer text not null default '',
  name text not null,
  category text not null default 'other',
  description text not null default '',
  package_type text not null default '',
  datasheet_url text not null default '',
  lifecycle_status text not null default 'unknown',
  stock integer,
  price double precision,
  specs jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists components_mpn_idx on components (mpn);

create table if not exists bom_items (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  component_id text not null references components(id),
  quantity integer not null default 1,
  unit_price double precision,
  supplier_url text not null default '',
  designator text not null default '',
  rail text not null default '',
  notes text not null default '',
  status text not null default 'active',
  spec_overrides jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bom_items_project_idx on bom_items (project_id);

-- Other rails a part is also wired to (its main one stays in the rail column).
alter table bom_items add column if not exists extra_rails jsonb not null default '[]'::jsonb;

create table if not exists versions (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  number integer not null,
  author_id text not null references users(id),
  summary text not null,
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  unique (project_id, number)
);

create table if not exists rules (
  id text primary key,
  project_id text references projects(id) on delete cascade,
  name text not null,
  description text not null default '',
  severity text not null,
  kind text not null,
  applies_a text not null default '',
  applies_b text not null default '',
  formula text not null,
  enabled boolean not null default true,
  builtin boolean not null default false,
  created_by text references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table rules add column if not exists category text not null default 'custom';

-- Which rules a project uses. A row overrides the default: built-in rules and rules made inside a project are on
-- there unless switched off; a rule from someone's library is off until it is ticked for the project.
create table if not exists project_rules (
  project_id text not null references projects(id) on delete cascade,
  rule_id text not null references rules(id) on delete cascade,
  enabled boolean not null default true,
  primary key (project_id, rule_id)
);

create table if not exists evaluation_results (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  rule_id text not null,
  rule_name text not null,
  severity text not null,
  status text not null,
  item_ids jsonb not null default '[]',
  fingerprint text not null default '',
  attributes jsonb not null default '[]',
  message text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists evaluation_results_project_idx on evaluation_results (project_id);

create table if not exists sub_assemblies (
  id text primary key,
  owner_id text not null references users(id) on delete cascade,
  name text not null,
  description text not null default '',
  items jsonb not null,
  source_project_id text,
  created_at timestamptz not null default now()
);

-- How a saved group was laid out: part positions, the wires between parts and the rail positions (by item index).
alter table sub_assemblies add column if not exists layout jsonb not null default '{}'::jsonb;
-- A short list of what is inside, for the cards: designator, MPN and rail.
alter table sub_assemblies add column if not exists preview jsonb not null default '[]'::jsonb;

create table if not exists project_templates (
  id text primary key,
  owner_id text not null references users(id) on delete cascade,
  name text not null,
  description text not null default '',
  items jsonb not null,
  rules jsonb not null default '[]',
  created_at timestamptz not null default now()
);

create table if not exists notifications (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  project_id text,
  type text not null,
  title text not null,
  body text not null default '',
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on notifications (user_id);

alter table notifications add column if not exists invitation_id text;

-- Someone asked to join a project. Nobody becomes a member until the invitee accepts.
create table if not exists project_invitations (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  inviter_id text not null references users(id) on delete cascade,
  invitee_id text not null references users(id) on delete cascade,
  role text not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  responded_at timestamptz
);
create index if not exists project_invitations_invitee_idx on project_invitations (invitee_id);
create index if not exists project_invitations_project_idx on project_invitations (project_id);

create table if not exists audit_log (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  user_id text references users(id),
  action text not null,
  entity text not null,
  entity_id text,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists audit_log_project_idx on audit_log (project_id);

create table if not exists backups (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  created_by text not null references users(id),
  storage_key text not null,
  size_bytes integer not null default 0,
  created_at timestamptz not null default now()
);

-- Account profile: a chosen @username, a small profile picture (data URL) and whether the email was confirmed.
alter table users add column if not exists username text;
create unique index if not exists users_username on users (username);
alter table users add column if not exists avatar text;
alter table users add column if not exists email_verified_at timestamptz;

-- One pending email code per user: stored hashed, short-lived, a few tries.
create table if not exists email_codes (
  user_id text primary key references users(id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  sent_at timestamptz not null default now()
);

-- A shareable link that adds whoever opens it (after signing in) to a project with a set role.
create table if not exists project_invite_links (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  created_by text not null references users(id) on delete cascade,
  role text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked boolean not null default false,
  uses integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists project_invite_links_project_idx on project_invite_links (project_id);

create table if not exists exports (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  created_by text not null references users(id),
  format text not null,
  filename text not null,
  storage_key text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists shop_orders (
  id text primary key,
  number integer not null,
  user_id text not null references users(id) on delete cascade,
  kit_id text not null,
  package_id text,
  lines jsonb not null default '[]',
  contact jsonb not null default '{}',
  subtotal integer not null,
  shipping integer not null,
  total integer not null,
  acknowledged jsonb not null default '[]',
  status text not null default 'placed',
  created_at timestamptz not null default now()
);
create index if not exists shop_orders_user_idx on shop_orders (user_id);
`;
