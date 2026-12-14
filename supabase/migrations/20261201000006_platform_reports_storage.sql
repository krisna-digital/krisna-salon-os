-- KRISNA SalonOS — 006 Platform admin, plan limits, staff provisioning, reports, notification templates, storage

-- ───────── Subscription plan helpers ─────────
create or replace function public._current_plan(p_salon uuid) returns public.plans
language plpgsql stable security definer set search_path = public as $$
declare p public.plans;
begin
  select pl.* into p from public.subscriptions s join public.plans pl on pl.id = s.plan_id
   where s.salon_id = p_salon and s.status in ('trial','active','past_due') and s.starts_on <= current_date and (s.ends_on is null or s.ends_on >= current_date)
   order by s.created_at desc limit 1;
  return p;
end $$;

-- true when the salon has never had a subscription (legacy/demo) or the current plan includes the feature; expired => false
create or replace function public._plan_feature(p_salon uuid, p_feature text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare p public.plans; v_any boolean;
begin
  select exists (select 1 from public.subscriptions where salon_id = p_salon) into v_any;
  if not v_any then return true; end if;
  p := public._current_plan(p_salon);
  if p.id is null then return false; end if;
  return case p_feature when 'reports' then p.feature_reports when 'inventory' then p.feature_inventory when 'treatment_programs' then p.feature_treatment_programs else true end;
end $$;

create or replace function public.enforce_plan_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.plans; v_any boolean; v_count int; v_max int;
begin
  select exists (select 1 from public.subscriptions where salon_id = new.salon_id) into v_any;
  if not v_any then return new; end if;
  p := public._current_plan(new.salon_id);
  if p.id is null then raise exception 'SUBSCRIPTION_EXPIRED: langganan salon tidak aktif, hubungi KRISNA DIGITAL' using errcode = 'P0001'; end if;
  if tg_table_name = 'employees' then
    v_max := p.max_employees; select count(*) into v_count from public.employees where salon_id = new.salon_id and is_active;
  elsif tg_table_name = 'branches' then
    v_max := p.max_branches; select count(*) into v_count from public.branches where salon_id = new.salon_id and is_active;
  elsif tg_table_name = 'customers' then
    v_max := p.max_customers; select count(*) into v_count from public.customers where salon_id = new.salon_id;
  end if;
  if v_max is not null and v_count >= v_max then
    raise exception 'PLAN_LIMIT_REACHED: batas paket % tercapai (maks %)', p.name, v_max using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_limit_employees before insert on public.employees for each row execute function public.enforce_plan_limit();
create trigger trg_limit_branches before insert on public.branches for each row execute function public.enforce_plan_limit();
create trigger trg_limit_customers before insert on public.customers for each row execute function public.enforce_plan_limit();

-- ───────── Provisioning ─────────
create or replace function public._provision_salon(p_name text, p_slug text, p_owner uuid, p_plan_code text, p_brand text, p_is_demo boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_salon uuid; v_branch uuid; v_plan uuid; i int;
begin
  insert into public.salons (slug, name, brand_color, is_demo, created_by) values (lower(p_slug), p_name, coalesce(p_brand, '#0f766e'), p_is_demo, auth.uid()) returning id into v_salon;
  insert into public.branches (salon_id, name) values (v_salon, 'Cabang Utama') returning id into v_branch;
  insert into public.booking_settings (salon_id, branch_id) values (v_salon, v_branch);
  insert into public.salon_settings (salon_id) values (v_salon);
  for i in 1..3 loop insert into public.salon_resources (salon_id, branch_id, name, kind) values (v_salon, v_branch, 'Bed ' || i, 'bed'); end loop;
  insert into public.salon_resources (salon_id, branch_id, name, kind) values (v_salon, v_branch, 'Kursi Treatment', 'alternative');
  if p_owner is not null then
    insert into public.salon_members (salon_id, user_id, role, permissions, created_by)
      values (v_salon, p_owner, 'owner', '{"override":true,"schedule_next":true,"refund":true,"manage_cash":true}'::jsonb, auth.uid());
  end if;
  select id into v_plan from public.plans where code = p_plan_code and is_active;
  if v_plan is not null then
    insert into public.subscriptions (salon_id, plan_id, status, payment_status, starts_on, ends_on, changed_by)
      values (v_salon, v_plan, case when p_is_demo then 'active' else 'trial' end::public.subscription_status, 'unpaid', current_date, case when p_is_demo then null else current_date + 14 end, auth.uid());
  end if;
  insert into public.expense_categories (salon_id, name, is_system) values (v_salon, 'Sewa & utilitas', false), (v_salon, 'Gaji & upah', false), (v_salon, 'Peralatan', false), (v_salon, 'Pemasaran', false), (v_salon, 'Lain-lain', false);
  return v_salon;
end $$;
revoke all on function public._provision_salon(text, text, uuid, text, text, boolean) from public, anon, authenticated;

create or replace function public.platform_provision_salon(p_name text, p_slug text, p_owner uuid, p_plan_code text default 'starter', p_brand text default '#0f766e') returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not public.is_platform_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_owner is null or not exists (select 1 from auth.users where id = p_owner) then raise exception 'OWNER_NOT_FOUND' using errcode = 'P0001'; end if;
  v := public._provision_salon(p_name, p_slug, p_owner, p_plan_code, p_brand, false);
  perform public.write_audit(v, 'platform.salon_created', 'salon', v, jsonb_build_object('slug', p_slug, 'plan', p_plan_code));
  return v;
end $$;

create or replace function public.platform_set_salon_active(p_salon uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  update public.salons set is_active = p_active where id = p_salon;   -- data is retained; access is blocked by has_role()
  perform public.write_audit(p_salon, 'platform.salon_' || case when p_active then 'activated' else 'deactivated' end, 'salon', p_salon, '{}'::jsonb);
end $$;

create or replace function public.platform_change_plan(p_salon uuid, p_plan uuid, p_status public.subscription_status, p_starts date, p_ends date, p_payment public.payment_status, p_notes text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not public.is_platform_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  insert into public.subscriptions (salon_id, plan_id, status, payment_status, starts_on, ends_on, notes, changed_by)
    values (p_salon, p_plan, p_status, p_payment, coalesce(p_starts, current_date), p_ends, p_notes, auth.uid()) returning id into v;
  perform public.write_audit(p_salon, 'platform.plan_changed', 'subscription', v, jsonb_build_object('plan_id', p_plan, 'status', p_status, 'ends_on', p_ends));
  return v;
end $$;

-- Aggregated platform view: counts only, no customer personal data
create or replace function public.platform_salon_overview() returns table (
  id uuid, slug text, name text, is_active boolean, is_demo boolean, created_at timestamptz,
  plan_name text, sub_status public.subscription_status, sub_ends_on date, payment_status public.payment_status,
  branches bigint, employees bigint, customers bigint, appointments_30d bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return query
  select s.id, s.slug, s.name, s.is_active, s.is_demo, s.created_at,
    pl.name, sub.status, sub.ends_on, sub.payment_status,
    (select count(*) from public.branches b where b.salon_id = s.id),
    (select count(*) from public.employees e where e.salon_id = s.id and e.is_active),
    (select count(*) from public.customers c where c.salon_id = s.id),
    (select count(*) from public.appointments a where a.salon_id = s.id and a.created_at >= now() - interval '30 days')
  from public.salons s
  left join lateral (select * from public.subscriptions x where x.salon_id = s.id order by x.created_at desc limit 1) sub on true
  left join public.plans pl on pl.id = sub.plan_id
  order by s.created_at desc;
end $$;

create or replace function public.platform_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return jsonb_build_object(
    'salons_total', (select count(*) from public.salons), 'salons_active', (select count(*) from public.salons where is_active),
    'subscriptions_active', (select count(distinct salon_id) from public.subscriptions where status in ('trial','active') and (ends_on is null or ends_on >= current_date)),
    'users_staff', (select count(distinct user_id) from public.salon_members where role <> 'customer' and is_active),
    'customers_total', (select count(*) from public.customers),
    'appointments_30d', (select count(*) from public.appointments where created_at >= now() - interval '30 days'),
    'transactions_30d', (select count(*) from public.transactions where created_at >= now() - interval '30 days'),
    'by_plan', coalesce((select jsonb_agg(jsonb_build_object('plan', x.name, 'salons', x.n)) from (
        select pl.name, count(*) n from public.salons s join lateral (select plan_id from public.subscriptions where salon_id = s.id order by created_at desc limit 1) sub on true
        join public.plans pl on pl.id = sub.plan_id group by pl.name) x), '[]'::jsonb),
    'signups_monthly', coalesce((select jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'), 'salons', (select count(*) from public.salons where date_trunc('month', created_at) = m)) order by m)
        from generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') m), '[]'::jsonb));
end $$;

-- ───────── Staff provisioning (called by Edge Function with service role only) ─────────
create or replace function public.provision_staff(p_salon uuid, p_user uuid, p_role public.member_role, p_full_name text, p_phone text, p_email text,
  p_position text, p_branch uuid, p_permissions jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_emp uuid;
begin
  if p_role not in ('admin','cashier','therapist') then raise exception 'INVALID_ROLE' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.salons where id = p_salon) then raise exception 'SALON_NOT_FOUND' using errcode = 'P0001'; end if;
  insert into public.salon_members (salon_id, user_id, role, permissions, created_by)
    values (p_salon, p_user, p_role, coalesce(p_permissions, '{}'::jsonb), p_user)
    on conflict (salon_id, user_id, role) do update set is_active = true, permissions = excluded.permissions;
  update public.profiles set full_name = coalesce(nullif(p_full_name, ''), full_name), phone = coalesce(p_phone, phone) where id = p_user;
  insert into public.employees (salon_id, branch_id, user_id, full_name, phone, email, position, is_bookable)
    values (p_salon, p_branch, p_user, p_full_name, p_phone, p_email, coalesce(p_position, initcap(p_role::text)), p_role = 'therapist') returning id into v_emp;
  insert into public.audit_logs (salon_id, actor_id, action, entity_type, entity_id, details)
    values (p_salon, null, 'staff.provisioned', 'employee', v_emp, jsonb_build_object('role', p_role, 'user_id', p_user));
  return v_emp;
end $$;
revoke all on function public.provision_staff(uuid, uuid, public.member_role, text, text, text, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.provision_staff(uuid, uuid, public.member_role, text, text, text, text, uuid, jsonb) to service_role;

create or replace function public.set_member_permissions(p_member uuid, p_permissions jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare m public.salon_members;
begin
  select * into m from public.salon_members where id = p_member;
  if not found or not public.is_owner(m.salon_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if m.role = 'owner' or m.role = 'customer' then raise exception 'INVALID_ROLE' using errcode = 'P0001'; end if;
  update public.salon_members set permissions = coalesce(p_permissions, '{}'::jsonb) where id = p_member;
  perform public.write_audit(m.salon_id, 'member.permissions_changed', 'salon_member', p_member, p_permissions);
end $$;

create or replace function public.set_member_active(p_member uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
declare m public.salon_members; v_owners int;
begin
  select * into m from public.salon_members where id = p_member;
  if not found or not public.is_manager(m.salon_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if m.role = 'owner' then
    if not public.is_owner(m.salon_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
    select count(*) into v_owners from public.salon_members where salon_id = m.salon_id and role = 'owner' and is_active and id <> p_member;
    if not p_active and v_owners = 0 then raise exception 'LAST_OWNER: salon harus memiliki minimal satu owner aktif' using errcode = 'P0001'; end if;
  end if;
  update public.salon_members set is_active = p_active where id = p_member;
  if m.role in ('admin','cashier','therapist') then update public.employees set is_active = p_active where salon_id = m.salon_id and user_id = m.user_id; end if;
  perform public.write_audit(m.salon_id, 'member.active_changed', 'salon_member', p_member, jsonb_build_object('active', p_active));
end $$;

create or replace function public.staff_link_customer_account(p_customer uuid, p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.customers; v_user uuid;
begin
  select * into c from public.customers where id = p_customer;
  if not found or not public.is_frontdesk(c.salon_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if c.user_id is not null then raise exception 'ALREADY_LINKED' using errcode = 'P0001'; end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then raise exception 'USER_NOT_FOUND: akun dengan email tersebut belum terdaftar' using errcode = 'P0001'; end if;
  if exists (select 1 from public.customers where salon_id = c.salon_id and user_id = v_user) then raise exception 'ACCOUNT_ALREADY_USED' using errcode = 'P0001'; end if;
  update public.customers set user_id = v_user where id = p_customer;
  insert into public.salon_members (salon_id, user_id, role, created_by) values (c.salon_id, v_user, 'customer', auth.uid()) on conflict (salon_id, user_id, role) do update set is_active = true;
  perform public.write_audit(c.salon_id, 'customer.account_linked', 'customer', p_customer, jsonb_build_object('user_id', v_user));
end $$;

create or replace function public.mark_notifications_read(p_ids uuid[] default null) returns void
language sql security definer set search_path = public as $$
  update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids)) $$;

-- ───────── Reports ─────────
create or replace function public._rev_net(p_salon uuid, p_branch uuid, p_from timestamptz, p_to timestamptz) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(p.amount) from public.payments p join public.transactions t on t.id = p.transaction_id
                    where p.salon_id = p_salon and p.paid_at >= p_from and p.paid_at < p_to and (p_branch is null or t.branch_id = p_branch)), 0)
       - coalesce((select sum(r.amount) from public.refunds r join public.transactions t on t.id = r.transaction_id
                    where r.salon_id = p_salon and r.refunded_at >= p_from and r.refunded_at < p_to and (p_branch is null or t.branch_id = p_branch)), 0) $$;

create or replace function public.dashboard_summary(p_salon uuid, p_branch uuid default null, p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_tz text := public._salon_tz(p_salon); v_today date := (now() at time zone v_tz)::date;
  v_from date := coalesce(p_from, date_trunc('month', (now() at time zone v_tz))::date); v_to date := coalesce(p_to, v_today);
  d0 timestamptz; d1 timestamptz; m0 timestamptz; r0 timestamptz; r1 timestamptz; v_beds int; v_in_use int; v_now_customers int;
begin
  if not public.is_frontdesk(p_salon) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  d0 := v_today::timestamp at time zone v_tz; d1 := (v_today + 1)::timestamp at time zone v_tz;
  m0 := date_trunc('month', v_today::timestamp)::timestamp at time zone v_tz;
  r0 := v_from::timestamp at time zone v_tz; r1 := (v_to + 1)::timestamp at time zone v_tz;
  select count(*) into v_beds from public.salon_resources where salon_id = p_salon and kind = 'bed' and is_active and (p_branch is null or branch_id = p_branch);
  select count(distinct rb.resource_id) into v_in_use from public.resource_bookings rb join public.salon_resources r on r.id = rb.resource_id
    where rb.salon_id = p_salon and rb.is_active and r.kind = 'bed' and rb.during @> now() and (p_branch is null or rb.branch_id = p_branch);
  select count(*) into v_now_customers from (
    select a.id from public.appointments a where a.salon_id = p_salon and a.status in ('confirmed','arrived','in_progress') and a.starts_at <= now() and a.ends_at > now() and (p_branch is null or a.branch_id = p_branch)
    union all
    select ts.id from public.treatment_sessions ts where ts.salon_id = p_salon and ts.status in ('scheduled','confirmed','arrived','in_progress') and ts.starts_at <= now() and ts.ends_at > now() and (p_branch is null or ts.branch_id = p_branch)) x;
  return jsonb_build_object(
    'total_customers', (select count(*) from public.customers where salon_id = p_salon),
    'bookings_today', (select count(*) from public.appointments where salon_id = p_salon and status not in ('cancelled') and starts_at >= d0 and starts_at < d1 and (p_branch is null or branch_id = p_branch))
                    + (select count(*) from public.treatment_sessions where salon_id = p_salon and status not in ('cancelled','no_show') and starts_at >= d0 and starts_at < d1 and (p_branch is null or branch_id = p_branch)),
    'bookings_upcoming', (select count(*) from public.appointments where salon_id = p_salon and status in ('pending','confirmed') and starts_at >= d1 and (p_branch is null or branch_id = p_branch))
                    + (select count(*) from public.treatment_sessions where salon_id = p_salon and status in ('scheduled','confirmed') and starts_at >= d1 and (p_branch is null or branch_id = p_branch)),
    'in_treatment_now', (select count(*) from public.appointments where salon_id = p_salon and status = 'in_progress' and (p_branch is null or branch_id = p_branch))
                      + (select count(*) from public.treatment_sessions where salon_id = p_salon and status = 'in_progress' and (p_branch is null or branch_id = p_branch)),
    'transactions_today', (select count(*) from public.transactions where salon_id = p_salon and created_at >= d0 and created_at < d1 and (p_branch is null or branch_id = p_branch)),
    'revenue_today', public._rev_net(p_salon, p_branch, d0, d1),
    'revenue_month', public._rev_net(p_salon, p_branch, m0, d1),
    'revenue_range', public._rev_net(p_salon, p_branch, r0, r1),
    'expenses_range', (select coalesce(sum(amount), 0) from public.expenses where salon_id = p_salon and spent_on between v_from and v_to and (p_branch is null or branch_id = p_branch or branch_id is null)),
    'est_profit_range', public._rev_net(p_salon, p_branch, r0, r1) - (select coalesce(sum(amount), 0) from public.expenses where salon_id = p_salon and spent_on between v_from and v_to and (p_branch is null or branch_id = p_branch or branch_id is null)),
    'beds_total', v_beds, 'beds_in_use', v_in_use, 'beds_available', greatest(v_beds - v_in_use, 0),
    'normal_capacity', v_beds, 'actual_customers_now', v_now_customers,
    'staff_on_duty', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.full_name) order by e.full_name) from public.employees e
        where e.salon_id = p_salon and e.is_active and e.is_bookable and (p_branch is null or e.branch_id is null or e.branch_id = p_branch)
          and exists (select 1 from public.employee_schedules s where s.employee_id = e.id and s.weekday = extract(dow from (now() at time zone v_tz))::int
                      and s.start_time <= (now() at time zone v_tz)::time and s.end_time > (now() at time zone v_tz)::time)
          and not exists (select 1 from public.employee_schedule_exceptions x where x.employee_id = e.id and x.on_date = v_today and x.is_off)), '[]'::jsonb),
    'pending_confirmation', (select count(*) from public.appointments where salon_id = p_salon and status = 'pending' and (p_branch is null or branch_id = p_branch)),
    'active_programs', (select count(*) from public.treatment_plans where salon_id = p_salon and status = 'active' and (p_branch is null or branch_id = p_branch)),
    'low_stock', coalesce((select jsonb_agg(jsonb_build_object('id', pr.id, 'name', pr.name, 'quantity', coalesce(b.q, 0), 'min_stock', pr.min_stock, 'unit', pr.unit) order by pr.name)
        from public.products pr left join lateral (select sum(quantity) q from public.inventory_balances ib where ib.product_id = pr.id and (p_branch is null or ib.branch_id = p_branch)) b on true
        where pr.salon_id = p_salon and pr.is_active and coalesce(b.q, 0) <= pr.min_stock and pr.min_stock > 0), '[]'::jsonb));
end $$;

create or replace function public.dashboard_series(p_salon uuid, p_branch uuid default null, p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_tz text := public._salon_tz(p_salon); v_today date := (now() at time zone v_tz)::date;
  v_from date := coalesce(p_from, v_today - 29); v_to date := coalesce(p_to, v_today); r0 timestamptz; r1 timestamptz;
begin
  if not public.is_frontdesk(p_salon) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  r0 := v_from::timestamp at time zone v_tz; r1 := (v_to + 1)::timestamp at time zone v_tz;
  return jsonb_build_object(
    'revenue_daily', coalesce((select jsonb_agg(jsonb_build_object('day', d::date, 'revenue',
        public._rev_net(p_salon, p_branch, d::timestamp at time zone v_tz, (d::date + 1)::timestamp at time zone v_tz)) order by d)
        from generate_series(v_from::timestamp, v_to::timestamp, interval '1 day') d), '[]'::jsonb),
    'revenue_monthly', coalesce((select jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'), 'revenue',
        public._rev_net(p_salon, p_branch, m at time zone v_tz, (m + interval '1 month') at time zone v_tz)) order by m)
        from generate_series(date_trunc('month', v_today::timestamp) - interval '11 months', date_trunc('month', v_today::timestamp), interval '1 month') m), '[]'::jsonb),
    'top_services', coalesce((select jsonb_agg(x order by x.revenue desc) from (
        select ti.name, sum(ti.quantity) qty, sum(ti.line_total) revenue from public.transaction_items ti join public.transactions t on t.id = ti.transaction_id
        where ti.salon_id = p_salon and ti.item_type = 'service' and t.payment_status not in ('void','refunded') and t.created_at >= r0 and t.created_at < r1 and (p_branch is null or t.branch_id = p_branch)
        group by ti.name order by sum(ti.line_total) desc limit 8) x), '[]'::jsonb),
    'customers_monthly', coalesce((select jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'),
        'new_customers', (select count(*) from public.customers c where c.salon_id = p_salon and date_trunc('month', c.created_at at time zone v_tz) = m),
        'total', (select count(*) from public.customers c where c.salon_id = p_salon and (c.created_at at time zone v_tz) < m + interval '1 month')) order by m)
        from generate_series(date_trunc('month', v_today::timestamp) - interval '11 months', date_trunc('month', v_today::timestamp), interval '1 month') m), '[]'::jsonb),
    'employee_performance', coalesce((select jsonb_agg(x order by x.revenue desc) from (
        select e.full_name as name, count(ti.id) services, coalesce(sum(ti.line_total), 0) revenue,
          coalesce((select sum(ce.amount) from public.commission_entries ce where ce.employee_id = e.id and ce.created_at >= r0 and ce.created_at < r1), 0) commission
        from public.employees e left join public.transaction_items ti on ti.employee_id = e.id and ti.item_type = 'service'
          and exists (select 1 from public.transactions t where t.id = ti.transaction_id and t.payment_status not in ('void','refunded') and t.created_at >= r0 and t.created_at < r1 and (p_branch is null or t.branch_id = p_branch))
        where e.salon_id = p_salon and e.is_active and e.is_bookable group by e.id, e.full_name) x), '[]'::jsonb),
    'bed_usage_daily', coalesce((select jsonb_agg(jsonb_build_object('day', d::date, 'bed_hours', round(coalesce((
          select sum(extract(epoch from (upper(rb.during * tstzrange(d::timestamp at time zone v_tz, (d::date + 1)::timestamp at time zone v_tz)) - lower(rb.during * tstzrange(d::timestamp at time zone v_tz, (d::date + 1)::timestamp at time zone v_tz)))) / 3600)
          from public.resource_bookings rb join public.salon_resources r on r.id = rb.resource_id
          where rb.salon_id = p_salon and rb.is_active and r.kind = 'bed' and (p_branch is null or rb.branch_id = p_branch)
            and rb.during && tstzrange(d::timestamp at time zone v_tz, (d::date + 1)::timestamp at time zone v_tz)), 0)::numeric, 1)) order by d)
        from generate_series(v_from::timestamp, v_to::timestamp, interval '1 day') d), '[]'::jsonb),
    'expenses_daily', coalesce((select jsonb_agg(jsonb_build_object('day', x.spent_on, 'amount', x.amount) order by x.spent_on) from (
        select spent_on, sum(amount) amount from public.expenses where salon_id = p_salon and spent_on between v_from and v_to and (p_branch is null or branch_id = p_branch or branch_id is null) group by spent_on) x), '[]'::jsonb));
end $$;

-- Finance: sales value vs cash received vs receivables vs expenses vs commissions vs estimated profit
create or replace function public.finance_report(p_salon uuid, p_branch uuid default null, p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_tz text := public._salon_tz(p_salon); v_today date := (now() at time zone v_tz)::date;
  v_from date := coalesce(p_from, date_trunc('month', v_today::timestamp)::date); v_to date := coalesce(p_to, v_today); r0 timestamptz; r1 timestamptz;
  v_sales numeric; v_cash numeric; v_recv numeric; v_exp numeric; v_comm_accr numeric; v_comm_unpaid numeric;
begin
  if not public.is_manager(p_salon) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not public._plan_feature(p_salon, 'reports') then raise exception 'FEATURE_NOT_IN_PLAN: paket langganan tidak mencakup laporan keuangan' using errcode = 'P0001'; end if;
  r0 := v_from::timestamp at time zone v_tz; r1 := (v_to + 1)::timestamp at time zone v_tz;
  select coalesce(sum(total), 0) into v_sales from public.transactions where salon_id = p_salon and payment_status <> 'void' and created_at >= r0 and created_at < r1 and (p_branch is null or branch_id = p_branch);
  v_cash := public._rev_net(p_salon, p_branch, r0, r1);
  select coalesce(sum(total - paid_amount), 0) into v_recv from public.transactions where salon_id = p_salon and payment_status in ('unpaid','partial') and created_at >= r0 and created_at < r1 and (p_branch is null or branch_id = p_branch);
  select coalesce(sum(amount), 0) into v_exp from public.expenses where salon_id = p_salon and spent_on between v_from and v_to and (p_branch is null or branch_id = p_branch or branch_id is null);
  select coalesce(sum(amount), 0) into v_comm_accr from public.commission_entries where salon_id = p_salon and status <> 'reversed' and created_at >= r0 and created_at < r1;
  select coalesce(sum(amount), 0) into v_comm_unpaid from public.commission_entries where salon_id = p_salon and status = 'unpaid';
  return jsonb_build_object('from', v_from, 'to', v_to, 'sales_value', v_sales, 'cash_received', v_cash, 'receivables', v_recv,
    'expenses', v_exp, 'commission_accrued', v_comm_accr, 'commission_unpaid_total', v_comm_unpaid, 'estimated_profit', v_cash - v_exp,
    'by_method', coalesce((select jsonb_agg(jsonb_build_object('method', x.method, 'amount', x.amt)) from (
        select p.method, sum(p.amount) amt from public.payments p join public.transactions t on t.id = p.transaction_id
        where p.salon_id = p_salon and p.paid_at >= r0 and p.paid_at < r1 and (p_branch is null or t.branch_id = p_branch) group by p.method) x), '[]'::jsonb),
    'expenses_by_category', coalesce((select jsonb_agg(jsonb_build_object('category', x.name, 'amount', x.amt) order by x.amt desc) from (
        select coalesce(c.name, 'Tanpa kategori') name, sum(e.amount) amt from public.expenses e left join public.expense_categories c on c.id = e.category_id
        where e.salon_id = p_salon and e.spent_on between v_from and v_to and (p_branch is null or e.branch_id = p_branch or e.branch_id is null) group by 1) x), '[]'::jsonb));
end $$;

revoke all on function public._current_plan(uuid), public._plan_feature(uuid, text), public._rev_net(uuid, uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.platform_provision_salon(text, text, uuid, text, text), public.platform_set_salon_active(uuid, boolean),
  public.platform_change_plan(uuid, uuid, public.subscription_status, date, date, public.payment_status, text), public.platform_salon_overview(), public.platform_stats(),
  public.set_member_permissions(uuid, jsonb), public.set_member_active(uuid, boolean), public.staff_link_customer_account(uuid, text), public.mark_notifications_read(uuid[]),
  public.dashboard_summary(uuid, uuid, date, date), public.dashboard_series(uuid, uuid, date, date), public.finance_report(uuid, uuid, date, date) from public, anon;
grant execute on function public.platform_provision_salon(text, text, uuid, text, text), public.platform_set_salon_active(uuid, boolean),
  public.platform_change_plan(uuid, uuid, public.subscription_status, date, date, public.payment_status, text), public.platform_salon_overview(), public.platform_stats(),
  public.set_member_permissions(uuid, jsonb), public.set_member_active(uuid, boolean), public.staff_link_customer_account(uuid, text), public.mark_notifications_read(uuid[]),
  public.dashboard_summary(uuid, uuid, date, date), public.dashboard_series(uuid, uuid, date, date), public.finance_report(uuid, uuid, date, date) to authenticated;

-- ───────── Default plans & notification templates ─────────
insert into public.plans (code, name, price_idr, max_branches, max_employees, max_customers, max_storage_mb, feature_reports, feature_inventory, feature_treatment_programs) values
  ('starter', 'Starter', 99000, 1, 5, 500, 500, false, false, true),
  ('professional', 'Professional', 249000, 3, 20, 5000, 5000, true, true, true),
  ('business', 'Business', 499000, null, null, null, 20000, true, true, true)
on conflict (code) do nothing;

insert into public.notification_templates (salon_id, code, channel, body) values
  (null, 'booking_received', 'whatsapp', 'Halo {nama}, permintaan booking Anda di {salon} untuk {layanan} pada {tanggal} pukul {jam} telah kami terima dan menunggu konfirmasi. Terima kasih.'),
  (null, 'booking_confirmed', 'whatsapp', 'Halo {nama}, booking Anda di {salon} telah DIKONFIRMASI: {layanan}, {tanggal} pukul {jam}. Sampai jumpa!'),
  (null, 'reminder', 'whatsapp', 'Halo {nama}, pengingat treatment di {salon} pada {tanggal} pukul {jam} ({layanan}). Mohon hadir tepat waktu.'),
  (null, 'next_session', 'whatsapp', 'Halo {nama}, sesi berikutnya program {program} (sesi {sesi}) telah dijadwalkan oleh {salon} pada {tanggal} pukul {jam}. Mohon konfirmasi kehadiran Anda.'),
  (null, 'schedule_changed', 'whatsapp', 'Halo {nama}, jadwal Anda di {salon} diubah menjadi {tanggal} pukul {jam} ({layanan}). Mohon maaf atas perubahan ini.'),
  (null, 'cancelled', 'whatsapp', 'Halo {nama}, booking Anda di {salon} untuk {tanggal} pukul {jam} telah dibatalkan. Hubungi kami untuk menjadwalkan ulang.'),
  (null, 'payment', 'whatsapp', 'Halo {nama}, pembayaran sebesar {total} di {salon} telah kami terima. Terima kasih atas kunjungan Anda.')
on conflict do nothing;

-- ───────── Storage ─────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('salon-public', 'salon-public', true, 5242880, array['image/jpeg','image/png','image/webp','image/svg+xml']),
  ('customer-private', 'customer-private', false, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- salon-public: path "<salon_id>/<file>" — world-readable branding/service/staff images; only managers of that salon write
create policy salon_public_read on storage.objects for select to anon, authenticated using (bucket_id = 'salon-public');
create policy salon_public_insert on storage.objects for insert to authenticated with check (bucket_id = 'salon-public' and public.is_manager(public.storage_salon_id(name)));
create policy salon_public_update on storage.objects for update to authenticated using (bucket_id = 'salon-public' and public.is_manager(public.storage_salon_id(name)));
create policy salon_public_delete on storage.objects for delete to authenticated using (bucket_id = 'salon-public' and public.is_manager(public.storage_salon_id(name)));

-- customer-private: path "<salon_id>/<customer_id>/<file>" — before/after photos
create policy cust_private_read on storage.objects for select to authenticated using (
  bucket_id = 'customer-private' and (
    public.is_frontdesk(public.storage_salon_id(name))
    or public.is_my_customer(public.storage_salon_id(name), public.storage_customer_id(name))
    or public.therapist_has_customer(public.storage_salon_id(name), public.storage_customer_id(name))));
create policy cust_private_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'customer-private' and public.is_staff(public.storage_salon_id(name))
  and exists (select 1 from public.customers c where c.id = public.storage_customer_id(name) and c.salon_id = public.storage_salon_id(name)));
create policy cust_private_update on storage.objects for update to authenticated using (bucket_id = 'customer-private' and public.is_frontdesk(public.storage_salon_id(name)));
create policy cust_private_delete on storage.objects for delete to authenticated using (bucket_id = 'customer-private' and public.is_manager(public.storage_salon_id(name)));
