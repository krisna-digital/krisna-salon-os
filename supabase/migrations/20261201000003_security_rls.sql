-- KRISNA SalonOS — 003 Security: helper functions, grants, Row Level Security, directory views
-- Principle: frontend never supplies trusted salon_id/role. Reads are gated by RLS; critical writes go through SECURITY DEFINER RPCs (migration 004+).

-- ───────── Access helper functions (SECURITY DEFINER, fixed search_path) ─────────
create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from public.platform_admins pa where pa.user_id = auth.uid() and pa.is_active)
$$;

create or replace function public.has_role(p_salon uuid, p_roles public.member_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from public.salon_members m
    join public.salons s on s.id = m.salon_id
    where m.salon_id = p_salon and m.user_id = auth.uid() and m.is_active and s.is_active and m.role = any (p_roles))
$$;

create or replace function public.is_member(p_salon uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(p_salon, array['owner','admin','cashier','therapist','customer']::public.member_role[]) $$;
create or replace function public.is_staff(p_salon uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(p_salon, array['owner','admin','cashier','therapist']::public.member_role[]) $$;
create or replace function public.is_manager(p_salon uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(p_salon, array['owner','admin']::public.member_role[]) $$;
create or replace function public.is_owner(p_salon uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(p_salon, array['owner']::public.member_role[]) $$;
-- front-desk = people who may see customer and money data in the salon
create or replace function public.is_frontdesk(p_salon uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(p_salon, array['owner','admin','cashier']::public.member_role[]) $$;

-- Granular permission toggles (owner always true; others need permissions->>perm = 'true')
create or replace function public.has_perm(p_salon uuid, p_perm text) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from public.salon_members m join public.salons s on s.id = m.salon_id
    where m.salon_id = p_salon and m.user_id = auth.uid() and m.is_active and s.is_active
      and m.role in ('owner','admin','cashier','therapist')
      and (m.role = 'owner' or coalesce(m.permissions ->> p_perm, 'false') = 'true'))
$$;

create or replace function public.my_employee_id(p_salon uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select e.id from public.employees e where e.salon_id = p_salon and e.user_id = auth.uid() and e.is_active limit 1 $$;

create or replace function public.is_my_customer(p_salon uuid, p_customer uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from public.customers c where c.id = p_customer and c.salon_id = p_salon and c.user_id = auth.uid()) $$;

-- Therapist may see a customer only when assigned to them (appointment item or treatment session)
create or replace function public.therapist_has_customer(p_salon uuid, p_customer uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(p_salon, array['therapist']::public.member_role[]) and exists (
    select 1 where public.my_employee_id(p_salon) is not null and (
      exists (select 1 from public.appointment_items ai join public.appointments a on a.id = ai.appointment_id and a.salon_id = ai.salon_id
              where ai.salon_id = p_salon and a.customer_id = p_customer and ai.employee_id = public.my_employee_id(p_salon))
      or exists (select 1 from public.treatment_sessions ts where ts.salon_id = p_salon and ts.customer_id = p_customer and ts.employee_id = public.my_employee_id(p_salon))))
$$;

create or replace function public.therapist_has_appointment(p_salon uuid, p_appointment uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(p_salon, array['therapist']::public.member_role[]) and public.my_employee_id(p_salon) is not null and exists (
    select 1 from public.appointment_items ai where ai.salon_id = p_salon and ai.appointment_id = p_appointment and ai.employee_id = public.my_employee_id(p_salon)) $$;

create or replace function public.therapist_has_plan(p_salon uuid, p_plan uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(p_salon, array['therapist']::public.member_role[]) and public.my_employee_id(p_salon) is not null and exists (
    select 1 from public.treatment_sessions ts where ts.salon_id = p_salon and ts.plan_id = p_plan and ts.employee_id = public.my_employee_id(p_salon)) $$;

-- Safe uuid extraction from storage path "<salon_uuid>/..."
create or replace function public.storage_salon_id(p_name text) returns uuid
language sql immutable set search_path = public as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
              then split_part(p_name, '/', 1)::uuid end $$;
create or replace function public.storage_customer_id(p_name text) returns uuid
language sql immutable set search_path = public as $$
  select case when split_part(p_name, '/', 2) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
              then split_part(p_name, '/', 2)::uuid end $$;

revoke all on function public.is_platform_admin(), public.has_role(uuid, public.member_role[]), public.is_member(uuid), public.is_staff(uuid),
  public.is_manager(uuid), public.is_owner(uuid), public.is_frontdesk(uuid), public.has_perm(uuid, text), public.my_employee_id(uuid),
  public.is_my_customer(uuid, uuid), public.therapist_has_customer(uuid, uuid), public.therapist_has_appointment(uuid, uuid),
  public.therapist_has_plan(uuid, uuid), public.storage_salon_id(text), public.storage_customer_id(text) from public, anon;
grant execute on function public.is_platform_admin(), public.has_role(uuid, public.member_role[]), public.is_member(uuid), public.is_staff(uuid),
  public.is_manager(uuid), public.is_owner(uuid), public.is_frontdesk(uuid), public.has_perm(uuid, text), public.my_employee_id(uuid),
  public.is_my_customer(uuid, uuid), public.therapist_has_customer(uuid, uuid), public.therapist_has_appointment(uuid, uuid),
  public.therapist_has_plan(uuid, uuid), public.storage_salon_id(text), public.storage_customer_id(text) to authenticated;

-- ───────── Enable RLS everywhere ─────────
do $$ declare r record; begin
  for r in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', r.tablename);
  end loop;
end $$;

-- ───────── Table privileges: deny by default, grant minimum (RLS then narrows rows) ─────────
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon;

grant select on all tables in schema public to authenticated;
revoke select on public.customer_phone_verifications from authenticated;

-- direct writes allowed only where policies below also allow them
grant insert, update, delete on public.branches, public.booking_settings, public.salon_resources, public.service_categories, public.services,
  public.employees, public.employee_services, public.employee_schedules, public.employee_schedule_exceptions, public.commission_rules,
  public.booking_blackouts, public.suppliers, public.products, public.service_materials, public.expense_categories, public.expenses,
  public.customer_tags, public.customer_tag_assignments, public.notification_templates, public.purchase_orders, public.purchase_order_items to authenticated;
grant insert, update on public.salon_settings to authenticated;
grant insert on public.customers, public.customer_notes, public.customer_consents to authenticated;
grant update (full_name, phone, email, birth_date, gender, address, preferences) on public.customers to authenticated;
grant update (name, tagline, description, logo_path, cover_path, brand_color, address, whatsapp, show_therapists) on public.salons to authenticated;
grant update (full_name, phone, avatar_path) on public.profiles to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- ───────── Policies ─────────
-- salons
create policy salons_select on public.salons for select to authenticated using (public.is_member(id) or public.is_platform_admin());
create policy salons_update on public.salons for update to authenticated using (public.is_owner(id)) with check (public.is_owner(id));

-- branches / booking settings / resources / blackouts
create policy branches_select on public.branches for select to authenticated using (public.is_member(salon_id) or public.is_platform_admin());
create policy branches_write on public.branches for all to authenticated using (public.is_manager(salon_id)) with check (public.is_manager(salon_id));
create policy bs_select on public.booking_settings for select to authenticated using (public.is_staff(salon_id));
create policy bs_write on public.booking_settings for all to authenticated using (public.is_manager(salon_id)) with check (public.is_manager(salon_id));
create policy res_select on public.salon_resources for select to authenticated using (public.is_staff(salon_id));
create policy res_write on public.salon_resources for all to authenticated using (public.is_manager(salon_id)) with check (public.is_manager(salon_id));
create policy blk_select on public.booking_blackouts for select to authenticated using (public.is_staff(salon_id));
create policy blk_write on public.booking_blackouts for all to authenticated using (public.is_manager(salon_id)) with check (public.is_manager(salon_id));

-- profiles
create policy profiles_self on public.profiles for select to authenticated using (id = auth.uid());
create policy profiles_staff_view on public.profiles for select to authenticated using (
  exists (select 1 from public.salon_members m where m.user_id = profiles.id and public.is_manager(m.salon_id)));
create policy profiles_update_self on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- membership & platform
create policy members_select on public.salon_members for select to authenticated using (user_id = auth.uid() or public.is_manager(salon_id));
create policy padmins_self on public.platform_admins for select to authenticated using (user_id = auth.uid());
create policy plans_select on public.plans for select to authenticated using (true);
create policy plans_write on public.plans for all to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());
grant insert, update, delete on public.plans to authenticated;
create policy subs_select on public.subscriptions for select to authenticated using (public.is_owner(salon_id) or public.is_platform_admin());
create policy subs_write on public.subscriptions for all to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());
grant insert, update on public.subscriptions to authenticated;
create policy settings_select on public.salon_settings for select to authenticated using (public.is_staff(salon_id));
create policy settings_write on public.salon_settings for all to authenticated using (public.is_manager(salon_id)) with check (public.is_manager(salon_id));

-- customers
create policy cust_select on public.customers for select to authenticated using (
  public.is_frontdesk(salon_id) or user_id = auth.uid() or public.therapist_has_customer(salon_id, id));
create policy cust_insert on public.customers for insert to authenticated with check (public.is_frontdesk(salon_id));
create policy cust_update on public.customers for update to authenticated
  using (public.is_frontdesk(salon_id) or user_id = auth.uid()) with check (public.is_frontdesk(salon_id) or user_id = auth.uid());
create policy cnotes_all on public.customer_notes for all to authenticated using (public.is_frontdesk(salon_id)) with check (public.is_frontdesk(salon_id));
create policy ctags_all on public.customer_tags for all to authenticated using (public.is_frontdesk(salon_id)) with check (public.is_frontdesk(salon_id));
create policy ctagassign_all on public.customer_tag_assignments for all to authenticated using (public.is_frontdesk(salon_id)) with check (public.is_frontdesk(salon_id));
create policy consent_select on public.customer_consents for select to authenticated using (public.is_frontdesk(salon_id) or public.is_my_customer(salon_id, customer_id));
create policy consent_insert on public.customer_consents for insert to authenticated with check (public.is_my_customer(salon_id, customer_id) or public.is_frontdesk(salon_id));

-- services / employees
create policy svc_cat_select on public.service_categories for select to authenticated using (public.is_member(salon_id));
create policy svc_cat_write on public.service_categories for all to authenticated using (public.is_manager(salon_id)) with check (public.is_manager(salon_id));
create policy svc_select on public.services for select to authenticated using (public.is_member(salon_id));
create policy svc_write on public.services for all to authenticated using (public.is_manager(salon_id)) with check (public.is_manager(salon_id));
create policy emp_select on public.employees for select to authenticated using (public.is_staff(salon_id));
create policy emp_write on public.employees for all to authenticated using (public.is_manager(salon_id)) with check (public.is_manager(salon_id));
create policy empsvc_select on public.employee_services for select to authenticated using (public.is_staff(salon_id));
create policy empsvc_write on public.employee_services for all to authenticated using (public.is_manager(salon_id)) with check (public.is_manager(salon_id));
create policy empsch_select on public.employee_schedules for select to authenticated using (public.is_staff(salon_id));
create policy empsch_write on public.employee_schedules for all to authenticated using (public.is_manager(salon_id)) with check (public.is_manager(salon_id));
create policy empexc_select on public.employee_schedule_exceptions for select to authenticated using (public.is_staff(salon_id));
create policy empexc_write on public.employee_schedule_exceptions for all to authenticated using (public.is_manager(salon_id)) with check (public.is_manager(salon_id));
create policy comrule_select on public.commission_rules for select to authenticated using (
  public.is_manager(salon_id) or employee_id = public.my_employee_id(salon_id));
create policy comrule_write on public.commission_rules for all to authenticated using (public.is_manager(salon_id)) with check (public.is_manager(salon_id));

-- appointments (writes only through RPC)
create policy appt_select on public.appointments for select to authenticated using (
  public.is_frontdesk(salon_id) or public.is_my_customer(salon_id, customer_id) or public.therapist_has_appointment(salon_id, id));
create policy appt_items_select on public.appointment_items for select to authenticated using (
  public.is_frontdesk(salon_id) or employee_id = public.my_employee_id(salon_id)
  or exists (select 1 from public.appointments a where a.id = appointment_id and a.salon_id = appointment_items.salon_id and public.is_my_customer(a.salon_id, a.customer_id)));
create policy rb_select on public.resource_bookings for select to authenticated using (public.is_staff(salon_id));
create policy est_select on public.booking_estimates for select to authenticated using (public.is_frontdesk(salon_id));
create policy ovr_select on public.booking_overrides for select to authenticated using (public.is_manager(salon_id));

-- treatment programs (writes only through RPC)
create policy plans_t_select on public.treatment_plans for select to authenticated using (
  public.is_frontdesk(salon_id) or public.is_my_customer(salon_id, customer_id) or public.therapist_has_plan(salon_id, id));
create policy plan_items_select on public.treatment_plan_items for select to authenticated using (
  public.is_frontdesk(salon_id) or exists (select 1 from public.treatment_plans p where p.id = plan_id and p.salon_id = treatment_plan_items.salon_id and (public.is_my_customer(p.salon_id, p.customer_id) or public.therapist_has_plan(p.salon_id, p.id))));
create policy sessions_select on public.treatment_sessions for select to authenticated using (
  public.is_frontdesk(salon_id) or public.is_my_customer(salon_id, customer_id) or employee_id = public.my_employee_id(salon_id));
create policy session_notes_select on public.treatment_session_notes for select to authenticated using (
  public.is_frontdesk(salon_id) or exists (select 1 from public.treatment_sessions s where s.id = session_id and s.salon_id = treatment_session_notes.salon_id and s.employee_id = public.my_employee_id(s.salon_id)));

-- inventory
create policy sup_select on public.suppliers for select to authenticated using (public.is_manager(salon_id));
create policy sup_write on public.suppliers for all to authenticated using (public.is_manager(salon_id)) with check (public.is_manager(salon_id));
create policy prod_select on public.products for select to authenticated using (public.is_frontdesk(salon_id) or public.has_role(salon_id, array['therapist']::public.member_role[]));
create policy prod_write on public.products for all to authenticated using (public.is_manager(salon_id)) with check (public.is_manager(salon_id));
create policy invbal_select on public.inventory_balances for select to authenticated using (public.is_frontdesk(salon_id));
create policy invmov_select on public.inventory_movements for select to authenticated using (public.is_manager(salon_id));
create policy svcmat_select on public.service_materials for select to authenticated using (public.is_staff(salon_id));
create policy svcmat_write on public.service_materials for all to authenticated using (public.is_manager(salon_id)) with check (public.is_manager(salon_id));
create policy po_all on public.purchase_orders for all to authenticated using (public.is_manager(salon_id)) with check (public.is_manager(salon_id));
create policy poi_all on public.purchase_order_items for all to authenticated using (public.is_manager(salon_id)) with check (public.is_manager(salon_id));

-- POS / money (writes only through RPC)
create policy tx_select on public.transactions for select to authenticated using (public.is_frontdesk(salon_id) or public.is_my_customer(salon_id, customer_id));
create policy txi_select on public.transaction_items for select to authenticated using (
  public.is_frontdesk(salon_id) or exists (select 1 from public.transactions t where t.id = transaction_id and t.salon_id = transaction_items.salon_id and public.is_my_customer(t.salon_id, t.customer_id)));
create policy pay_select on public.payments for select to authenticated using (
  public.is_frontdesk(salon_id) or exists (select 1 from public.transactions t where t.id = transaction_id and t.salon_id = payments.salon_id and public.is_my_customer(t.salon_id, t.customer_id)));
create policy refund_select on public.refunds for select to authenticated using (public.is_frontdesk(salon_id));
create policy comm_select on public.commission_entries for select to authenticated using (public.is_manager(salon_id) or employee_id = public.my_employee_id(salon_id));
create policy payout_select on public.commission_payouts for select to authenticated using (public.is_manager(salon_id) or employee_id = public.my_employee_id(salon_id));
create policy cashs_select on public.cash_sessions for select to authenticated using (public.is_manager(salon_id) or (public.is_frontdesk(salon_id) and opened_by = auth.uid()));
create policy cashm_select on public.cash_movements for select to authenticated using (public.is_manager(salon_id) or (public.is_frontdesk(salon_id) and created_by = auth.uid()));

-- finance
create policy expcat_all on public.expense_categories for all to authenticated using (public.is_manager(salon_id)) with check (public.is_manager(salon_id));
create policy exp_all on public.expenses for all to authenticated using (public.is_manager(salon_id)) with check (public.is_manager(salon_id));

-- system
create policy notif_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notif_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy ntpl_select on public.notification_templates for select to authenticated using (salon_id is null or public.is_staff(salon_id));
create policy ntpl_write on public.notification_templates for all to authenticated using (salon_id is not null and public.is_manager(salon_id)) with check (salon_id is not null and public.is_manager(salon_id));
create policy audit_salon on public.audit_logs for select to authenticated using (salon_id is not null and public.is_manager(salon_id));
create policy audit_platform on public.audit_logs for select to authenticated using (public.is_platform_admin() and action like 'platform.%');
-- customer_phone_verifications: RLS on, no policies, no grants → reachable only via service role (Edge Function)

-- ───────── Directory views (limited columns, row-gated by membership) ─────────
create view public.employee_directory with (security_invoker = false) as
  select e.id, e.salon_id, e.full_name, e.position, e.photo_path
  from public.employees e where e.is_active and public.is_member(e.salon_id);
grant select on public.employee_directory to authenticated;

-- Customers changing their phone lose verification
create or replace function public.reset_phone_verification() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.phone is distinct from old.phone then new.phone_verified_at := null; end if;
  return new;
end $$;
create trigger trg_customers_phone before update on public.customers for each row execute function public.reset_phone_verification();

-- ───────── Audit helper (internal) ─────────
create or replace function public.write_audit(p_salon uuid, p_action text, p_entity_type text, p_entity_id uuid, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.audit_logs (salon_id, actor_id, action, entity_type, entity_id, details)
  values (p_salon, auth.uid(), p_action, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb))
$$;
revoke all on function public.write_audit(uuid, text, text, uuid, jsonb) from public, anon, authenticated;
