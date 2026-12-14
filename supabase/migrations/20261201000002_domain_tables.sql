-- KRISNA SalonOS — 002 Domain tables (all tenant tables carry salon_id; cross-table links use composite FKs to prevent cross-tenant references)

-- ───────── Booking settings / resources ─────────
create table public.booking_settings (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  min_notice_minutes int not null default 60 check (min_notice_minutes >= 0),
  max_days_ahead int not null default 60 check (max_days_ahead > 0),
  cancellation_hours int not null default 12 check (cancellation_hours >= 0),
  slot_step_minutes int not null default 30 check (slot_step_minutes in (5,10,15,20,30,60)),
  auto_confirm boolean not null default false,
  allow_public_booking boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (branch_id),
  foreign key (branch_id, salon_id) references public.branches(id, salon_id) on delete cascade
);
create trigger trg_bs_updated before update on public.booking_settings for each row execute function public.set_updated_at();

create table public.salon_resources (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  name text not null,
  kind public.resource_kind not null default 'bed',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, name),
  unique (id, salon_id),
  foreign key (branch_id, salon_id) references public.branches(id, salon_id) on delete cascade
);
create trigger trg_res_updated before update on public.salon_resources for each row execute function public.set_updated_at();

-- ───────── Customers / CRM ─────────
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  full_name text not null check (length(trim(full_name)) > 0),
  phone text not null check (length(trim(phone)) >= 6),
  phone_verified_at timestamptz,
  email text,
  birth_date date,
  gender text check (gender is null or gender in ('female','male','other')),
  address text,
  preferences text,
  is_active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, salon_id),
  unique (salon_id, user_id),
  unique (salon_id, phone)
);
create index idx_customers_salon_name on public.customers(salon_id, lower(full_name));
create index idx_customers_user on public.customers(user_id) where user_id is not null;
create trigger trg_customers_updated before update on public.customers for each row execute function public.set_updated_at();

create table public.customer_notes (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  customer_id uuid not null,
  note text not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  foreign key (customer_id, salon_id) references public.customers(id, salon_id) on delete cascade
);
create index idx_customer_notes_customer on public.customer_notes(customer_id);

create table public.customer_tags (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  name text not null,
  color text default '#64748b',
  unique (salon_id, name),
  unique (id, salon_id)
);
create table public.customer_tag_assignments (
  customer_id uuid not null,
  tag_id uuid not null,
  salon_id uuid not null references public.salons(id) on delete cascade,
  primary key (customer_id, tag_id),
  foreign key (customer_id, salon_id) references public.customers(id, salon_id) on delete cascade,
  foreign key (tag_id, salon_id) references public.customer_tags(id, salon_id) on delete cascade
);
create table public.customer_consents (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  customer_id uuid not null,
  consent_type text not null check (consent_type in ('privacy','marketing','treatment_photos','whatsapp')),
  granted boolean not null,
  granted_at timestamptz not null default now(),
  foreign key (customer_id, salon_id) references public.customers(id, salon_id) on delete cascade
);
create index idx_consents_customer on public.customer_consents(customer_id);

-- ───────── Services ─────────
create table public.service_categories (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  name text not null,
  sort_order int not null default 0,
  unique (salon_id, name),
  unique (id, salon_id)
);
create table public.services (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  category_id uuid,
  name text not null,
  description text,
  photo_path text,
  price numeric(14,0) not null check (price >= 0),
  duration_min int not null check (duration_min between 5 and 720),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, salon_id),
  foreign key (category_id, salon_id) references public.service_categories(id, salon_id)
);
create index idx_services_salon on public.services(salon_id) where is_active;
create trigger trg_services_updated before update on public.services for each row execute function public.set_updated_at();

-- ───────── Employees ─────────
create table public.employees (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid,
  user_id uuid references auth.users(id) on delete set null,
  full_name text not null,
  phone text,
  email text,
  photo_path text,
  position text not null default 'Therapist',
  is_bookable boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, salon_id),
  foreign key (branch_id, salon_id) references public.branches(id, salon_id)
);
create index idx_employees_salon on public.employees(salon_id) where is_active;
create index idx_employees_user on public.employees(user_id) where user_id is not null;
create trigger trg_employees_updated before update on public.employees for each row execute function public.set_updated_at();

create table public.employee_services (
  employee_id uuid not null,
  service_id uuid not null,
  salon_id uuid not null references public.salons(id) on delete cascade,
  primary key (employee_id, service_id),
  foreign key (employee_id, salon_id) references public.employees(id, salon_id) on delete cascade,
  foreign key (service_id, salon_id) references public.services(id, salon_id) on delete cascade
);

create table public.employee_schedules (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  employee_id uuid not null,
  weekday smallint not null check (weekday between 0 and 6), -- 0 = Sunday (Postgres dow)
  start_time time not null,
  end_time time not null,
  check (end_time > start_time),
  foreign key (employee_id, salon_id) references public.employees(id, salon_id) on delete cascade
);
create index idx_emp_sched on public.employee_schedules(employee_id, weekday);

create table public.employee_schedule_exceptions (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  employee_id uuid not null,
  on_date date not null,
  is_off boolean not null default true,
  start_time time,
  end_time time,
  reason text,
  check (is_off or (start_time is not null and end_time is not null and end_time > start_time)),
  unique (employee_id, on_date),
  foreign key (employee_id, salon_id) references public.employees(id, salon_id) on delete cascade
);

create table public.commission_rules (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  service_id uuid,
  employee_id uuid,
  type public.commission_type not null,
  value numeric(14,2) not null check (value >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (service_id is not null or employee_id is not null),
  check (type <> 'percent' or value <= 100),
  foreign key (service_id, salon_id) references public.services(id, salon_id) on delete cascade,
  foreign key (employee_id, salon_id) references public.employees(id, salon_id) on delete cascade
);
create unique index uq_commission_rule on public.commission_rules (salon_id, coalesce(service_id,'00000000-0000-0000-0000-000000000000'::uuid), coalesce(employee_id,'00000000-0000-0000-0000-000000000000'::uuid)) where is_active;

-- ───────── Appointments ─────────
create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  customer_id uuid not null,
  source public.booking_source not null,
  status public.appointment_status not null default 'pending',
  requested_start timestamptz not null,
  starts_at timestamptz,
  ends_at timestamptz,
  notes text,
  cancel_reason text,
  materials_deducted boolean not null default false,
  created_by uuid,
  confirmed_by uuid,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, salon_id),
  foreign key (branch_id, salon_id) references public.branches(id, salon_id),
  foreign key (customer_id, salon_id) references public.customers(id, salon_id)
);
create index idx_appt_salon_start on public.appointments(salon_id, branch_id, starts_at);
create index idx_appt_customer on public.appointments(customer_id);
create index idx_appt_status on public.appointments(salon_id, status);
create trigger trg_appt_updated before update on public.appointments for each row execute function public.set_updated_at();

create table public.appointment_items (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  appointment_id uuid not null,
  sort_order smallint not null default 1 check (sort_order between 1 and 3),
  service_id uuid not null,
  service_name text not null,                      -- snapshot
  price numeric(14,0) not null check (price >= 0),  -- snapshot
  estimated_duration_min int not null check (estimated_duration_min > 0), -- snapshot of service duration
  final_duration_min int check (final_duration_min is null or final_duration_min > 0),
  employee_id uuid,
  resource_id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  status public.appointment_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, salon_id),
  unique (appointment_id, sort_order),
  foreign key (appointment_id, salon_id) references public.appointments(id, salon_id) on delete cascade,
  foreign key (service_id, salon_id) references public.services(id, salon_id),
  foreign key (employee_id, salon_id) references public.employees(id, salon_id),
  foreign key (resource_id, salon_id) references public.salon_resources(id, salon_id),
  check (starts_at is null or ends_at > starts_at)
);
create index idx_appt_items_emp on public.appointment_items(employee_id, starts_at);
create trigger trg_appt_items_updated before update on public.appointment_items for each row execute function public.set_updated_at();

-- Capacity / allocation ledger. Exclusion constraints make double allocation impossible at the DB level.
create table public.resource_bookings (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  resource_id uuid,
  employee_id uuid,
  during tstzrange not null,
  appointment_item_id uuid,
  treatment_session_id uuid,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check ((resource_id is not null)::int + (employee_id is not null)::int = 1),
  check (not isempty(during)),
  check ((appointment_item_id is not null)::int + (treatment_session_id is not null)::int = 1),
  foreign key (resource_id, salon_id) references public.salon_resources(id, salon_id),
  foreign key (employee_id, salon_id) references public.employees(id, salon_id),
  foreign key (branch_id, salon_id) references public.branches(id, salon_id),
  constraint no_resource_overlap exclude using gist (resource_id with =, during with &&) where (is_active and resource_id is not null),
  constraint no_employee_overlap exclude using gist (employee_id with =, during with &&) where (is_active and employee_id is not null)
);
create index idx_rb_item on public.resource_bookings(appointment_item_id) where appointment_item_id is not null;
create index idx_rb_session on public.resource_bookings(treatment_session_id) where treatment_session_id is not null;
create index idx_rb_branch_during on public.resource_bookings using gist (branch_id, during);

create table public.booking_estimates (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  appointment_id uuid,
  requested_start timestamptz not null,
  total_duration_min int not null,
  was_full boolean not null,
  next_available_at timestamptz,
  computed_at timestamptz not null default now(),
  foreign key (branch_id, salon_id) references public.branches(id, salon_id)
);

create table public.booking_overrides (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  kind public.override_kind not null,
  reason text not null check (length(trim(reason)) >= 3),
  approved_by uuid not null,
  approved_at timestamptz not null default now(),
  customer_id uuid not null,
  appointment_id uuid,
  appointment_item_id uuid,
  treatment_session_id uuid,
  alt_resource_id uuid,
  duration_min int not null check (duration_min > 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  foreign key (customer_id, salon_id) references public.customers(id, salon_id),
  foreign key (alt_resource_id, salon_id) references public.salon_resources(id, salon_id),
  check (kind <> 'alternative_facility' or alt_resource_id is not null)
);
create index idx_overrides_salon on public.booking_overrides(salon_id, starts_at);

create table public.booking_blackouts (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  resource_id uuid,
  employee_id uuid,
  during tstzrange not null,
  reason text,
  created_by uuid,
  created_at timestamptz not null default now(),
  check (not isempty(during)),
  foreign key (branch_id, salon_id) references public.branches(id, salon_id) on delete cascade,
  foreign key (resource_id, salon_id) references public.salon_resources(id, salon_id) on delete cascade,
  foreign key (employee_id, salon_id) references public.employees(id, salon_id) on delete cascade
);
create index idx_blackouts_branch on public.booking_blackouts using gist (branch_id, during);

-- ───────── Treatment programs ─────────
create table public.treatment_plans (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  customer_id uuid not null,
  name text not null,
  total_sessions int not null check (total_sessions between 1 and 60),
  completed_sessions int not null default 0 check (completed_sessions >= 0),
  started_on date not null default current_date,
  target_end_on date,
  status public.plan_status not null default 'active',
  notes text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (completed_sessions <= total_sessions),
  unique (id, salon_id),
  foreign key (branch_id, salon_id) references public.branches(id, salon_id),
  foreign key (customer_id, salon_id) references public.customers(id, salon_id)
);
create index idx_plans_customer on public.treatment_plans(customer_id);
create trigger trg_plans_updated before update on public.treatment_plans for each row execute function public.set_updated_at();

create table public.treatment_plan_items (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  plan_id uuid not null,
  service_id uuid not null,
  label text,
  sessions_count int not null default 1 check (sessions_count > 0),
  sort_order int not null default 0,
  unique (plan_id, service_id),
  foreign key (plan_id, salon_id) references public.treatment_plans(id, salon_id) on delete cascade,
  foreign key (service_id, salon_id) references public.services(id, salon_id)
);

create table public.treatment_sessions (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  plan_id uuid not null,
  session_no int not null check (session_no > 0),
  customer_id uuid not null,
  service_id uuid not null,
  service_name text not null,
  employee_id uuid,
  resource_id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  duration_min int check (duration_min is null or duration_min > 0),
  status public.session_status not null default 'scheduled',
  scheduling_source public.scheduling_source not null default 'staff_scheduled',
  scheduled_by uuid,
  customer_confirmation_status public.customer_confirmation not null default 'pending',
  customer_notified_at timestamptz,
  rescheduled_from_id uuid references public.treatment_sessions(id),
  result_notes text,
  before_photo_path text,
  after_photo_path text,
  materials_deducted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, salon_id),
  foreign key (plan_id, salon_id) references public.treatment_plans(id, salon_id) on delete cascade,
  foreign key (customer_id, salon_id) references public.customers(id, salon_id),
  foreign key (service_id, salon_id) references public.services(id, salon_id),
  foreign key (employee_id, salon_id) references public.employees(id, salon_id),
  foreign key (resource_id, salon_id) references public.salon_resources(id, salon_id),
  foreign key (branch_id, salon_id) references public.branches(id, salon_id),
  check (starts_at is null or ends_at > starts_at)
);
create unique index uq_session_no_active on public.treatment_sessions(plan_id, session_no) where status not in ('cancelled','no_show');
create index idx_sessions_customer on public.treatment_sessions(customer_id, starts_at);
create index idx_sessions_emp on public.treatment_sessions(employee_id, starts_at);
create trigger trg_sessions_updated before update on public.treatment_sessions for each row execute function public.set_updated_at();

alter table public.resource_bookings
  add constraint fk_rb_item foreign key (appointment_item_id) references public.appointment_items(id) on delete cascade,
  add constraint fk_rb_session foreign key (treatment_session_id) references public.treatment_sessions(id) on delete cascade;
alter table public.booking_overrides
  add constraint fk_ov_appt foreign key (appointment_id) references public.appointments(id) on delete set null,
  add constraint fk_ov_item foreign key (appointment_item_id) references public.appointment_items(id) on delete set null,
  add constraint fk_ov_session foreign key (treatment_session_id) references public.treatment_sessions(id) on delete set null;
alter table public.booking_estimates
  add constraint fk_est_appt foreign key (appointment_id) references public.appointments(id) on delete cascade;

create table public.treatment_session_notes (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  session_id uuid not null,
  kind text not null default 'note' check (kind in ('note','result','schedule_change','status_change')),
  note text not null,
  meta jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  foreign key (session_id, salon_id) references public.treatment_sessions(id, salon_id) on delete cascade
);
create index idx_session_notes on public.treatment_session_notes(session_id, created_at);

-- ───────── Inventory ─────────
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  name text not null,
  phone text,
  email text,
  address text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, salon_id)
);
create table public.products (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  supplier_id uuid,
  kind public.product_kind not null default 'retail',
  name text not null,
  sku text,
  category text,
  photo_path text,
  cost_price numeric(14,2) not null default 0 check (cost_price >= 0),
  sell_price numeric(14,0) not null default 0 check (sell_price >= 0),
  min_stock numeric(14,3) not null default 0 check (min_stock >= 0),
  unit text not null default 'pcs',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, salon_id),
  foreign key (supplier_id, salon_id) references public.suppliers(id, salon_id)
);
create unique index uq_products_sku on public.products(salon_id, sku) where sku is not null;
create trigger trg_products_updated before update on public.products for each row execute function public.set_updated_at();

create table public.inventory_balances (
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  product_id uuid not null,
  quantity numeric(14,3) not null default 0,
  updated_at timestamptz not null default now(),
  primary key (branch_id, product_id),
  foreign key (branch_id, salon_id) references public.branches(id, salon_id) on delete cascade,
  foreign key (product_id, salon_id) references public.products(id, salon_id) on delete cascade
);
create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  product_id uuid not null,
  movement_type public.stock_movement_type not null,
  quantity numeric(14,3) not null check (quantity <> 0), -- signed: + in, - out
  unit_cost numeric(14,2),
  reference_type text,
  reference_id uuid,
  note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  foreign key (branch_id, salon_id) references public.branches(id, salon_id),
  foreign key (product_id, salon_id) references public.products(id, salon_id)
);
create index idx_inv_mov_product on public.inventory_movements(product_id, created_at desc);

create table public.service_materials (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  service_id uuid not null,
  product_id uuid not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unique (service_id, product_id),
  foreign key (service_id, salon_id) references public.services(id, salon_id) on delete cascade,
  foreign key (product_id, salon_id) references public.products(id, salon_id) on delete cascade
);

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  supplier_id uuid,
  po_number text not null,
  status text not null default 'draft' check (status in ('draft','ordered','received','cancelled')),
  ordered_on date not null default current_date,
  received_on date,
  total numeric(14,2) not null default 0,
  paid boolean not null default false,
  notes text,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (id, salon_id),
  unique (salon_id, po_number),
  foreign key (branch_id, salon_id) references public.branches(id, salon_id),
  foreign key (supplier_id, salon_id) references public.suppliers(id, salon_id)
);
create table public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  purchase_order_id uuid not null,
  product_id uuid not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_cost numeric(14,2) not null check (unit_cost >= 0),
  foreign key (purchase_order_id, salon_id) references public.purchase_orders(id, salon_id) on delete cascade,
  foreign key (product_id, salon_id) references public.products(id, salon_id)
);

-- ───────── POS / transactions ─────────
create table public.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  opened_by uuid not null,
  opened_at timestamptz not null default now(),
  opening_amount numeric(14,0) not null default 0 check (opening_amount >= 0),
  closed_by uuid,
  closed_at timestamptz,
  closing_amount numeric(14,0),
  expected_amount numeric(14,0),
  notes text,
  unique (id, salon_id),
  foreign key (branch_id, salon_id) references public.branches(id, salon_id)
);
create unique index uq_open_cash_session on public.cash_sessions(branch_id, opened_by) where closed_at is null;

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  number text not null,
  customer_id uuid,
  appointment_id uuid,
  cashier_id uuid not null,
  cash_session_id uuid,
  subtotal numeric(14,0) not null default 0,
  discount numeric(14,0) not null default 0 check (discount >= 0),
  tax numeric(14,0) not null default 0 check (tax >= 0),
  total numeric(14,0) not null default 0 check (total >= 0),
  paid_amount numeric(14,0) not null default 0 check (paid_amount >= 0),
  refunded_amount numeric(14,0) not null default 0 check (refunded_amount >= 0),
  payment_status public.payment_status not null default 'unpaid',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, salon_id),
  unique (salon_id, number),
  foreign key (branch_id, salon_id) references public.branches(id, salon_id),
  foreign key (customer_id, salon_id) references public.customers(id, salon_id),
  foreign key (appointment_id, salon_id) references public.appointments(id, salon_id),
  foreign key (cash_session_id, salon_id) references public.cash_sessions(id, salon_id)
);
create index idx_tx_salon_date on public.transactions(salon_id, branch_id, created_at desc);
create index idx_tx_customer on public.transactions(customer_id);
create trigger trg_tx_updated before update on public.transactions for each row execute function public.set_updated_at();

create table public.transaction_items (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  transaction_id uuid not null,
  item_type text not null check (item_type in ('service','product')),
  service_id uuid,
  product_id uuid,
  appointment_item_id uuid references public.appointment_items(id),
  treatment_session_id uuid references public.treatment_sessions(id),
  employee_id uuid,
  name text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price numeric(14,0) not null check (unit_price >= 0),
  discount numeric(14,0) not null default 0 check (discount >= 0),
  line_total numeric(14,0) not null check (line_total >= 0),
  check ((item_type = 'service' and service_id is not null) or (item_type = 'product' and product_id is not null)),
  foreign key (transaction_id, salon_id) references public.transactions(id, salon_id) on delete cascade,
  foreign key (employee_id, salon_id) references public.employees(id, salon_id)
);
create index idx_tx_items_tx on public.transaction_items(transaction_id);
create index idx_tx_items_emp on public.transaction_items(employee_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  transaction_id uuid not null,
  method public.payment_method not null,
  amount numeric(14,0) not null check (amount > 0),
  reference text,
  paid_at timestamptz not null default now(),
  received_by uuid not null,
  cash_session_id uuid,
  note text,
  foreign key (transaction_id, salon_id) references public.transactions(id, salon_id) on delete cascade,
  foreign key (cash_session_id, salon_id) references public.cash_sessions(id, salon_id)
);
create index idx_payments_tx on public.payments(transaction_id);
create index idx_payments_salon_date on public.payments(salon_id, paid_at);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  transaction_id uuid not null,
  amount numeric(14,0) not null check (amount > 0),
  method public.payment_method not null default 'cash',
  reason text not null,
  refunded_by uuid not null,
  refunded_at timestamptz not null default now(),
  cash_session_id uuid,
  foreign key (transaction_id, salon_id) references public.transactions(id, salon_id) on delete cascade
);
create index idx_refunds_salon_date on public.refunds(salon_id, refunded_at);

create table public.commission_payouts (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  employee_id uuid not null,
  amount numeric(14,0) not null check (amount > 0),
  period_from date,
  period_to date,
  paid_by uuid not null,
  paid_at timestamptz not null default now(),
  note text,
  unique (id, salon_id),
  foreign key (employee_id, salon_id) references public.employees(id, salon_id)
);
create table public.commission_entries (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  employee_id uuid not null,
  transaction_id uuid not null,
  transaction_item_id uuid not null references public.transaction_items(id) on delete cascade,
  base_amount numeric(14,0) not null,
  rule_type public.commission_type not null,   -- snapshot of the rule used
  rule_value numeric(14,2) not null,           -- snapshot
  amount numeric(14,0) not null,               -- may be negative for refund adjustments of already-paid commissions
  is_adjustment boolean not null default false,
  status text not null default 'unpaid' check (status in ('unpaid','paid','reversed')),
  payout_id uuid,
  created_at timestamptz not null default now(),
  foreign key (employee_id, salon_id) references public.employees(id, salon_id),
  foreign key (transaction_id, salon_id) references public.transactions(id, salon_id) on delete cascade,
  foreign key (payout_id, salon_id) references public.commission_payouts(id, salon_id)
);
create index idx_comm_emp on public.commission_entries(employee_id, status);

-- ───────── Finance ─────────
create table public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  name text not null,
  is_system boolean not null default false,
  unique (salon_id, name),
  unique (id, salon_id)
);
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid,
  category_id uuid,
  description text not null,
  amount numeric(14,0) not null check (amount > 0),
  spent_on date not null default current_date,
  source_type text,           -- e.g. 'purchase_order','commission_payout'
  source_id uuid,
  created_by uuid,
  created_at timestamptz not null default now(),
  foreign key (branch_id, salon_id) references public.branches(id, salon_id),
  foreign key (category_id, salon_id) references public.expense_categories(id, salon_id)
);
create index idx_expenses_salon_date on public.expenses(salon_id, spent_on);

create table public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  cash_session_id uuid,
  direction text not null check (direction in ('in','out')),
  amount numeric(14,0) not null check (amount > 0),
  reason text not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  foreign key (branch_id, salon_id) references public.branches(id, salon_id),
  foreign key (cash_session_id, salon_id) references public.cash_sessions(id, salon_id)
);

-- ───────── System ─────────
create table public.notification_templates (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid references public.salons(id) on delete cascade, -- null = platform default
  code text not null check (code in ('booking_received','booking_confirmed','reminder','next_session','schedule_changed','cancelled','payment')),
  channel text not null default 'whatsapp' check (channel in ('whatsapp','in_app')),
  body text not null
);
create unique index uq_notif_tpl on public.notification_templates (coalesce(salon_id,'00000000-0000-0000-0000-000000000000'::uuid), code, channel);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text,
  kind text not null default 'info',
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index idx_notif_user on public.notifications(user_id, created_at desc);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid references public.salons(id) on delete set null,
  actor_id uuid,
  action text not null,
  entity_type text,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index idx_audit_salon on public.audit_logs(salon_id, created_at desc);
create index idx_audit_action on public.audit_logs(action, created_at desc);

create table public.customer_phone_verifications (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid references public.salons(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  phone text not null,
  code_hash text not null,
  provider text not null default 'unconfigured',
  attempts int not null default 0,
  expires_at timestamptz not null,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);
create index idx_phone_ver_user on public.customer_phone_verifications(user_id, created_at desc);
