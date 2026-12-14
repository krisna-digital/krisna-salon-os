-- KRISNA SalonOS — Setup platform owner (run ONCE in Supabase SQL Editor, AFTER creating your own account).
-- 1) Register/log in once with YOUR email (Authentication → Users → Add user, or sign up in the app).
-- 2) Replace the email below with that exact email, then run this script.
-- No password or secret is stored in this file.
insert into public.platform_admins (user_id)
select id from auth.users where lower(email) = lower('GANTI-DENGAN-EMAIL-ANDA@example.com')
on conflict (user_id) do update set is_active = true;

select u.email, pa.is_active from public.platform_admins pa join auth.users u on u.id = pa.user_id;  -- should list 1 row
