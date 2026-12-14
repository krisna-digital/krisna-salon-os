# Database

PostgreSQL (Supabase). Semua PK berupa UUID. Migrasi di `supabase/migrations/` (000001–000006) dan diuji penuh pada PostgreSQL nyata lewat PGlite (`npm test`).

## Prinsip
- **Tenant = `salon_id`** pada setiap tabel domain. Foreign key komposit `(id, salon_id)` mencegah baris satu salon merujuk baris salon lain.
- Satu akun auth boleh menjadi anggota beberapa salon (`salon_members`, unik per `(salon, user, role)`); setiap salon punya ≥ 1 cabang.
- Harga, durasi estimasi dan aturan komisi disimpan sebagai **snapshot** pada item booking/transaksi.
- Anti double-booking dijamin database: exclusion constraint `tstzrange` (`no_resource_overlap`, `no_employee_overlap`) pada `resource_bookings` + advisory lock per cabang.

## ERD ringkas
```mermaid
erDiagram
  plans ||--o{ subscriptions : has
  salons ||--o{ subscriptions : has
  salons ||--o{ branches : has
  salons ||--o{ salon_members : has
  branches ||--o{ salon_resources : "beds / alternatif"
  salons ||--o{ customers : has
  customers ||--o{ appointments : books
  appointments ||--o{ appointment_items : "1..3 layanan"
  appointment_items ||--o{ resource_bookings : "bed + therapist"
  appointments ||--o{ booking_overrides : audit
  customers ||--o{ treatment_plans : has
  treatment_plans ||--o{ treatment_sessions : "dijadwalkan staf"
  treatment_sessions ||--o{ treatment_session_notes : history
  services ||--o{ service_materials : uses
  products ||--o{ inventory_balances : stock
  transactions ||--o{ transaction_items : has
  transactions ||--o{ payments : paid_by
  transactions ||--o{ refunds : has
  transaction_items ||--o{ commission_entries : earns
  employees ||--o{ commission_payouts : paid
```

## Kelompok tabel
- **Inti/tenancy**: `plans, salons, branches, profiles, salon_members, platform_admins, subscriptions, salon_settings`
- **Booking**: `booking_settings, salon_resources, appointments, appointment_items, resource_bookings, booking_estimates, booking_overrides, booking_blackouts`
- **Program treatment**: `treatment_plans, treatment_plan_items, treatment_sessions, treatment_session_notes`
- **CRM**: `customers, customer_notes, customer_tags, customer_tag_assignments, customer_consents, customer_phone_verifications`
- **Layanan & karyawan**: `service_categories, services, service_materials, employees, employee_services, employee_schedules, employee_schedule_exceptions`
- **Inventaris**: `suppliers, products, inventory_balances, inventory_movements, purchase_orders, purchase_order_items`
- **Kasir & keuangan**: `cash_sessions, cash_movements, transactions, transaction_items, payments, refunds, expense_categories, expenses`
- **Komisi**: `commission_rules, commission_entries, commission_payouts`
- **Sistem**: `notification_templates, notifications, audit_logs`

## Fungsi RPC utama
| Area | Fungsi |
|---|---|
| Publik (anon) | `get_public_salon`, `get_public_slots`, `check_public_slot` |
| Pelanggan | `join_salon_as_customer`, `submit_public_booking`, `cancel_my_appointment`, `reschedule_my_pending_booking`, `customer_respond_session` |
| Booking staf | `staff_create_booking`, `confirm_appointment` (durasi final), `set_appointment_status`, `reschedule_appointment` |
| Program | `create_treatment_plan`, `schedule_treatment_session`, `reschedule_treatment_session`, `update_session_status`, `complete_treatment_session` |
| Inventaris | `stock_receive`, `stock_issue`, `stock_adjust`, `receive_purchase_order` |
| Kasir | `open_cash_session`, `close_cash_session`, `record_cash_movement`, `pos_checkout`, `pos_add_payment`, `pos_refund`, `pay_commissions` |
| Platform | `platform_provision_salon`, `platform_set_salon_active`, `platform_change_plan`, `platform_salon_overview`, `platform_stats` |
| Laporan | `dashboard_summary`, `dashboard_series`, `finance_report` |
| Akses | `set_member_permissions`, `set_member_active`, `staff_link_customer_account`, `provision_staff` (hanya service_role) |

## Alur penting
- **Booking pelanggan**: `submit_public_booking` → status `pending` (estimasi durasi). Staf memanggil `confirm_appointment` dengan durasi final → baris `resource_bookings` dibuat (bed + therapist) dan divalidasi ulang.
- **Slot penuh**: bila tiga bed terpakai, RPC melempar `SLOT_FULL` dengan DETAIL waktu kosong berikutnya (dihitung dari data nyata). Override (`alternative_facility` / `overbooking`) butuh izin + alasan dan menulis `booking_overrides` + `audit_logs`.
- **Program**: `schedule_treatment_session` dipanggil staf; sesi langsung terlihat oleh pelanggan melalui RLS. `reschedule_treatment_session` menyimpan baris baru dengan `rescheduled_from_id` + catatan riwayat.
- **Penyelesaian sesi/booking**: stok bahan (`service_materials`) dikurangi sekali, komisi dihitung dari aturan (persen/tetap) dan disimpan sebagai snapshot.
- **POS**: `pos_checkout` selalu mengambil harga dari DB; pembayaran ganda/sebagian; `pos_refund` membalik komisi secara pro-rata.
