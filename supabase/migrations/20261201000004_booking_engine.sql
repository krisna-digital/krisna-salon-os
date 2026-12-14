-- KRISNA SalonOS — 004 Booking engine: availability, allocation, overrides, appointments
-- All allocation is serialized per branch with an advisory lock and backed by exclusion constraints (no_resource_overlap / no_employee_overlap).

create or replace function public._salon_tz(p_salon uuid) returns text
language sql stable security definer set search_path = public as $$ select timezone from public.salons where id = p_salon $$;

create or replace function public._notify(p_salon uuid, p_user uuid, p_title text, p_body text, p_kind text default 'info', p_link text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is not null then
    insert into public.notifications (salon_id, user_id, title, body, kind, link) values (p_salon, p_user, p_title, p_body, p_kind, p_link);
  end if;
end $$;

create or replace function public._notify_staff(p_salon uuid, p_title text, p_body text, p_link text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (salon_id, user_id, title, body, kind, link)
  select p_salon, m.user_id, p_title, p_body, 'booking', p_link
  from public.salon_members m where m.salon_id = p_salon and m.is_active and m.role in ('owner','admin','cashier');
end $$;

-- Opening window of a branch for the local day that contains p_start
create or replace function public._open_window(p_branch uuid, p_start timestamptz) returns tstzrange
language plpgsql stable security definer set search_path = public as $$
declare v_tz text; v_hours jsonb; v_key text; v_local timestamp; v_o time; v_c time; v_date date; v_day jsonb;
begin
  select s.timezone, b.open_hours into v_tz, v_hours from public.branches b join public.salons s on s.id = b.salon_id where b.id = p_branch and b.is_active;
  if v_tz is null then return null; end if;
  v_local := p_start at time zone v_tz;
  v_date := v_local::date;
  v_key := (array['sun','mon','tue','wed','thu','fri','sat'])[extract(dow from v_local)::int + 1];
  v_day := v_hours -> v_key;
  if v_day is null or jsonb_typeof(v_day) <> 'array' then return null; end if;
  v_o := (v_day ->> 0)::time; v_c := (v_day ->> 1)::time;
  return tstzrange((v_date + v_o) at time zone v_tz, (v_date + v_c) at time zone v_tz, '[)');
end $$;

create or replace function public._within_hours(p_branch uuid, p_start timestamptz, p_end timestamptz) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare w tstzrange;
begin
  w := public._open_window(p_branch, p_start);
  return w is not null and w @> tstzrange(p_start, p_end, '[)');
end $$;

create or replace function public._resource_free(p_res uuid, p_start timestamptz, p_end timestamptz) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_branch uuid; r tstzrange := tstzrange(p_start, p_end, '[)');
begin
  select branch_id into v_branch from public.salon_resources where id = p_res and is_active;
  if v_branch is null then return false; end if;
  if exists (select 1 from public.resource_bookings rb where rb.resource_id = p_res and rb.is_active and rb.during && r) then return false; end if;
  if exists (select 1 from public.booking_blackouts bl where bl.branch_id = v_branch and bl.during && r
             and (bl.resource_id = p_res or (bl.resource_id is null and bl.employee_id is null))) then return false; end if;
  return true;
end $$;

create or replace function public._free_resource(p_branch uuid, p_kind public.resource_kind, p_start timestamptz, p_end timestamptz) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_id uuid;
begin
  for v_id in select id from public.salon_resources where branch_id = p_branch and kind = p_kind and is_active order by name loop
    if public._resource_free(v_id, p_start, p_end) then return v_id; end if;
  end loop;
  return null;
end $$;

create or replace function public._employee_free(p_emp uuid, p_start timestamptz, p_end timestamptz) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_salon uuid; v_branch uuid; v_tz text; v_ls timestamp; v_le timestamp; ex record; ok boolean; r tstzrange := tstzrange(p_start, p_end, '[)');
begin
  select e.salon_id, e.branch_id into v_salon, v_branch from public.employees e where e.id = p_emp and e.is_active and e.is_bookable;
  if v_salon is null then return false; end if;
  v_tz := public._salon_tz(v_salon);
  v_ls := p_start at time zone v_tz; v_le := p_end at time zone v_tz;
  if v_ls::date <> v_le::date then return false; end if;
  select * into ex from public.employee_schedule_exceptions x where x.employee_id = p_emp and x.on_date = v_ls::date;
  if found then
    if ex.is_off then return false; end if;
    ok := v_ls::time >= ex.start_time and v_le::time <= ex.end_time;
  else
    ok := exists (select 1 from public.employee_schedules s where s.employee_id = p_emp and s.weekday = extract(dow from v_ls)::int
                  and s.start_time <= v_ls::time and s.end_time >= v_le::time);
  end if;
  if not ok then return false; end if;
  if exists (select 1 from public.resource_bookings rb where rb.employee_id = p_emp and rb.is_active and rb.during && r) then return false; end if;
  if exists (select 1 from public.booking_blackouts bl where bl.during && r
             and (bl.employee_id = p_emp or (bl.resource_id is null and bl.employee_id is null and bl.branch_id = coalesce(v_branch, bl.branch_id)))) then return false; end if;
  return true;
end $$;

create or replace function public._employee_qualified(p_emp uuid, p_service uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.employee_services es where es.employee_id = p_emp and es.service_id = p_service) $$;

create or replace function public._pick_employee(p_branch uuid, p_service uuid, p_start timestamptz, p_end timestamptz, p_prefer uuid default null) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_id uuid; v_salon uuid;
begin
  select salon_id into v_salon from public.branches where id = p_branch;
  if p_prefer is not null and public._employee_qualified(p_prefer, p_service) and public._employee_free(p_prefer, p_start, p_end) then return p_prefer; end if;
  for v_id in
    select e.id from public.employees e
    where e.salon_id = v_salon and e.is_active and e.is_bookable and (e.branch_id is null or e.branch_id = p_branch)
      and exists (select 1 from public.employee_services es where es.employee_id = e.id and es.service_id = p_service)
    order by (select count(*) from public.resource_bookings rb where rb.employee_id = e.id and rb.is_active
              and lower(rb.during) >= date_trunc('day', p_start) and lower(rb.during) < date_trunc('day', p_start) + interval '1 day'), e.full_name
  loop
    if public._employee_free(v_id, p_start, p_end) then return v_id; end if;
  end loop;
  return null;
end $$;

-- Plan a booking (read-only). p_items: [{service_id, duration_min, employee_id?, prefer_employee_id?}] executed back-to-back.
-- Returns {hours_ok, staff_ok, staff_reason, bed_id, ok, span_start, span_end, items:[{service_id,employee_id,starts_at,ends_at,duration_min}]}
create or replace function public._plan_booking(p_branch uuid, p_start timestamptz, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare it jsonb; v_cursor timestamptz := p_start; v_end timestamptz; v_dur int; v_emp uuid; v_out jsonb := '[]'::jsonb;
        v_hours boolean; v_staff boolean := true; v_reason text := null; v_bed uuid; v_total int := 0;
begin
  for it in select * from jsonb_array_elements(p_items) loop v_total := v_total + (it ->> 'duration_min')::int; end loop;
  v_end := p_start + make_interval(mins => v_total);
  v_hours := public._within_hours(p_branch, p_start, v_end);
  if v_hours then
    for it in select * from jsonb_array_elements(p_items) loop
      v_dur := (it ->> 'duration_min')::int;
      v_emp := null;
      if (it ->> 'employee_id') is not null then
        v_emp := (it ->> 'employee_id')::uuid;
        if not public._employee_qualified(v_emp, (it ->> 'service_id')::uuid) then v_staff := false; v_reason := coalesce(v_reason, 'NOT_QUALIFIED');
        elsif not public._employee_free(v_emp, v_cursor, v_cursor + make_interval(mins => v_dur)) then v_staff := false; v_reason := coalesce(v_reason, 'STAFF_BUSY'); end if;
      else
        v_emp := public._pick_employee(p_branch, (it ->> 'service_id')::uuid, v_cursor, v_cursor + make_interval(mins => v_dur), nullif(it ->> 'prefer_employee_id','')::uuid);
        if v_emp is null then v_staff := false; v_reason := coalesce(v_reason, 'NO_STAFF'); end if;
      end if;
      v_out := v_out || jsonb_build_object('service_id', it ->> 'service_id', 'employee_id', v_emp, 'starts_at', v_cursor, 'ends_at', v_cursor + make_interval(mins => v_dur), 'duration_min', v_dur);
      v_cursor := v_cursor + make_interval(mins => v_dur);
    end loop;
    v_bed := public._free_resource(p_branch, 'bed', p_start, v_end);
  else
    v_staff := false; v_reason := 'CLOSED';
  end if;
  return jsonb_build_object('hours_ok', v_hours, 'staff_ok', v_staff, 'staff_reason', v_reason, 'bed_id', v_bed,
    'ok', (v_hours and v_staff and v_bed is not null), 'span_start', p_start, 'span_end', v_end, 'items', v_out);
end $$;

-- First feasible start >= p_after (real availability: beds, staff skills, schedules, hours, blackouts, other bookings)
create or replace function public._next_available(p_branch uuid, p_after timestamptz, p_items jsonb, p_horizon_days int default 14) returns timestamptz
language plpgsql stable security definer set search_path = public as $$
declare v_step int; v_t timestamptz; v_limit timestamptz; v_secs bigint; v_plan jsonb;
begin
  select coalesce(bs.slot_step_minutes, 30) into v_step from public.branches b left join public.booking_settings bs on bs.branch_id = b.id where b.id = p_branch;
  v_secs := v_step * 60;
  v_t := to_timestamp(ceil(extract(epoch from p_after) / v_secs) * v_secs);
  v_limit := p_after + make_interval(days => p_horizon_days);
  while v_t <= v_limit loop
    v_plan := public._plan_booking(p_branch, v_t, p_items);
    if (v_plan ->> 'ok')::boolean then return v_t; end if;
    v_t := v_t + make_interval(secs => v_secs);
  end loop;
  return null;
end $$;

create or replace function public._items_from_services(p_salon uuid, p_service_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb := '[]'::jsonb; sid uuid; s record;
begin
  if p_service_ids is null or cardinality(p_service_ids) < 1 or cardinality(p_service_ids) > 3 then raise exception 'INVALID_ITEMS: pilih 1 sampai 3 layanan' using errcode = 'P0001'; end if;
  foreach sid in array p_service_ids loop
    select id, duration_min into s from public.services where id = sid and salon_id = p_salon and is_active;
    if not found then raise exception 'SERVICE_NOT_FOUND' using errcode = 'P0001'; end if;
    v := v || jsonb_build_object('service_id', s.id, 'duration_min', s.duration_min);
  end loop;
  return v;
end $$;

-- ───────── Public (anon-safe) read RPCs ─────────
create or replace function public.get_public_salon(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', s.id, 'slug', s.slug, 'name', s.name, 'tagline', s.tagline, 'description', s.description, 'logo_path', s.logo_path, 'cover_path', s.cover_path,
    'brand_color', s.brand_color, 'address', s.address, 'whatsapp', s.whatsapp, 'timezone', s.timezone,
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'address', b.address, 'phone', b.phone, 'open_hours', b.open_hours,
                 'allow_public_booking', coalesce(bs.allow_public_booking, true), 'slot_step_minutes', coalesce(bs.slot_step_minutes, 30)) order by b.name)
                 from public.branches b left join public.booking_settings bs on bs.branch_id = b.id where b.salon_id = s.id and b.is_active), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.sort_order, c.name) from public.service_categories c where c.salon_id = s.id), '[]'::jsonb),
    'services', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'category_id', v.category_id, 'name', v.name, 'description', v.description,
                 'photo_path', v.photo_path, 'price', v.price, 'duration_min', v.duration_min) order by v.name) from public.services v where v.salon_id = s.id and v.is_active), '[]'::jsonb),
    'therapists', case when s.show_therapists then coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'full_name', e.full_name, 'position', e.position, 'photo_path', e.photo_path) order by e.full_name)
                 from public.employees e where e.salon_id = s.id and e.is_active and e.is_bookable), '[]'::jsonb) else '[]'::jsonb end)
  from public.salons s where s.slug = p_slug and s.is_active
$$;

-- Slot grid for one local day. Customers can only pick slots flagged available.
create or replace function public.get_public_slots(p_slug text, p_branch uuid, p_date date, p_service_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_salon public.salons; v_bs public.booking_settings; v_items jsonb; v_w tstzrange; v_t timestamptz; v_step int; v_slots jsonb := '[]'::jsonb;
        v_plan jsonb; v_avail boolean; v_reason text; v_min timestamptz; v_tz text; v_day_start timestamptz; v_total int := 0; it jsonb;
begin
  select * into v_salon from public.salons where slug = p_slug and is_active;
  if not found then raise exception 'SALON_NOT_FOUND' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.branches where id = p_branch and salon_id = v_salon.id and is_active) then raise exception 'BRANCH_NOT_FOUND' using errcode = 'P0001'; end if;
  select * into v_bs from public.booking_settings where branch_id = p_branch;
  v_step := coalesce(v_bs.slot_step_minutes, 30);
  v_items := public._items_from_services(v_salon.id, p_service_ids);
  for it in select * from jsonb_array_elements(v_items) loop v_total := v_total + (it ->> 'duration_min')::int; end loop;
  v_tz := v_salon.timezone;
  v_day_start := (p_date::timestamp) at time zone v_tz;
  v_w := public._open_window(p_branch, v_day_start + interval '12 hours');
  v_min := now() + make_interval(mins => coalesce(v_bs.min_notice_minutes, 60));
  if v_w is not null then
    v_t := lower(v_w);
    while v_t + make_interval(mins => v_total) <= upper(v_w) loop
      v_avail := false; v_reason := null;
      if v_t < v_min then v_reason := 'PAST';
      elsif v_t > now() + make_interval(days => coalesce(v_bs.max_days_ahead, 60)) then v_reason := 'TOO_FAR';
      else
        v_plan := public._plan_booking(p_branch, v_t, v_items);
        v_avail := (v_plan ->> 'ok')::boolean;
        if not v_avail then v_reason := case when (v_plan ->> 'bed_id') is null and (v_plan ->> 'staff_ok')::boolean then 'FULL' else 'UNAVAILABLE' end; end if;
      end if;
      v_slots := v_slots || jsonb_build_object('start', v_t, 'available', v_avail, 'reason', v_reason);
      v_t := v_t + make_interval(mins => v_step);
    end loop;
  end if;
  return jsonb_build_object('date', p_date, 'total_duration_min', v_total, 'open', v_w is not null, 'slots', v_slots);
end $$;

-- Validate one chosen slot; when full, returns the real next feasible start.
create or replace function public.check_public_slot(p_slug text, p_branch uuid, p_start timestamptz, p_service_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_salon public.salons; v_items jsonb; v_plan jsonb; v_next timestamptz;
begin
  select * into v_salon from public.salons where slug = p_slug and is_active;
  if not found then raise exception 'SALON_NOT_FOUND' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.branches where id = p_branch and salon_id = v_salon.id and is_active) then raise exception 'BRANCH_NOT_FOUND' using errcode = 'P0001'; end if;
  v_items := public._items_from_services(v_salon.id, p_service_ids);
  v_plan := public._plan_booking(p_branch, p_start, v_items);
  if (v_plan ->> 'ok')::boolean then return jsonb_build_object('available', true); end if;
  v_next := public._next_available(p_branch, p_start, v_items);
  return jsonb_build_object('available', false, 'reason', case when not (v_plan ->> 'hours_ok')::boolean then 'CLOSED' when not (v_plan ->> 'staff_ok')::boolean then 'NO_STAFF' else 'FULL' end,
                            'next_available_at', v_next);
end $$;

-- ───────── Core scheduling (internal) ─────────
-- Allocates beds/staff for an appointment's items and (optionally) records a capacity override.
-- p_mode: 'hold' (customer request, stays pending) | 'confirm' (staff confirms/creates)
create or replace function public._apply_schedule(p_appt uuid, p_start timestamptz, p_specs jsonb, p_override jsonb, p_resource uuid, p_mode text)
returns void language plpgsql security definer set search_path = public as $$
declare a public.appointments; v_items jsonb := '[]'::jsonb; r record; spec jsonb; v_plan jsonb; v_bed uuid; v_alt uuid; v_kind public.override_kind;
        v_first_item uuid; v_idx int := 0; pit jsonb; v_next timestamptz; v_dur int; v_total int := 0; v_end timestamptz; v_override_used boolean := false;
begin
  select * into a from public.appointments where id = p_appt for update;
  if not found then raise exception 'APPOINTMENT_NOT_FOUND' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext(a.branch_id::text));
  delete from public.resource_bookings where appointment_item_id in (select id from public.appointment_items where appointment_id = p_appt);

  for r in select * from public.appointment_items where appointment_id = p_appt order by sort_order loop
    select x into spec from jsonb_array_elements(coalesce(p_specs, '[]'::jsonb)) x where (x ->> 'item_id')::uuid = r.id limit 1;
    v_dur := coalesce(nullif(spec ->> 'duration_min','')::int, r.final_duration_min, r.estimated_duration_min);
    if v_dur < 5 or v_dur > 720 then raise exception 'INVALID_DURATION' using errcode = 'P0001'; end if;
    v_items := v_items || jsonb_build_object('item_id', r.id, 'service_id', r.service_id, 'duration_min', v_dur,
      'employee_id', nullif(spec ->> 'employee_id',''), 'prefer_employee_id', r.employee_id);
    v_total := v_total + v_dur;
  end loop;
  v_end := p_start + make_interval(mins => v_total);

  v_plan := public._plan_booking(a.branch_id, p_start, v_items);
  if not (v_plan ->> 'hours_ok')::boolean then raise exception 'OUTSIDE_HOURS: di luar jam operasional' using errcode = 'P0001'; end if;
  if not (v_plan ->> 'staff_ok')::boolean then raise exception 'STAFF_UNAVAILABLE: %', (v_plan ->> 'staff_reason') using errcode = 'P0001'; end if;

  -- choose bed
  if p_resource is not null then
    if not exists (select 1 from public.salon_resources where id = p_resource and salon_id = a.salon_id and branch_id = a.branch_id and kind = 'bed') then raise exception 'RESOURCE_INVALID' using errcode = 'P0001'; end if;
    if not public._resource_free(p_resource, p_start, v_end) then raise exception 'BED_UNAVAILABLE: bed yang dipilih sedang digunakan' using errcode = 'P0001'; end if;
    v_bed := p_resource;
  else
    v_bed := nullif(v_plan ->> 'bed_id','')::uuid;
  end if;

  select id into v_first_item from public.appointment_items where appointment_id = p_appt order by sort_order limit 1;

  if v_bed is null then
    if p_override is null or (p_override ->> 'kind') is null then
      v_next := public._next_available(a.branch_id, p_start, v_items);
      raise exception 'SLOT_FULL: seluruh bed sedang digunakan' using errcode = 'P0001', detail = coalesce(to_char(v_next at time zone public._salon_tz(a.salon_id), 'YYYY-MM-DD"T"HH24:MI'), 'none');
    end if;
    if not public.has_perm(a.salon_id, 'override') then raise exception 'FORBIDDEN: tidak memiliki izin override kapasitas' using errcode = '42501'; end if;
    if length(trim(coalesce(p_override ->> 'reason',''))) < 3 then raise exception 'OVERRIDE_REASON_REQUIRED' using errcode = 'P0001'; end if;
    v_kind := (p_override ->> 'kind')::public.override_kind;
    if v_kind = 'alternative_facility' then
      if (p_override ->> 'alt_resource_id') is not null then
        v_alt := (p_override ->> 'alt_resource_id')::uuid;
        if not exists (select 1 from public.salon_resources where id = v_alt and salon_id = a.salon_id and branch_id = a.branch_id and kind = 'alternative') then raise exception 'RESOURCE_INVALID' using errcode = 'P0001'; end if;
        if not public._resource_free(v_alt, p_start, v_end) then raise exception 'ALTERNATIVE_UNAVAILABLE' using errcode = 'P0001'; end if;
      else
        v_alt := public._free_resource(a.branch_id, 'alternative', p_start, v_end);
        if v_alt is null then raise exception 'ALTERNATIVE_UNAVAILABLE: tidak ada fasilitas alternatif yang kosong' using errcode = 'P0001'; end if;
      end if;
      v_bed := v_alt;
    end if;
    v_override_used := true;
  end if;

  begin
    if v_bed is not null then
      insert into public.resource_bookings (salon_id, branch_id, resource_id, during, appointment_item_id)
      values (a.salon_id, a.branch_id, v_bed, tstzrange(p_start, v_end, '[)'), v_first_item);
    end if;
    for pit in select * from jsonb_array_elements(v_plan -> 'items') loop
      v_idx := v_idx + 1;
      select ai.id into v_first_item from public.appointment_items ai where ai.appointment_id = p_appt order by ai.sort_order offset v_idx - 1 limit 1;
      insert into public.resource_bookings (salon_id, branch_id, employee_id, during, appointment_item_id)
      values (a.salon_id, a.branch_id, (pit ->> 'employee_id')::uuid, tstzrange((pit ->> 'starts_at')::timestamptz, (pit ->> 'ends_at')::timestamptz, '[)'), v_first_item);
      update public.appointment_items set employee_id = (pit ->> 'employee_id')::uuid, resource_id = v_bed,
        starts_at = (pit ->> 'starts_at')::timestamptz, ends_at = (pit ->> 'ends_at')::timestamptz,
        final_duration_min = case when p_mode = 'confirm' then (pit ->> 'duration_min')::int else final_duration_min end,
        status = case when p_mode = 'confirm' then 'confirmed'::public.appointment_status else status end
      where id = v_first_item;
    end loop;
  exception when exclusion_violation then
    raise exception 'CONFLICT: jadwal bentrok dengan booking lain, silakan pilih ulang' using errcode = 'P0001';
  end;

  update public.appointments set starts_at = p_start, ends_at = v_end,
    status = case when p_mode = 'confirm' then 'confirmed'::public.appointment_status else status end,
    confirmed_by = case when p_mode = 'confirm' then auth.uid() else confirmed_by end,
    confirmed_at = case when p_mode = 'confirm' then now() else confirmed_at end
  where id = p_appt;

  if v_override_used then
    insert into public.booking_overrides (salon_id, kind, reason, approved_by, customer_id, appointment_id, appointment_item_id, alt_resource_id, duration_min, starts_at, ends_at)
    values (a.salon_id, v_kind, trim(p_override ->> 'reason'), auth.uid(), a.customer_id, p_appt, (select id from public.appointment_items where appointment_id = p_appt order by sort_order limit 1),
            case when v_kind = 'alternative_facility' then v_bed end, v_total, p_start, v_end);
    perform public.write_audit(a.salon_id, 'booking.capacity_override', 'appointment', p_appt,
      jsonb_build_object('kind', v_kind, 'reason', p_override ->> 'reason', 'starts_at', p_start, 'ends_at', v_end, 'alt_resource_id', case when v_kind = 'alternative_facility' then v_bed end));
  end if;
end $$;

-- ───────── Customer-facing booking ─────────
create or replace function public.join_salon_as_customer(p_slug text, p_full_name text, p_phone text, p_email text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_salon public.salons; v_cust uuid; v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  select * into v_salon from public.salons where slug = p_slug and is_active;
  if not found then raise exception 'SALON_NOT_FOUND' using errcode = 'P0001'; end if;
  select id into v_cust from public.customers where salon_id = v_salon.id and user_id = v_uid;
  if v_cust is null then
    if length(trim(coalesce(p_phone,''))) < 6 or length(trim(coalesce(p_full_name,''))) < 1 then raise exception 'INVALID_PROFILE: nama dan nomor HP wajib diisi' using errcode = 'P0001'; end if;
    if exists (select 1 from public.customers where salon_id = v_salon.id and phone = trim(p_phone)) then
      raise exception 'PHONE_ALREADY_REGISTERED: nomor HP sudah terdaftar di salon ini, hubungi salon untuk menautkan akun Anda' using errcode = 'P0001';
    end if;
    insert into public.customers (salon_id, user_id, full_name, phone, email, created_by) values (v_salon.id, v_uid, trim(p_full_name), trim(p_phone), p_email, v_uid) returning id into v_cust;
  end if;
  insert into public.salon_members (salon_id, user_id, role, created_by) values (v_salon.id, v_uid, 'customer', v_uid) on conflict (salon_id, user_id, role) do update set is_active = true;
  return v_cust;
end $$;

create or replace function public.submit_public_booking(p_slug text, p_branch uuid, p_start timestamptz, p_service_ids uuid[], p_notes text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_salon public.salons; v_bs public.booking_settings; v_cust uuid; v_items jsonb; v_appt uuid; sid uuid; i int := 0; s record; v_plan jsonb; v_next timestamptz;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  select * into v_salon from public.salons where slug = p_slug and is_active;
  if not found then raise exception 'SALON_NOT_FOUND' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.branches where id = p_branch and salon_id = v_salon.id and is_active) then raise exception 'BRANCH_NOT_FOUND' using errcode = 'P0001'; end if;
  select * into v_bs from public.booking_settings where branch_id = p_branch;
  if found and not v_bs.allow_public_booking then raise exception 'BOOKING_DISABLED' using errcode = 'P0001'; end if;
  select id into v_cust from public.customers where salon_id = v_salon.id and user_id = auth.uid() and is_active;
  if v_cust is null then raise exception 'NOT_REGISTERED: daftar sebagai pelanggan salon ini terlebih dahulu' using errcode = 'P0001'; end if;
  if p_start < now() + make_interval(mins => coalesce(v_bs.min_notice_minutes, 60)) then raise exception 'TOO_SOON: waktu terlalu dekat' using errcode = 'P0001'; end if;
  if p_start > now() + make_interval(days => coalesce(v_bs.max_days_ahead, 60)) then raise exception 'TOO_FAR' using errcode = 'P0001'; end if;
  v_items := public._items_from_services(v_salon.id, p_service_ids);

  perform pg_advisory_xact_lock(hashtext(p_branch::text));
  v_plan := public._plan_booking(p_branch, p_start, v_items);
  if not (v_plan ->> 'ok')::boolean then
    v_next := public._next_available(p_branch, p_start, v_items);
    insert into public.booking_estimates (salon_id, branch_id, requested_start, total_duration_min, was_full, next_available_at)
      values (v_salon.id, p_branch, p_start, (select sum((x ->> 'duration_min')::int) from jsonb_array_elements(v_items) x), true, v_next);
    raise exception 'SLOT_FULL: slot tidak tersedia' using errcode = 'P0001', detail = coalesce(to_char(v_next at time zone v_salon.timezone, 'YYYY-MM-DD"T"HH24:MI'), 'none');
  end if;

  insert into public.appointments (salon_id, branch_id, customer_id, source, status, requested_start, starts_at, notes, created_by)
    values (v_salon.id, p_branch, v_cust, 'public_website', 'pending', p_start, p_start, p_notes, auth.uid()) returning id into v_appt;
  foreach sid in array p_service_ids loop
    i := i + 1;
    select * into s from public.services where id = sid;
    insert into public.appointment_items (salon_id, appointment_id, sort_order, service_id, service_name, price, estimated_duration_min)
      values (v_salon.id, v_appt, i, s.id, s.name, s.price, s.duration_min);
  end loop;
  perform public._apply_schedule(v_appt, p_start, '[]'::jsonb, null, null, 'hold');
  insert into public.booking_estimates (salon_id, branch_id, appointment_id, requested_start, total_duration_min, was_full)
    values (v_salon.id, p_branch, v_appt, p_start, (select sum(estimated_duration_min) from public.appointment_items where appointment_id = v_appt), false);

  if coalesce(v_bs.auto_confirm, false) then
    perform public._apply_schedule(v_appt, p_start, '[]'::jsonb, null, null, 'confirm');
  else
    perform public._notify_staff(v_salon.id, 'Booking baru menunggu konfirmasi', 'Ada permintaan booking baru dari pelanggan.', '/app/booking');
  end if;
  return v_appt;
end $$;

create or replace function public.cancel_my_appointment(p_appointment uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare a public.appointments; v_hours int;
begin
  select * into a from public.appointments where id = p_appointment for update;
  if not found or not public.is_my_customer(a.salon_id, a.customer_id) then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if a.status not in ('pending','confirmed') then raise exception 'CANNOT_CANCEL: status booking tidak dapat dibatalkan' using errcode = 'P0001'; end if;
  select cancellation_hours into v_hours from public.booking_settings where branch_id = a.branch_id;
  if a.status = 'confirmed' and a.starts_at < now() + make_interval(hours => coalesce(v_hours, 12)) then
    raise exception 'CANCEL_WINDOW_PASSED: batas pembatalan % jam sebelum jadwal sudah lewat', coalesce(v_hours, 12) using errcode = 'P0001';
  end if;
  delete from public.resource_bookings where appointment_item_id in (select id from public.appointment_items where appointment_id = p_appointment);
  update public.appointment_items set status = 'cancelled' where appointment_id = p_appointment;
  update public.appointments set status = 'cancelled', cancel_reason = coalesce(p_reason, 'Dibatalkan pelanggan') where id = p_appointment;
  perform public._notify_staff(a.salon_id, 'Booking dibatalkan pelanggan', coalesce(p_reason, ''), '/app/booking');
end $$;

create or replace function public.reschedule_my_pending_booking(p_appointment uuid, p_new_start timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare a public.appointments; v_bs public.booking_settings; v_plan jsonb; v_items jsonb; v_next timestamptz; v_tz text;
begin
  select * into a from public.appointments where id = p_appointment for update;
  if not found or not public.is_my_customer(a.salon_id, a.customer_id) then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if a.status <> 'pending' then raise exception 'CANNOT_CHANGE: hanya booking berstatus menunggu konfirmasi yang dapat diubah sendiri' using errcode = 'P0001'; end if;
  select * into v_bs from public.booking_settings where branch_id = a.branch_id;
  if p_new_start < now() + make_interval(mins => coalesce(v_bs.min_notice_minutes, 60)) then raise exception 'TOO_SOON' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext(a.branch_id::text));
  delete from public.resource_bookings where appointment_item_id in (select id from public.appointment_items where appointment_id = p_appointment);
  select jsonb_agg(jsonb_build_object('service_id', service_id, 'duration_min', estimated_duration_min) order by sort_order) into v_items from public.appointment_items where appointment_id = p_appointment;
  v_plan := public._plan_booking(a.branch_id, p_new_start, v_items);
  if not (v_plan ->> 'ok')::boolean then
    v_next := public._next_available(a.branch_id, p_new_start, v_items);
    v_tz := public._salon_tz(a.salon_id);
    raise exception 'SLOT_FULL: slot tidak tersedia' using errcode = 'P0001', detail = coalesce(to_char(v_next at time zone v_tz, 'YYYY-MM-DD"T"HH24:MI'), 'none');
  end if;
  update public.appointments set requested_start = p_new_start where id = p_appointment;
  perform public._apply_schedule(p_appointment, p_new_start, '[]'::jsonb, null, null, 'hold');
  perform public._notify_staff(a.salon_id, 'Pelanggan mengubah jadwal booking', 'Booking menunggu konfirmasi diubah jadwalnya.', '/app/booking');
end $$;

-- ───────── Staff booking ─────────
-- p_items: [{service_id, duration_min?, employee_id?}]; p_override: {kind, reason, alt_resource_id?}
create or replace function public.staff_create_booking(p_salon uuid, p_branch uuid, p_customer uuid, p_source public.booking_source, p_start timestamptz,
  p_items jsonb, p_override jsonb default null, p_notes text default null, p_resource uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_appt uuid; it jsonb; i int := 0; s record; v_specs jsonb := '[]'::jsonb; v_item uuid; v_cust public.customers;
begin
  if not public.is_frontdesk(p_salon) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_source = 'public_website' then raise exception 'INVALID_SOURCE' using errcode = 'P0001'; end if;
  select * into v_cust from public.customers where id = p_customer and salon_id = p_salon;
  if not found then raise exception 'CUSTOMER_NOT_FOUND' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.branches where id = p_branch and salon_id = p_salon and is_active) then raise exception 'BRANCH_NOT_FOUND' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 3 then raise exception 'INVALID_ITEMS: 1 sampai 3 layanan' using errcode = 'P0001'; end if;
  insert into public.appointments (salon_id, branch_id, customer_id, source, status, requested_start, starts_at, notes, created_by)
    values (p_salon, p_branch, p_customer, p_source, 'pending', p_start, p_start, p_notes, auth.uid()) returning id into v_appt;
  for it in select * from jsonb_array_elements(p_items) loop
    i := i + 1;
    select * into s from public.services where id = (it ->> 'service_id')::uuid and salon_id = p_salon and is_active;
    if not found then raise exception 'SERVICE_NOT_FOUND' using errcode = 'P0001'; end if;
    insert into public.appointment_items (salon_id, appointment_id, sort_order, service_id, service_name, price, estimated_duration_min)
      values (p_salon, v_appt, i, s.id, s.name, s.price, s.duration_min) returning id into v_item;
    v_specs := v_specs || jsonb_build_object('item_id', v_item, 'duration_min', coalesce(it ->> 'duration_min', s.duration_min::text), 'employee_id', it ->> 'employee_id');
  end loop;
  perform public._apply_schedule(v_appt, p_start, v_specs, p_override, p_resource, 'confirm');
  perform public._notify(p_salon, v_cust.user_id, 'Booking dikonfirmasi', 'Jadwal treatment Anda telah dijadwalkan oleh pihak salon.', 'booking', '/me/bookings');
  perform public.write_audit(p_salon, 'booking.staff_created', 'appointment', v_appt, jsonb_build_object('source', p_source));
  return v_appt;
end $$;

-- Confirm a pending request: staff sets final duration / therapist / bed (override optional)
create or replace function public.confirm_appointment(p_appointment uuid, p_specs jsonb default '[]'::jsonb, p_override jsonb default null, p_start timestamptz default null, p_resource uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare a public.appointments; v_user uuid;
begin
  select * into a from public.appointments where id = p_appointment;
  if not found or not public.is_frontdesk(a.salon_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if a.status not in ('pending','confirmed') then raise exception 'INVALID_STATUS: booking tidak dapat dikonfirmasi' using errcode = 'P0001'; end if;
  perform public._apply_schedule(p_appointment, coalesce(p_start, a.starts_at, a.requested_start), p_specs, p_override, p_resource, 'confirm');
  select user_id into v_user from public.customers where id = a.customer_id;
  perform public._notify(a.salon_id, v_user, 'Booking dikonfirmasi', 'Booking Anda telah dikonfirmasi oleh salon.', 'booking', '/me/bookings');
  perform public.write_audit(a.salon_id, 'booking.confirmed', 'appointment', p_appointment, jsonb_build_object('specs', p_specs));
end $$;

create or replace function public._deduct_materials(p_salon uuid, p_branch uuid, p_service uuid, p_ref_type text, p_ref uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m record;
begin
  for m in select sm.product_id, sm.quantity from public.service_materials sm where sm.service_id = p_service and sm.salon_id = p_salon loop
    perform public._stock_move(p_salon, p_branch, m.product_id, -m.quantity, 'treatment_use', null, p_ref_type, p_ref, 'Pemakaian bahan treatment', true);
  end loop;
end $$;

create or replace function public.set_appointment_status(p_appointment uuid, p_status public.appointment_status, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare a public.appointments; v_ok boolean; r record;
begin
  select * into a from public.appointments where id = p_appointment for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  v_ok := public.is_frontdesk(a.salon_id) or (public.therapist_has_appointment(a.salon_id, a.id) and p_status in ('arrived','in_progress','completed'));
  if not v_ok then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if a.status in ('completed','cancelled','no_show') then raise exception 'INVALID_STATUS: booking sudah final' using errcode = 'P0001'; end if;
  if p_status in ('cancelled','no_show') then
    delete from public.resource_bookings where appointment_item_id in (select id from public.appointment_items where appointment_id = p_appointment);
    update public.appointment_items set status = p_status where appointment_id = p_appointment;
    update public.appointments set status = p_status, cancel_reason = p_reason where id = p_appointment;
  elsif p_status = 'completed' then
    if a.status = 'pending' then raise exception 'INVALID_STATUS: konfirmasi booking terlebih dahulu' using errcode = 'P0001'; end if;
    update public.appointment_items set status = 'completed' where appointment_id = p_appointment;
    update public.appointments set status = 'completed' where id = p_appointment;
    if not a.materials_deducted then
      for r in select service_id, id from public.appointment_items where appointment_id = p_appointment loop
        perform public._deduct_materials(a.salon_id, a.branch_id, r.service_id, 'appointment_item', r.id);
      end loop;
      update public.appointments set materials_deducted = true where id = p_appointment;
    end if;
  else
    if a.status = 'pending' and p_status <> 'confirmed' then raise exception 'INVALID_STATUS: konfirmasi booking terlebih dahulu' using errcode = 'P0001'; end if;
    update public.appointment_items set status = p_status where appointment_id = p_appointment;
    update public.appointments set status = p_status where id = p_appointment;
  end if;
  perform public.write_audit(a.salon_id, 'booking.status_changed', 'appointment', p_appointment, jsonb_build_object('from', a.status, 'to', p_status, 'reason', p_reason));
end $$;

-- Staff reschedule of a booking that is already confirmed
create or replace function public.reschedule_appointment(p_appointment uuid, p_new_start timestamptz, p_specs jsonb default '[]'::jsonb, p_override jsonb default null, p_resource uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare a public.appointments; v_user uuid;
begin
  select * into a from public.appointments where id = p_appointment;
  if not found or not public.is_frontdesk(a.salon_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if a.status not in ('pending','confirmed') then raise exception 'INVALID_STATUS' using errcode = 'P0001'; end if;
  perform public._apply_schedule(p_appointment, p_new_start, p_specs, p_override, p_resource, case when a.status = 'pending' then 'hold' else 'confirm' end);
  select user_id into v_user from public.customers where id = a.customer_id;
  perform public._notify(a.salon_id, v_user, 'Jadwal booking berubah', 'Jadwal booking Anda diubah oleh salon.', 'booking', '/me/bookings');
  perform public.write_audit(a.salon_id, 'booking.rescheduled', 'appointment', p_appointment, jsonb_build_object('from', a.starts_at, 'to', p_new_start));
end $$;

-- Grants for RPCs exposed to clients
revoke all on function public._salon_tz(uuid), public._notify(uuid, uuid, text, text, text, text), public._notify_staff(uuid, text, text, text),
  public._open_window(uuid, timestamptz), public._within_hours(uuid, timestamptz, timestamptz), public._resource_free(uuid, timestamptz, timestamptz),
  public._free_resource(uuid, public.resource_kind, timestamptz, timestamptz), public._employee_free(uuid, timestamptz, timestamptz),
  public._employee_qualified(uuid, uuid), public._pick_employee(uuid, uuid, timestamptz, timestamptz, uuid), public._plan_booking(uuid, timestamptz, jsonb),
  public._next_available(uuid, timestamptz, jsonb, int), public._items_from_services(uuid, uuid[]),
  public._apply_schedule(uuid, timestamptz, jsonb, jsonb, uuid, text), public._deduct_materials(uuid, uuid, uuid, text, uuid) from public, anon, authenticated;

grant execute on function public.get_public_salon(text), public.get_public_slots(text, uuid, date, uuid[]), public.check_public_slot(text, uuid, timestamptz, uuid[]) to anon, authenticated;
grant execute on function public.join_salon_as_customer(text, text, text, text), public.submit_public_booking(text, uuid, timestamptz, uuid[], text),
  public.cancel_my_appointment(uuid, text), public.reschedule_my_pending_booking(uuid, timestamptz),
  public.staff_create_booking(uuid, uuid, uuid, public.booking_source, timestamptz, jsonb, jsonb, text, uuid),
  public.confirm_appointment(uuid, jsonb, jsonb, timestamptz, uuid), public.set_appointment_status(uuid, public.appointment_status, text),
  public.reschedule_appointment(uuid, timestamptz, jsonb, jsonb, uuid) to authenticated;
revoke all on function public.join_salon_as_customer(text, text, text, text), public.submit_public_booking(text, uuid, timestamptz, uuid[], text),
  public.cancel_my_appointment(uuid, text), public.reschedule_my_pending_booking(uuid, timestamptz),
  public.staff_create_booking(uuid, uuid, uuid, public.booking_source, timestamptz, jsonb, jsonb, text, uuid),
  public.confirm_appointment(uuid, jsonb, jsonb, timestamptz, uuid), public.set_appointment_status(uuid, public.appointment_status, text),
  public.reschedule_appointment(uuid, timestamptz, jsonb, jsonb, uuid) from anon, public;
