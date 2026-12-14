-- KRISNA SalonOS — 005 Treatment programs, inventory, POS, commissions, cash, finance RPCs

-- ───────── Inventory core ─────────
create or replace function public._stock_move(p_salon uuid, p_branch uuid, p_product uuid, p_qty numeric, p_type public.stock_movement_type,
  p_unit_cost numeric, p_ref_type text, p_ref uuid, p_note text, p_allow_negative boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare v_new numeric;
begin
  if not exists (select 1 from public.products where id = p_product and salon_id = p_salon) then raise exception 'PRODUCT_NOT_FOUND' using errcode = 'P0001'; end if;
  insert into public.inventory_balances (salon_id, branch_id, product_id, quantity) values (p_salon, p_branch, p_product, p_qty)
    on conflict (branch_id, product_id) do update set quantity = public.inventory_balances.quantity + excluded.quantity, updated_at = now()
    returning quantity into v_new;
  if v_new < 0 and not p_allow_negative then
    raise exception 'INSUFFICIENT_STOCK: stok produk tidak mencukupi' using errcode = 'P0001';
  end if;
  insert into public.inventory_movements (salon_id, branch_id, product_id, movement_type, quantity, unit_cost, reference_type, reference_id, note, created_by)
    values (p_salon, p_branch, p_product, p_type, p_qty, p_unit_cost, p_ref_type, p_ref, p_note, auth.uid());
end $$;

create or replace function public.ensure_expense_category(p_salon uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from public.expense_categories where salon_id = p_salon and name = p_name;
  if v is null then insert into public.expense_categories (salon_id, name, is_system) values (p_salon, p_name, true) returning id into v; end if;
  return v;
end $$;

create or replace function public.stock_receive(p_salon uuid, p_branch uuid, p_product uuid, p_qty numeric, p_unit_cost numeric default null, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager(p_salon) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'INVALID_QUANTITY' using errcode = 'P0001'; end if;
  perform public._stock_move(p_salon, p_branch, p_product, p_qty, 'purchase_in', p_unit_cost, 'manual', null, p_note);
  if p_unit_cost is not null then update public.products set cost_price = p_unit_cost where id = p_product and salon_id = p_salon; end if;
end $$;

create or replace function public.stock_issue(p_salon uuid, p_branch uuid, p_product uuid, p_qty numeric, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager(p_salon) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'INVALID_QUANTITY' using errcode = 'P0001'; end if;
  perform public._stock_move(p_salon, p_branch, p_product, -p_qty, 'return_out', null, 'manual', null, coalesce(p_note, 'Barang keluar'));
end $$;

create or replace function public.stock_adjust(p_salon uuid, p_branch uuid, p_product uuid, p_new_quantity numeric, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare v_cur numeric;
begin
  if not public.is_manager(p_salon) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_new_quantity < 0 then raise exception 'INVALID_QUANTITY' using errcode = 'P0001'; end if;
  select coalesce(quantity, 0) into v_cur from public.inventory_balances where branch_id = p_branch and product_id = p_product;
  v_cur := coalesce(v_cur, 0);
  if p_new_quantity = v_cur then return; end if;
  perform public._stock_move(p_salon, p_branch, p_product, p_new_quantity - v_cur, 'adjustment', null, 'adjustment', null, coalesce(p_note, 'Penyesuaian stok'));
  perform public.write_audit(p_salon, 'inventory.adjusted', 'product', p_product, jsonb_build_object('from', v_cur, 'to', p_new_quantity, 'note', p_note));
end $$;

create or replace function public.receive_purchase_order(p_po uuid, p_paid boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare po public.purchase_orders; it record; v_total numeric := 0;
begin
  select * into po from public.purchase_orders where id = p_po for update;
  if not found or not public.is_manager(po.salon_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if po.status = 'received' then raise exception 'ALREADY_RECEIVED' using errcode = 'P0001'; end if;
  if po.status = 'cancelled' then raise exception 'PO_CANCELLED' using errcode = 'P0001'; end if;
  for it in select * from public.purchase_order_items where purchase_order_id = p_po loop
    perform public._stock_move(po.salon_id, po.branch_id, it.product_id, it.quantity, 'purchase_in', it.unit_cost, 'purchase_order', p_po, 'Penerimaan PO ' || po.po_number);
    update public.products set cost_price = it.unit_cost where id = it.product_id and salon_id = po.salon_id;
    v_total := v_total + it.quantity * it.unit_cost;
  end loop;
  if v_total = 0 then raise exception 'PO_EMPTY' using errcode = 'P0001'; end if;
  update public.purchase_orders set status = 'received', received_on = current_date, total = v_total, paid = p_paid where id = p_po;
  if p_paid then
    insert into public.expenses (salon_id, branch_id, category_id, description, amount, spent_on, source_type, source_id, created_by)
    values (po.salon_id, po.branch_id, public.ensure_expense_category(po.salon_id, 'Pembelian stok'), 'Pembelian stok ' || po.po_number, round(v_total), current_date, 'purchase_order', p_po, auth.uid());
  end if;
  perform public.write_audit(po.salon_id, 'inventory.po_received', 'purchase_order', p_po, jsonb_build_object('total', v_total, 'paid', p_paid));
end $$;

-- ───────── Treatment programs ─────────
create or replace function public._allocate_session(p_session uuid, p_override jsonb, p_resource uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s public.treatment_sessions; v_plan jsonb; v_end timestamptz; v_bed uuid; v_alt uuid; v_kind public.override_kind; v_emp uuid; v_next timestamptz;
        v_items jsonb; v_used boolean := false;
begin
  select * into s from public.treatment_sessions where id = p_session for update;
  perform pg_advisory_xact_lock(hashtext(s.branch_id::text));
  delete from public.resource_bookings where treatment_session_id = p_session;
  v_end := s.starts_at + make_interval(mins => s.duration_min);
  v_items := jsonb_build_array(jsonb_build_object('service_id', s.service_id, 'duration_min', s.duration_min, 'employee_id', s.employee_id));
  v_plan := public._plan_booking(s.branch_id, s.starts_at, v_items);
  if not (v_plan ->> 'hours_ok')::boolean then raise exception 'OUTSIDE_HOURS: di luar jam operasional' using errcode = 'P0001'; end if;
  if not (v_plan ->> 'staff_ok')::boolean then raise exception 'STAFF_UNAVAILABLE: %', (v_plan ->> 'staff_reason') using errcode = 'P0001'; end if;
  v_emp := (v_plan -> 'items' -> 0 ->> 'employee_id')::uuid;
  if p_resource is not null then
    if not exists (select 1 from public.salon_resources where id = p_resource and salon_id = s.salon_id and branch_id = s.branch_id and kind = 'bed') then raise exception 'RESOURCE_INVALID' using errcode = 'P0001'; end if;
    if not public._resource_free(p_resource, s.starts_at, v_end) then raise exception 'BED_UNAVAILABLE: bed yang dipilih sedang digunakan' using errcode = 'P0001'; end if;
    v_bed := p_resource;
  else
    v_bed := nullif(v_plan ->> 'bed_id','')::uuid;
  end if;
  if v_bed is null then
    if p_override is null or (p_override ->> 'kind') is null then
      v_next := public._next_available(s.branch_id, s.starts_at, v_items);
      raise exception 'SLOT_FULL: seluruh bed sedang digunakan' using errcode = 'P0001', detail = coalesce(to_char(v_next at time zone public._salon_tz(s.salon_id), 'YYYY-MM-DD"T"HH24:MI'), 'none');
    end if;
    if not public.has_perm(s.salon_id, 'override') then raise exception 'FORBIDDEN: tidak memiliki izin override kapasitas' using errcode = '42501'; end if;
    if length(trim(coalesce(p_override ->> 'reason',''))) < 3 then raise exception 'OVERRIDE_REASON_REQUIRED' using errcode = 'P0001'; end if;
    v_kind := (p_override ->> 'kind')::public.override_kind;
    if v_kind = 'alternative_facility' then
      v_alt := coalesce(nullif(p_override ->> 'alt_resource_id','')::uuid, public._free_resource(s.branch_id, 'alternative', s.starts_at, v_end));
      if v_alt is null or not exists (select 1 from public.salon_resources where id = v_alt and salon_id = s.salon_id and branch_id = s.branch_id and kind = 'alternative')
         or not public._resource_free(v_alt, s.starts_at, v_end) then raise exception 'ALTERNATIVE_UNAVAILABLE: tidak ada fasilitas alternatif yang kosong' using errcode = 'P0001'; end if;
      v_bed := v_alt;
    end if;
    v_used := true;
  end if;
  begin
    if v_bed is not null then
      insert into public.resource_bookings (salon_id, branch_id, resource_id, during, treatment_session_id) values (s.salon_id, s.branch_id, v_bed, tstzrange(s.starts_at, v_end, '[)'), p_session);
    end if;
    insert into public.resource_bookings (salon_id, branch_id, employee_id, during, treatment_session_id) values (s.salon_id, s.branch_id, v_emp, tstzrange(s.starts_at, v_end, '[)'), p_session);
  exception when exclusion_violation then
    raise exception 'CONFLICT: jadwal bentrok dengan booking lain, silakan pilih ulang' using errcode = 'P0001';
  end;
  update public.treatment_sessions set employee_id = v_emp, resource_id = v_bed, ends_at = v_end where id = p_session;
  if v_used then
    insert into public.booking_overrides (salon_id, kind, reason, approved_by, customer_id, treatment_session_id, alt_resource_id, duration_min, starts_at, ends_at)
    values (s.salon_id, v_kind, trim(p_override ->> 'reason'), auth.uid(), s.customer_id, p_session, case when v_kind = 'alternative_facility' then v_bed end, s.duration_min, s.starts_at, v_end);
    perform public.write_audit(s.salon_id, 'booking.capacity_override', 'treatment_session', p_session,
      jsonb_build_object('kind', v_kind, 'reason', p_override ->> 'reason', 'starts_at', s.starts_at, 'ends_at', v_end));
  end if;
end $$;

create or replace function public._can_schedule_plan(p_salon uuid, p_plan uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_frontdesk(p_salon) or (public.has_perm(p_salon, 'schedule_next') and public.therapist_has_plan(p_salon, p_plan)) $$;

create or replace function public.create_treatment_plan(p_salon uuid, p_branch uuid, p_customer uuid, p_name text, p_total_sessions int,
  p_started_on date, p_target_end_on date, p_service_ids uuid[], p_notes text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_plan uuid; sid uuid; i int := 0;
begin
  if not public.is_frontdesk(p_salon) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not public._plan_feature(p_salon, 'treatment_programs') then raise exception 'FEATURE_NOT_IN_PLAN: paket langganan tidak mencakup program treatment' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.customers where id = p_customer and salon_id = p_salon) then raise exception 'CUSTOMER_NOT_FOUND' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.branches where id = p_branch and salon_id = p_salon) then raise exception 'BRANCH_NOT_FOUND' using errcode = 'P0001'; end if;
  if p_service_ids is null or cardinality(p_service_ids) < 1 then raise exception 'SERVICES_REQUIRED' using errcode = 'P0001'; end if;
  insert into public.treatment_plans (salon_id, branch_id, customer_id, name, total_sessions, started_on, target_end_on, notes, created_by)
    values (p_salon, p_branch, p_customer, p_name, p_total_sessions, coalesce(p_started_on, current_date), p_target_end_on, p_notes, auth.uid()) returning id into v_plan;
  foreach sid in array p_service_ids loop
    i := i + 1;
    insert into public.treatment_plan_items (salon_id, plan_id, service_id, sort_order) values (p_salon, v_plan, sid, i) on conflict (plan_id, service_id) do nothing;
  end loop;
  perform public.write_audit(p_salon, 'program.created', 'treatment_plan', v_plan, jsonb_build_object('total_sessions', p_total_sessions));
  return v_plan;
end $$;

create or replace function public.schedule_treatment_session(p_plan uuid, p_start timestamptz, p_duration_min int default null, p_service_id uuid default null,
  p_employee uuid default null, p_resource uuid default null, p_override jsonb default null, p_session_no int default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare pl public.treatment_plans; v_no int; v_svc public.services; v_id uuid; v_user uuid;
begin
  select * into pl from public.treatment_plans where id = p_plan for update;
  if not found or not public._can_schedule_plan(pl.salon_id, pl.id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if pl.status <> 'active' then raise exception 'PLAN_NOT_ACTIVE: program tidak aktif' using errcode = 'P0001'; end if;
  v_no := p_session_no;
  if v_no is null then
    select min(n) into v_no from generate_series(1, pl.total_sessions) n
      where not exists (select 1 from public.treatment_sessions ts where ts.plan_id = pl.id and ts.session_no = n and ts.status not in ('cancelled','no_show'));
  end if;
  if v_no is null or v_no > pl.total_sessions then raise exception 'PLAN_FULL: seluruh sesi program sudah dijadwalkan' using errcode = 'P0001'; end if;
  select s.* into v_svc from public.services s
    where s.salon_id = pl.salon_id and s.id = coalesce(p_service_id, (select service_id from public.treatment_plan_items where plan_id = pl.id order by sort_order limit 1));
  if not found then raise exception 'SERVICE_NOT_FOUND' using errcode = 'P0001'; end if;
  if p_employee is not null and not public._employee_qualified(p_employee, v_svc.id) then raise exception 'NOT_QUALIFIED: karyawan tidak memiliki keahlian untuk layanan ini' using errcode = 'P0001'; end if;
  insert into public.treatment_sessions (salon_id, branch_id, plan_id, session_no, customer_id, service_id, service_name, employee_id, starts_at, duration_min, status,
      scheduling_source, scheduled_by, customer_confirmation_status)
    values (pl.salon_id, pl.branch_id, pl.id, v_no, pl.customer_id, v_svc.id, v_svc.name, p_employee, p_start, coalesce(p_duration_min, v_svc.duration_min), 'scheduled',
      'staff_scheduled', auth.uid(), 'pending') returning id into v_id;
  -- starts_at set and ends_at filled by allocator (check constraint allows ends_at null)
  perform public._allocate_session(v_id, p_override, p_resource);
  insert into public.treatment_session_notes (salon_id, session_id, kind, note, meta, created_by)
    values (pl.salon_id, v_id, 'schedule_change', 'Sesi ' || v_no || ' dijadwalkan oleh pihak salon', jsonb_build_object('starts_at', p_start), auth.uid());
  select user_id into v_user from public.customers where id = pl.customer_id;
  if v_user is not null then
    perform public._notify(pl.salon_id, v_user, 'Sesi berikutnya telah dijadwalkan', pl.name || ' — sesi ' || v_no || ' dijadwalkan oleh pihak salon.', 'program', '/me/programs');
    update public.treatment_sessions set customer_notified_at = now() where id = v_id;
  end if;
  perform public.write_audit(pl.salon_id, 'program.session_scheduled', 'treatment_session', v_id, jsonb_build_object('plan_id', pl.id, 'session_no', v_no, 'starts_at', p_start));
  return v_id;
end $$;

create or replace function public.reschedule_treatment_session(p_session uuid, p_new_start timestamptz, p_duration_min int default null, p_employee uuid default null,
  p_resource uuid default null, p_override jsonb default null, p_reason text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare o public.treatment_sessions; v_new uuid; v_user uuid;
begin
  select * into o from public.treatment_sessions where id = p_session for update;
  if not found or not public._can_schedule_plan(o.salon_id, o.plan_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if o.status not in ('scheduled','confirmed') then raise exception 'INVALID_STATUS: hanya sesi terjadwal yang dapat dijadwal ulang' using errcode = 'P0001'; end if;
  delete from public.resource_bookings where treatment_session_id = p_session;
  update public.treatment_sessions set status = 'cancelled' where id = p_session;
  insert into public.treatment_session_notes (salon_id, session_id, kind, note, meta, created_by)
    values (o.salon_id, p_session, 'schedule_change', 'Dijadwalkan ulang' || coalesce(': ' || p_reason, ''), jsonb_build_object('from', o.starts_at, 'to', p_new_start), auth.uid());
  insert into public.treatment_sessions (salon_id, branch_id, plan_id, session_no, customer_id, service_id, service_name, employee_id, starts_at, duration_min, status,
      scheduling_source, scheduled_by, customer_confirmation_status, rescheduled_from_id)
    values (o.salon_id, o.branch_id, o.plan_id, o.session_no, o.customer_id, o.service_id, o.service_name, coalesce(p_employee, o.employee_id), p_new_start,
      coalesce(p_duration_min, o.duration_min), 'scheduled', 'staff_scheduled', auth.uid(), 'pending', p_session) returning id into v_new;
  perform public._allocate_session(v_new, p_override, p_resource);
  insert into public.treatment_session_notes (salon_id, session_id, kind, note, meta, created_by)
    values (o.salon_id, v_new, 'schedule_change', 'Jadwal baru menggantikan jadwal sebelumnya', jsonb_build_object('from', o.starts_at, 'to', p_new_start, 'previous_session_id', p_session), auth.uid());
  select user_id into v_user from public.customers where id = o.customer_id;
  if v_user is not null then
    perform public._notify(o.salon_id, v_user, 'Jadwal sesi berubah', 'Sesi ' || o.session_no || ' program Anda dijadwalkan ulang oleh salon.', 'program', '/me/programs');
    update public.treatment_sessions set customer_notified_at = now() where id = v_new;
  end if;
  perform public.write_audit(o.salon_id, 'program.session_rescheduled', 'treatment_session', v_new, jsonb_build_object('previous', p_session, 'from', o.starts_at, 'to', p_new_start));
  return v_new;
end $$;

create or replace function public.update_session_status(p_session uuid, p_status public.session_status, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare s public.treatment_sessions; v_ok boolean;
begin
  select * into s from public.treatment_sessions where id = p_session for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  v_ok := public.is_frontdesk(s.salon_id) or (s.employee_id is not null and s.employee_id = public.my_employee_id(s.salon_id) and p_status in ('confirmed','arrived','in_progress'));
  if not v_ok then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_status = 'completed' then raise exception 'USE_COMPLETE: gunakan Selesaikan Sesi' using errcode = 'P0001'; end if;
  if s.status in ('completed','cancelled','no_show') then raise exception 'INVALID_STATUS: sesi sudah final' using errcode = 'P0001'; end if;
  if p_status in ('cancelled','no_show') then delete from public.resource_bookings where treatment_session_id = p_session; end if;
  update public.treatment_sessions set status = p_status where id = p_session;
  insert into public.treatment_session_notes (salon_id, session_id, kind, note, meta, created_by)
    values (s.salon_id, p_session, 'status_change', coalesce(p_note, 'Status menjadi ' || p_status), jsonb_build_object('from', s.status, 'to', p_status), auth.uid());
end $$;

create or replace function public.complete_treatment_session(p_session uuid, p_result_notes text, p_before_photo text default null, p_after_photo text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.treatment_sessions; pl public.treatment_plans; v_done int; v_pending boolean;
begin
  select * into s from public.treatment_sessions where id = p_session for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if not (public.is_frontdesk(s.salon_id) or (s.employee_id is not null and s.employee_id = public.my_employee_id(s.salon_id))) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if s.status in ('completed','cancelled','no_show') then raise exception 'INVALID_STATUS: sesi sudah final' using errcode = 'P0001'; end if;
  if length(trim(coalesce(p_result_notes, ''))) < 1 then raise exception 'RESULT_REQUIRED: isi catatan hasil treatment' using errcode = 'P0001'; end if;
  update public.treatment_sessions set status = 'completed', result_notes = p_result_notes, before_photo_path = coalesce(p_before_photo, before_photo_path),
    after_photo_path = coalesce(p_after_photo, after_photo_path), materials_deducted = true where id = p_session;
  if not s.materials_deducted then
    perform public._deduct_materials(s.salon_id, s.branch_id, s.service_id, 'treatment_session', s.id);
  end if;
  insert into public.treatment_session_notes (salon_id, session_id, kind, note, created_by) values (s.salon_id, p_session, 'result', p_result_notes, auth.uid());
  select count(*) into v_done from public.treatment_sessions where plan_id = s.plan_id and status = 'completed';
  select * into pl from public.treatment_plans where id = s.plan_id for update;
  update public.treatment_plans set completed_sessions = least(v_done, total_sessions), status = case when v_done >= total_sessions then 'completed'::public.plan_status else status end where id = s.plan_id;
  select exists (select 1 from public.treatment_sessions where plan_id = s.plan_id and status in ('scheduled','confirmed','arrived','in_progress')) into v_pending;
  perform public.write_audit(s.salon_id, 'program.session_completed', 'treatment_session', p_session, jsonb_build_object('plan_id', s.plan_id, 'session_no', s.session_no));
  return jsonb_build_object('plan_id', s.plan_id, 'completed', least(v_done, pl.total_sessions), 'total', pl.total_sessions,
                            'needs_next', (v_done < pl.total_sessions and not v_pending), 'plan_completed', v_done >= pl.total_sessions);
end $$;

create or replace function public.customer_respond_session(p_session uuid, p_confirm boolean) returns void
language plpgsql security definer set search_path = public as $$
declare s public.treatment_sessions;
begin
  select * into s from public.treatment_sessions where id = p_session for update;
  if not found or not public.is_my_customer(s.salon_id, s.customer_id) then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if s.status not in ('scheduled','confirmed') then raise exception 'INVALID_STATUS' using errcode = 'P0001'; end if;
  update public.treatment_sessions set customer_confirmation_status = case when p_confirm then 'confirmed'::public.customer_confirmation else 'declined'::public.customer_confirmation end where id = p_session;
  perform public._notify_staff(s.salon_id, case when p_confirm then 'Pelanggan mengonfirmasi sesi' else 'Pelanggan menolak jadwal sesi' end,
    'Sesi ' || s.session_no || ' — ' || s.service_name, '/app/programs');
end $$;

-- ───────── Commissions ─────────
create or replace function public._commission_rule(p_salon uuid, p_service uuid, p_employee uuid, out o_type public.commission_type, out o_value numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  select r.type, r.value into o_type, o_value from public.commission_rules r
   where r.salon_id = p_salon and r.is_active and ((r.service_id = p_service and r.employee_id = p_employee) or (r.service_id = p_service and r.employee_id is null) or (r.service_id is null and r.employee_id = p_employee))
   order by (r.service_id is not null and r.employee_id is not null) desc, (r.service_id is not null) desc limit 1;
end $$;

create or replace function public.pay_commissions(p_salon uuid, p_employee uuid, p_to date default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_total numeric; v_payout uuid; v_to date := coalesce(p_to, current_date);
begin
  if not public.is_manager(p_salon) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select coalesce(sum(amount), 0) into v_total from public.commission_entries where salon_id = p_salon and employee_id = p_employee and status = 'unpaid' and created_at::date <= v_to;
  if v_total <= 0 then raise exception 'NOTHING_TO_PAY: tidak ada komisi yang dapat dibayarkan' using errcode = 'P0001'; end if;
  insert into public.commission_payouts (salon_id, employee_id, amount, period_to, paid_by) values (p_salon, p_employee, v_total, v_to, auth.uid()) returning id into v_payout;
  update public.commission_entries set status = 'paid', payout_id = v_payout where salon_id = p_salon and employee_id = p_employee and status = 'unpaid' and created_at::date <= v_to;
  insert into public.expenses (salon_id, category_id, description, amount, spent_on, source_type, source_id, created_by)
    values (p_salon, public.ensure_expense_category(p_salon, 'Komisi karyawan'), 'Pembayaran komisi', v_total, current_date, 'commission_payout', v_payout, auth.uid());
  perform public.write_audit(p_salon, 'commission.paid', 'commission_payout', v_payout, jsonb_build_object('employee_id', p_employee, 'amount', v_total));
  return v_payout;
end $$;

-- ───────── Cash sessions ─────────
create or replace function public._can_cash(p_salon uuid) returns boolean
language sql stable security definer set search_path = public as $$ select public.is_manager(p_salon) or (public.is_frontdesk(p_salon) and public.has_perm(p_salon, 'manage_cash')) $$;

create or replace function public.open_cash_session(p_salon uuid, p_branch uuid, p_opening numeric) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not public._can_cash(p_salon) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  insert into public.cash_sessions (salon_id, branch_id, opened_by, opening_amount) values (p_salon, p_branch, auth.uid(), p_opening) returning id into v;
  return v;
exception when unique_violation then raise exception 'SESSION_ALREADY_OPEN: sesi kas sudah terbuka' using errcode = 'P0001';
end $$;

create or replace function public.close_cash_session(p_session uuid, p_closing numeric, p_notes text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cs public.cash_sessions; v_exp numeric;
begin
  select * into cs from public.cash_sessions where id = p_session for update;
  if not found or not public._can_cash(cs.salon_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if cs.closed_at is not null then raise exception 'ALREADY_CLOSED' using errcode = 'P0001'; end if;
  v_exp := cs.opening_amount
    + coalesce((select sum(amount) from public.payments where cash_session_id = p_session and method = 'cash'), 0)
    - coalesce((select sum(amount) from public.refunds where cash_session_id = p_session and method = 'cash'), 0)
    + coalesce((select sum(amount) from public.cash_movements where cash_session_id = p_session and direction = 'in'), 0)
    - coalesce((select sum(amount) from public.cash_movements where cash_session_id = p_session and direction = 'out'), 0);
  update public.cash_sessions set closed_at = now(), closed_by = auth.uid(), closing_amount = p_closing, expected_amount = v_exp, notes = p_notes where id = p_session;
  return jsonb_build_object('expected', v_exp, 'closing', p_closing, 'difference', p_closing - v_exp);
end $$;

create or replace function public.record_cash_movement(p_salon uuid, p_branch uuid, p_direction text, p_amount numeric, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; v_session uuid;
begin
  if not public._can_cash(p_salon) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select id into v_session from public.cash_sessions where branch_id = p_branch and opened_by = auth.uid() and closed_at is null;
  insert into public.cash_movements (salon_id, branch_id, cash_session_id, direction, amount, reason, created_by) values (p_salon, p_branch, v_session, p_direction, p_amount, p_reason, auth.uid()) returning id into v;
  return v;
end $$;

-- ───────── POS ─────────
create or replace function public._apply_payments(p_tx uuid, p_payments jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare t public.transactions; pay jsonb; v_sum numeric := 0; v_session uuid; v_amt numeric;
begin
  select * into t from public.transactions where id = p_tx for update;
  select id into v_session from public.cash_sessions where branch_id = t.branch_id and opened_by = auth.uid() and closed_at is null;
  for pay in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    v_amt := (pay ->> 'amount')::numeric;
    if v_amt is null or v_amt <= 0 then raise exception 'INVALID_PAYMENT' using errcode = 'P0001'; end if;
    v_sum := v_sum + v_amt;
    insert into public.payments (salon_id, transaction_id, method, amount, reference, received_by, cash_session_id, note)
      values (t.salon_id, p_tx, (pay ->> 'method')::public.payment_method, v_amt, pay ->> 'reference', auth.uid(), v_session, pay ->> 'note');
  end loop;
  if t.paid_amount + v_sum > t.total then raise exception 'OVERPAYMENT: pembayaran melebihi total tagihan' using errcode = 'P0001'; end if;
  update public.transactions set paid_amount = paid_amount + v_sum, cash_session_id = coalesce(cash_session_id, v_session),
    payment_status = case when paid_amount + v_sum >= total then 'paid'::public.payment_status when paid_amount + v_sum > 0 then 'partial'::public.payment_status else 'unpaid'::public.payment_status end
  where id = p_tx;
end $$;

-- p_lines: [{type:'service', service_id, employee_id?, quantity?, discount?, appointment_item_id?, treatment_session_id?}, {type:'product', product_id, quantity, discount?}]
-- Prices always come from the database (never from the client).
create or replace function public.pos_checkout(p_salon uuid, p_branch uuid, p_customer uuid, p_appointment uuid, p_lines jsonb, p_discount numeric default 0,
  p_apply_tax boolean default false, p_payments jsonb default '[]'::jsonb, p_note text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_tx uuid; ln jsonb; v_type text; svc public.services; prod public.products; v_qty numeric; v_price numeric; v_ldisc numeric; v_line numeric; v_emp uuid;
        v_sub numeric := 0; v_linedisc numeric := 0; v_tax numeric := 0; v_total numeric; v_taxpct numeric; v_num text; v_tz text; v_item uuid; v_cnt int;
        rule record; v_comm numeric; v_ai uuid; v_ts uuid;
begin
  if not public.is_frontdesk(p_salon) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not exists (select 1 from public.branches where id = p_branch and salon_id = p_salon) then raise exception 'BRANCH_NOT_FOUND' using errcode = 'P0001'; end if;
  if p_customer is not null and not exists (select 1 from public.customers where id = p_customer and salon_id = p_salon) then raise exception 'CUSTOMER_NOT_FOUND' using errcode = 'P0001'; end if;
  if p_appointment is not null and not exists (select 1 from public.appointments where id = p_appointment and salon_id = p_salon) then raise exception 'APPOINTMENT_NOT_FOUND' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'EMPTY_CART: keranjang kosong' using errcode = 'P0001'; end if;
  if coalesce(p_discount, 0) < 0 then raise exception 'INVALID_DISCOUNT' using errcode = 'P0001'; end if;

  perform pg_advisory_xact_lock(hashtext('tx:' || p_salon::text));
  v_tz := public._salon_tz(p_salon);
  select count(*) + 1 into v_cnt from public.transactions where salon_id = p_salon and (created_at at time zone v_tz)::date = (now() at time zone v_tz)::date;
  v_num := 'TRX-' || to_char(now() at time zone v_tz, 'YYMMDD') || '-' || lpad(v_cnt::text, 4, '0');
  insert into public.transactions (salon_id, branch_id, number, customer_id, appointment_id, cashier_id, notes)
    values (p_salon, p_branch, v_num, p_customer, p_appointment, auth.uid(), p_note) returning id into v_tx;

  for ln in select * from jsonb_array_elements(p_lines) loop
    v_type := ln ->> 'type';
    v_qty := coalesce((ln ->> 'quantity')::numeric, 1);
    v_ldisc := coalesce((ln ->> 'discount')::numeric, 0);
    if v_qty <= 0 or v_ldisc < 0 then raise exception 'INVALID_LINE' using errcode = 'P0001'; end if;
    v_emp := nullif(ln ->> 'employee_id', '')::uuid;
    v_ai := nullif(ln ->> 'appointment_item_id', '')::uuid;
    v_ts := nullif(ln ->> 'treatment_session_id', '')::uuid;
    if v_type = 'service' then
      select * into svc from public.services where id = (ln ->> 'service_id')::uuid and salon_id = p_salon;
      if not found then raise exception 'SERVICE_NOT_FOUND' using errcode = 'P0001'; end if;
      v_price := svc.price;
      if v_emp is not null and not exists (select 1 from public.employees where id = v_emp and salon_id = p_salon) then raise exception 'EMPLOYEE_NOT_FOUND' using errcode = 'P0001'; end if;
      if v_ai is not null then
        if not exists (select 1 from public.appointment_items where id = v_ai and salon_id = p_salon) then raise exception 'ITEM_NOT_FOUND' using errcode = 'P0001'; end if;
        if exists (select 1 from public.transaction_items ti join public.transactions t on t.id = ti.transaction_id where ti.appointment_item_id = v_ai and t.payment_status <> 'void' and t.payment_status <> 'refunded') then
          raise exception 'ALREADY_BILLED: layanan booking ini sudah ditagihkan' using errcode = 'P0001'; end if;
      end if;
      if v_ts is not null then
        if not exists (select 1 from public.treatment_sessions where id = v_ts and salon_id = p_salon) then raise exception 'SESSION_NOT_FOUND' using errcode = 'P0001'; end if;
        if exists (select 1 from public.transaction_items ti join public.transactions t on t.id = ti.transaction_id where ti.treatment_session_id = v_ts and t.payment_status <> 'void' and t.payment_status <> 'refunded') then
          raise exception 'ALREADY_BILLED: sesi ini sudah ditagihkan' using errcode = 'P0001'; end if;
      end if;
      v_line := v_price * v_qty - v_ldisc;
      if v_line < 0 then raise exception 'INVALID_DISCOUNT' using errcode = 'P0001'; end if;
      insert into public.transaction_items (salon_id, transaction_id, item_type, service_id, appointment_item_id, treatment_session_id, employee_id, name, quantity, unit_price, discount, line_total)
        values (p_salon, v_tx, 'service', svc.id, v_ai, v_ts, v_emp, svc.name, v_qty, v_price, v_ldisc, v_line) returning id into v_item;
      if v_emp is not null then
        select * into rule from public._commission_rule(p_salon, svc.id, v_emp);
        if rule.o_type is not null then
          v_comm := case when rule.o_type = 'percent' then round(v_line * rule.o_value / 100) else round(rule.o_value * v_qty) end;
          insert into public.commission_entries (salon_id, employee_id, transaction_id, transaction_item_id, base_amount, rule_type, rule_value, amount)
            values (p_salon, v_emp, v_tx, v_item, v_line, rule.o_type, rule.o_value, v_comm);
        end if;
      end if;
    elsif v_type = 'product' then
      select * into prod from public.products where id = (ln ->> 'product_id')::uuid and salon_id = p_salon and is_active;
      if not found then raise exception 'PRODUCT_NOT_FOUND' using errcode = 'P0001'; end if;
      if prod.kind <> 'retail' then raise exception 'NOT_RETAIL: produk bukan barang jual' using errcode = 'P0001'; end if;
      v_price := prod.sell_price;
      v_line := v_price * v_qty - v_ldisc;
      if v_line < 0 then raise exception 'INVALID_DISCOUNT' using errcode = 'P0001'; end if;
      insert into public.transaction_items (salon_id, transaction_id, item_type, product_id, name, quantity, unit_price, discount, line_total)
        values (p_salon, v_tx, 'product', prod.id, prod.name, v_qty, v_price, v_ldisc, v_line) returning id into v_item;
      perform public._stock_move(p_salon, p_branch, prod.id, -v_qty, 'sale_out', prod.cost_price, 'transaction', v_tx, 'Penjualan ' || v_num);
    else
      raise exception 'INVALID_LINE_TYPE' using errcode = 'P0001';
    end if;
    v_sub := v_sub + v_price * v_qty;
    v_linedisc := v_linedisc + v_ldisc;
  end loop;

  if p_discount > v_sub - v_linedisc then raise exception 'INVALID_DISCOUNT: diskon melebihi subtotal' using errcode = 'P0001'; end if;
  select tax_percent into v_taxpct from public.salon_settings where salon_id = p_salon;
  if p_apply_tax and coalesce(v_taxpct, 0) > 0 then v_tax := round((v_sub - v_linedisc - p_discount) * v_taxpct / 100); end if;
  v_total := v_sub - v_linedisc - p_discount + v_tax;
  update public.transactions set subtotal = v_sub, discount = v_linedisc + p_discount, tax = v_tax, total = v_total where id = v_tx;
  perform public._apply_payments(v_tx, p_payments);
  perform public.write_audit(p_salon, 'pos.checkout', 'transaction', v_tx, jsonb_build_object('number', v_num, 'total', v_total));
  return v_tx;
end $$;

create or replace function public.pos_add_payment(p_transaction uuid, p_payments jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare t public.transactions;
begin
  select * into t from public.transactions where id = p_transaction;
  if not found or not public.is_frontdesk(t.salon_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if t.payment_status in ('void','refunded') then raise exception 'INVALID_STATUS' using errcode = 'P0001'; end if;
  perform public._apply_payments(p_transaction, p_payments);
  perform public.write_audit(t.salon_id, 'pos.payment_added', 'transaction', p_transaction, jsonb_build_object('payments', p_payments));
end $$;

create or replace function public.pos_refund(p_transaction uuid, p_amount numeric, p_reason text, p_method public.payment_method default 'cash') returns uuid
language plpgsql security definer set search_path = public as $$
declare t public.transactions; v_refund uuid; v_session uuid; v_ratio numeric; e record; v_adj numeric;
begin
  select * into t from public.transactions where id = p_transaction for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if not (public.is_manager(t.salon_id) or (public.is_frontdesk(t.salon_id) and public.has_perm(t.salon_id, 'refund'))) then raise exception 'FORBIDDEN: tidak memiliki izin refund' using errcode = '42501'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'INVALID_AMOUNT' using errcode = 'P0001'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;
  if t.refunded_amount + p_amount > t.paid_amount then raise exception 'REFUND_EXCEEDS_PAID: refund melebihi jumlah yang telah dibayar' using errcode = 'P0001'; end if;
  select id into v_session from public.cash_sessions where branch_id = t.branch_id and opened_by = auth.uid() and closed_at is null;
  insert into public.refunds (salon_id, transaction_id, amount, method, reason, refunded_by, cash_session_id) values (t.salon_id, p_transaction, p_amount, p_method, p_reason, auth.uid(), v_session) returning id into v_refund;
  update public.transactions set refunded_amount = refunded_amount + p_amount,
    payment_status = case when refunded_amount + p_amount >= paid_amount then 'refunded'::public.payment_status else payment_status end where id = p_transaction;
  -- commission adjustment, pro-rata to the refunded share of the transaction total
  v_ratio := least(p_amount / nullif(t.total, 0), 1);
  for e in select * from public.commission_entries where transaction_id = p_transaction and status in ('unpaid','paid') and not is_adjustment loop
    v_adj := round(e.amount * coalesce(v_ratio, 0));
    if v_adj > 0 then
      if e.status = 'unpaid' then
        update public.commission_entries set amount = amount - v_adj, status = case when amount - v_adj <= 0 then 'reversed' else status end where id = e.id;
      else
        insert into public.commission_entries (salon_id, employee_id, transaction_id, transaction_item_id, base_amount, rule_type, rule_value, amount, is_adjustment)
          values (e.salon_id, e.employee_id, e.transaction_id, e.transaction_item_id, -round(e.base_amount * v_ratio), e.rule_type, e.rule_value, -v_adj, true);
      end if;
    end if;
  end loop;
  perform public.write_audit(t.salon_id, 'pos.refund', 'transaction', p_transaction, jsonb_build_object('amount', p_amount, 'reason', p_reason));
  return v_refund;
end $$;

revoke all on function public._stock_move(uuid, uuid, uuid, numeric, public.stock_movement_type, numeric, text, uuid, text, boolean),
  public._allocate_session(uuid, jsonb, uuid), public._can_schedule_plan(uuid, uuid), public._commission_rule(uuid, uuid, uuid),
  public._can_cash(uuid), public._apply_payments(uuid, jsonb), public.ensure_expense_category(uuid, text) from public, anon, authenticated;
revoke all on function public.stock_receive(uuid, uuid, uuid, numeric, numeric, text), public.stock_issue(uuid, uuid, uuid, numeric, text),
  public.stock_adjust(uuid, uuid, uuid, numeric, text), public.receive_purchase_order(uuid, boolean),
  public.create_treatment_plan(uuid, uuid, uuid, text, int, date, date, uuid[], text),
  public.schedule_treatment_session(uuid, timestamptz, int, uuid, uuid, uuid, jsonb, int),
  public.reschedule_treatment_session(uuid, timestamptz, int, uuid, uuid, jsonb, text),
  public.update_session_status(uuid, public.session_status, text), public.complete_treatment_session(uuid, text, text, text),
  public.customer_respond_session(uuid, boolean), public.pay_commissions(uuid, uuid, date),
  public.open_cash_session(uuid, uuid, numeric), public.close_cash_session(uuid, numeric, text), public.record_cash_movement(uuid, uuid, text, numeric, text),
  public.pos_checkout(uuid, uuid, uuid, uuid, jsonb, numeric, boolean, jsonb, text), public.pos_add_payment(uuid, jsonb),
  public.pos_refund(uuid, numeric, text, public.payment_method) from public, anon;
grant execute on function public.stock_receive(uuid, uuid, uuid, numeric, numeric, text), public.stock_issue(uuid, uuid, uuid, numeric, text),
  public.stock_adjust(uuid, uuid, uuid, numeric, text), public.receive_purchase_order(uuid, boolean),
  public.create_treatment_plan(uuid, uuid, uuid, text, int, date, date, uuid[], text),
  public.schedule_treatment_session(uuid, timestamptz, int, uuid, uuid, uuid, jsonb, int),
  public.reschedule_treatment_session(uuid, timestamptz, int, uuid, uuid, jsonb, text),
  public.update_session_status(uuid, public.session_status, text), public.complete_treatment_session(uuid, text, text, text),
  public.customer_respond_session(uuid, boolean), public.pay_commissions(uuid, uuid, date),
  public.open_cash_session(uuid, uuid, numeric), public.close_cash_session(uuid, numeric, text), public.record_cash_movement(uuid, uuid, text, numeric, text),
  public.pos_checkout(uuid, uuid, uuid, uuid, jsonb, numeric, boolean, jsonb, text), public.pos_add_payment(uuid, jsonb),
  public.pos_refund(uuid, numeric, text, public.payment_method) to authenticated;
