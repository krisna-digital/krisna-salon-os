-- KRISNA SalonOS — DEMO seed (safe to re-run). Creates ONE demo salon flagged is_demo = true.
-- Demo users have NO usable password: set one from Supabase Dashboard → Authentication → Users (or use "Send password recovery").
-- Never run this seed against a production project that holds real data you do not want mixed with demo rows (it is isolated by salon_id and flagged is_demo).
do $seed$
declare
  v_tz constant text := 'Asia/Makassar';
  u_owner uuid := gen_random_uuid(); u_admin uuid := gen_random_uuid(); u_t1 uuid := gen_random_uuid(); u_t2 uuid := gen_random_uuid();
  u_cash uuid := gen_random_uuid(); u_c1 uuid := gen_random_uuid(); u_c2 uuid := gen_random_uuid();
  v_salon uuid; v_branch uuid; v_cat_f uuid; v_cat_h uuid; v_cat_m uuid;
  s_facial uuid; s_acne uuid; s_hair uuid; s_cream uuid; s_massage uuid; s_scrub uuid;
  e_t1 uuid; e_t2 uuid; e_admin uuid; e_cash uuid;
  c1 uuid; c2 uuid; c3 uuid; p_shampoo uuid; p_serum uuid; p_mask uuid; p_oil uuid; p_cream uuid;
  v_plan uuid; v_s1 uuid; v_s2 uuid; v_s3 uuid; v_tx uuid; v_appt uuid; v_item uuid; d date; i int;

  -- helpers are inlined below via expressions
begin
  if exists (select 1 from public.salons where slug = 'salon-demo') then
    raise notice 'Demo salon already exists — skipping seed.';
    return;
  end if;

  -- demo users (no password)
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
    (u_owner, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@demo.krisna.test', md5(random()::text), now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Ayu Pemilik (Demo)"}', now(), now()),
    (u_admin, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@demo.krisna.test', md5(random()::text), now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Made Admin (Demo)"}', now(), now()),
    (u_t1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sari@demo.krisna.test', md5(random()::text), now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Sari Therapist (Demo)"}', now(), now()),
    (u_t2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'dewi@demo.krisna.test', md5(random()::text), now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Dewi Therapist (Demo)"}', now(), now()),
    (u_cash, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'kasir@demo.krisna.test', md5(random()::text), now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Komang Kasir (Demo)"}', now(), now()),
    (u_c1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pelanggan1@demo.krisna.test', md5(random()::text), now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Nia Pelanggan (Demo)"}', now(), now()),
    (u_c2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pelanggan2@demo.krisna.test', md5(random()::text), now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Rina Pelanggan (Demo)"}', now(), now());

  v_salon := public._provision_salon('Salon Demo Krisna', 'salon-demo', u_owner, 'professional', '#0f766e', true);
  update public.salons set tagline = 'Perawatan wajah, rambut, dan tubuh', description = 'Salon demonstrasi KRISNA SalonOS. Data ini hanya contoh.',
    address = 'Jl. Contoh No. 1, Denpasar, Bali', whatsapp = '6281234567890', show_therapists = true where id = v_salon;
  select id into v_branch from public.branches where salon_id = v_salon;
  update public.branches set address = 'Jl. Contoh No. 1, Denpasar, Bali', phone = '0361000000' where id = v_branch;
  update public.salon_settings set tax_percent = 0, receipt_footer = 'Terima kasih — Salon Demo Krisna' where salon_id = v_salon;

  -- act as the owner for business-logic RPCs
  perform set_config('request.jwt.claim.sub', u_owner::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- staff
  e_admin := public.provision_staff(v_salon, u_admin, 'admin', 'Made Admin', '081200000001', 'admin@demo.krisna.test', 'Admin', v_branch, '{"override":true,"schedule_next":true,"refund":true,"manage_cash":true}');
  e_t1 := public.provision_staff(v_salon, u_t1, 'therapist', 'Sari', '081200000002', 'sari@demo.krisna.test', 'Senior Therapist', v_branch, '{"schedule_next":true}');
  e_t2 := public.provision_staff(v_salon, u_t2, 'therapist', 'Dewi', '081200000003', 'dewi@demo.krisna.test', 'Therapist', v_branch, '{}');
  e_cash := public.provision_staff(v_salon, u_cash, 'cashier', 'Komang', '081200000004', 'kasir@demo.krisna.test', 'Kasir', v_branch, '{"manage_cash":true}');
  update public.employees set is_bookable = false where id in (e_admin, e_cash);

  for i in 1..6 loop
    insert into public.employee_schedules (salon_id, employee_id, weekday, start_time, end_time) values (v_salon, e_t1, i, '09:00', '20:00'), (v_salon, e_t2, i, '09:00', '20:00');
  end loop;

  -- services
  insert into public.service_categories (salon_id, name, sort_order) values (v_salon, 'Facial', 1) returning id into v_cat_f;
  insert into public.service_categories (salon_id, name, sort_order) values (v_salon, 'Hair', 2) returning id into v_cat_h;
  insert into public.service_categories (salon_id, name, sort_order) values (v_salon, 'Massage', 3) returning id into v_cat_m;
  insert into public.services (salon_id, category_id, name, description, price, duration_min) values (v_salon, v_cat_f, 'Facial Brightening', 'Facial pencerah wajah', 250000, 90) returning id into s_facial;
  insert into public.services (salon_id, category_id, name, description, price, duration_min) values (v_salon, v_cat_f, 'Facial Acne Care', 'Perawatan wajah berjerawat', 300000, 90) returning id into s_acne;
  insert into public.services (salon_id, category_id, name, description, price, duration_min) values (v_salon, v_cat_h, 'Hair Treatment', 'Creambath dan masker rambut', 150000, 60) returning id into s_hair;
  insert into public.services (salon_id, category_id, name, description, price, duration_min) values (v_salon, v_cat_h, 'Hair Cream Bath', 'Creambath klasik', 100000, 45) returning id into s_cream;
  insert into public.services (salon_id, category_id, name, description, price, duration_min) values (v_salon, v_cat_m, 'Full Body Massage', 'Pijat seluruh tubuh', 200000, 90) returning id into s_massage;
  insert into public.services (salon_id, category_id, name, description, price, duration_min) values (v_salon, v_cat_m, 'Body Scrub', 'Lulur tubuh', 180000, 60) returning id into s_scrub;
  insert into public.employee_services (salon_id, employee_id, service_id)
    select v_salon, e_t1, x from unnest(array[s_facial, s_acne, s_hair, s_cream]) x;
  insert into public.employee_services (salon_id, employee_id, service_id)
    select v_salon, e_t2, x from unnest(array[s_massage, s_scrub, s_hair, s_cream, s_facial]) x;
  insert into public.commission_rules (salon_id, service_id, type, value) values
    (v_salon, s_facial, 'percent', 10), (v_salon, s_acne, 'percent', 10), (v_salon, s_hair, 'fixed', 15000), (v_salon, s_cream, 'fixed', 15000),
    (v_salon, s_massage, 'percent', 15), (v_salon, s_scrub, 'percent', 15);

  -- inventory
  insert into public.products (salon_id, kind, name, sku, category, cost_price, sell_price, min_stock, unit) values (v_salon, 'retail', 'Shampoo Herbal 250ml', 'RTL-001', 'Hair care', 35000, 65000, 5, 'pcs') returning id into p_shampoo;
  insert into public.products (salon_id, kind, name, sku, category, cost_price, sell_price, min_stock, unit) values (v_salon, 'retail', 'Serum Vitamin C 30ml', 'RTL-002', 'Skin care', 90000, 185000, 3, 'pcs') returning id into p_serum;
  insert into public.products (salon_id, kind, name, sku, category, cost_price, sell_price, min_stock, unit) values (v_salon, 'treatment_material', 'Masker Facial', 'MAT-001', 'Bahan facial', 12000, 0, 10, 'sachet') returning id into p_mask;
  insert into public.products (salon_id, kind, name, sku, category, cost_price, sell_price, min_stock, unit) values (v_salon, 'treatment_material', 'Minyak Pijat', 'MAT-002', 'Bahan massage', 150, 0, 500, 'ml') returning id into p_oil;
  insert into public.products (salon_id, kind, name, sku, category, cost_price, sell_price, min_stock, unit) values (v_salon, 'treatment_material', 'Krim Rambut', 'MAT-003', 'Bahan hair', 40, 0, 300, 'gr') returning id into p_cream;
  perform public._stock_move(v_salon, v_branch, p_shampoo, 12, 'purchase_in', 35000, 'seed', null, 'Stok awal demo');
  perform public._stock_move(v_salon, v_branch, p_serum, 2, 'purchase_in', 90000, 'seed', null, 'Stok awal demo (di bawah minimum)');
  perform public._stock_move(v_salon, v_branch, p_mask, 40, 'purchase_in', 12000, 'seed', null, 'Stok awal demo');
  perform public._stock_move(v_salon, v_branch, p_oil, 2000, 'purchase_in', 150, 'seed', null, 'Stok awal demo');
  perform public._stock_move(v_salon, v_branch, p_cream, 1500, 'purchase_in', 40, 'seed', null, 'Stok awal demo');
  insert into public.service_materials (salon_id, service_id, product_id, quantity) values
    (v_salon, s_facial, p_mask, 1), (v_salon, s_acne, p_mask, 2), (v_salon, s_massage, p_oil, 30), (v_salon, s_hair, p_cream, 25);

  -- customers
  insert into public.customers (salon_id, user_id, full_name, phone, email, gender, created_by) values (v_salon, u_c1, 'Nia Pelanggan (Demo)', '081300000001', 'pelanggan1@demo.krisna.test', 'female', u_owner) returning id into c1;
  insert into public.customers (salon_id, user_id, full_name, phone, email, gender, created_by) values (v_salon, u_c2, 'Rina Pelanggan (Demo)', '081300000002', 'pelanggan2@demo.krisna.test', 'female', u_owner) returning id into c2;
  insert into public.customers (salon_id, full_name, phone, gender, created_by) values (v_salon, 'Walk-in Demo', '081300000003', 'female', u_owner) returning id into c3;
  insert into public.salon_members (salon_id, user_id, role) values (v_salon, u_c1, 'customer'), (v_salon, u_c2, 'customer');

  -- treatment program: 4 sessions (2 done in the past, 1 upcoming, 1 left to schedule)
  v_plan := public.create_treatment_plan(v_salon, v_branch, c1, 'Program Facial Treatment', 4, current_date - 21, current_date + 35, array[s_facial], 'Program demo 4 sesi');
  d := current_date - 14; if extract(dow from d) = 0 then d := d - 1; end if;
  v_s1 := public.schedule_treatment_session(v_plan, (d::timestamp + time '10:00') at time zone v_tz, 90, s_facial, e_t1);
  perform public.complete_treatment_session(v_s1, 'Kulit bersih, kemerahan berkurang. Sesi awal berjalan baik.');
  d := current_date - 7; if extract(dow from d) = 0 then d := d - 1; end if;
  v_s2 := public.schedule_treatment_session(v_plan, (d::timestamp + time '10:00') at time zone v_tz, 90, s_facial, e_t1);
  perform public.complete_treatment_session(v_s2, 'Tekstur membaik. Lanjut ke sesi 3.');
  d := current_date + 7; if extract(dow from d) = 0 then d := d + 1; end if;
  v_s3 := public.schedule_treatment_session(v_plan, (d::timestamp + time '10:00') at time zone v_tz, 90, s_facial, e_t1);

  -- billing for the two completed sessions + a retail product
  v_tx := public.pos_checkout(v_salon, v_branch, c1, null,
    jsonb_build_array(jsonb_build_object('type','service','service_id', s_facial, 'employee_id', e_t1, 'treatment_session_id', v_s1)), 0, false,
    jsonb_build_array(jsonb_build_object('method','cash','amount',250000)), 'Program Facial — sesi 1');
  v_tx := public.pos_checkout(v_salon, v_branch, c1, null,
    jsonb_build_array(jsonb_build_object('type','service','service_id', s_facial, 'employee_id', e_t1, 'treatment_session_id', v_s2), jsonb_build_object('type','product','product_id', p_serum, 'quantity', 1)), 0, false,
    jsonb_build_array(jsonb_build_object('method','qris','amount',200000)), 'Program Facial — sesi 2 (DP, sisa belum dibayar)');

  -- bookings spread over the next days (staff-created, one pending customer request)
  d := current_date + 1; if extract(dow from d) = 0 then d := d + 1; end if;
  v_appt := public.staff_create_booking(v_salon, v_branch, c2, 'dashboard', (d::timestamp + time '10:00') at time zone v_tz,
    jsonb_build_array(jsonb_build_object('service_id', s_massage, 'duration_min', 120)), null, 'Booking demo (durasi final 2 jam)');
  v_appt := public.staff_create_booking(v_salon, v_branch, c3, 'walk_in', (d::timestamp + time '10:00') at time zone v_tz,
    jsonb_build_array(jsonb_build_object('service_id', s_hair), jsonb_build_object('service_id', s_cream)), null, 'Walk-in demo');
  v_appt := public.staff_create_booking(v_salon, v_branch, c1, 'dashboard', (d::timestamp + time '13:00') at time zone v_tz,
    jsonb_build_array(jsonb_build_object('service_id', s_acne)), null, null);
  perform set_config('request.jwt.claim.sub', u_c2::text, true);
  d := current_date + 2; if extract(dow from d) = 0 then d := d + 1; end if;
  perform public.submit_public_booking('salon-demo', v_branch, (d::timestamp + time '14:00') at time zone v_tz, array[s_scrub], 'Permintaan booking demo dari pelanggan');
  perform set_config('request.jwt.claim.sub', '', true);

  raise notice 'Demo seed complete: salon-demo (is_demo = true).';
end
$seed$;
