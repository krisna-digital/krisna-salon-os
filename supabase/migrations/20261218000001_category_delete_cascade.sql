-- Deleting a service category also deletes the services inside it.
--
-- Services still referenced by appointments, treatment plans or treatment sessions
-- keep blocking the delete (their FKs to services are ON DELETE NO ACTION), so the
-- whole category delete rolls back atomically and historical data stays intact.
-- Dependent rows that may be removed with a service (employee_services, commission_rules,
-- service_materials) already cascade from services.

alter table public.services drop constraint if exists services_category_id_salon_id_fkey;
alter table public.services
  add constraint services_category_id_salon_id_fkey
  foreign key (category_id, salon_id) references public.service_categories(id, salon_id) on delete cascade;

create index if not exists idx_services_category on public.services(category_id);
