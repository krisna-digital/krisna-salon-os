export type Role = 'owner' | 'admin' | 'cashier' | 'therapist' | 'customer'
export type ApptStatus = 'pending' | 'confirmed' | 'arrived' | 'in_progress' | 'completed' | 'cancelled' | 'no_show'
export type SessionStatus = 'scheduled' | 'confirmed' | 'arrived' | 'in_progress' | 'completed' | 'cancelled' | 'no_show'
export type BookingSource = 'public_website' | 'dashboard' | 'walk_in' | 'internal_schedule'
export type PayMethod = 'cash' | 'bank_transfer' | 'qris' | 'other'

export interface SalonLite { id: string; slug: string; name: string; brand_color: string; logo_path: string | null; is_active: boolean; timezone: string }
/** Row returned by the anon-safe `list_public_salons` RPC. */
export interface PublicSalonCard {
  slug: string; name: string; tagline: string | null; logo_path: string | null; cover_path: string | null; brand_color: string; address: string | null
}
export interface Salon extends SalonLite {
  tagline: string | null; description: string | null; cover_path: string | null; address: string | null; whatsapp: string | null; show_therapists: boolean; is_demo: boolean
  public_settings: Record<string, unknown> | null
}
export interface Membership { id: string; salon_id: string; role: Role; permissions: Record<string, boolean>; salons: SalonLite }
export interface Branch { id: string; salon_id: string; name: string; address: string | null; phone: string | null; open_hours: Record<string, [string, string] | null>; is_active: boolean }
export interface Resource { id: string; branch_id: string; name: string; kind: 'bed' | 'alternative'; is_active: boolean }
export interface Customer {
  id: string; salon_id: string; user_id: string | null; full_name: string; phone: string; phone_verified_at: string | null; email: string | null
  birth_date: string | null; gender: string | null; address: string | null; preferences: string | null; is_active: boolean; created_at: string
}
export interface Category { id: string; name: string; sort_order: number }
export interface Service { id: string; category_id: string | null; name: string; description: string | null; photo_path: string | null; price: number; duration_min: number; is_active: boolean }
export interface Employee {
  id: string; salon_id: string; branch_id: string | null; user_id: string | null; full_name: string; phone: string | null; email: string | null; photo_path: string | null
  position: string; is_bookable: boolean; is_active: boolean
}
export interface ApptItem {
  id: string; appointment_id: string; sort_order: number; service_id: string; service_name: string; price: number
  estimated_duration_min: number; final_duration_min: number | null; employee_id: string | null; resource_id: string | null
  starts_at: string | null; ends_at: string | null; status: ApptStatus
}
export interface Appointment {
  id: string; salon_id: string; branch_id: string; customer_id: string; source: BookingSource; status: ApptStatus
  requested_start: string; starts_at: string | null; ends_at: string | null; notes: string | null; created_at: string
  customers?: { full_name: string; phone: string; user_id?: string | null } | null
  appointment_items?: ApptItem[]
}
export interface Plan {
  id: string; branch_id: string; customer_id: string; name: string; total_sessions: number; completed_sessions: number
  started_on: string; target_end_on: string | null; status: 'active' | 'completed' | 'cancelled' | 'paused'; notes: string | null
  customers?: { full_name: string; phone: string } | null
}
export interface Session {
  id: string; plan_id: string; branch_id: string; customer_id: string; session_no: number; service_id: string; service_name: string
  employee_id: string | null; resource_id: string | null; starts_at: string | null; ends_at: string | null; duration_min: number | null
  status: SessionStatus; scheduling_source: 'customer_booking' | 'staff_scheduled'; scheduled_by: string | null
  customer_confirmation_status: 'pending' | 'confirmed' | 'declined' | 'not_required'; customer_notified_at: string | null
  rescheduled_from_id: string | null; result_notes: string | null; before_photo_path: string | null; after_photo_path: string | null
  treatment_plans?: { name: string; total_sessions: number; completed_sessions: number } | null
  customers?: { full_name: string; phone: string } | null
}
export interface Product {
  id: string; kind: 'retail' | 'treatment_material'; name: string; sku: string | null; category: string | null; photo_path: string | null
  cost_price: number; sell_price: number; min_stock: number; unit: string; supplier_id: string | null; is_active: boolean
}
export interface Transaction {
  id: string; number: string; branch_id: string; customer_id: string | null; appointment_id: string | null; subtotal: number; discount: number; tax: number; total: number
  paid_amount: number; refunded_amount: number; payment_status: 'unpaid' | 'partial' | 'paid' | 'refunded' | 'void'; notes: string | null; created_at: string
  customers?: { full_name: string; phone: string } | null
}
export interface Dashboard {
  total_customers: number; bookings_today: number; bookings_upcoming: number; in_treatment_now: number; transactions_today: number
  revenue_today: number; revenue_month: number; revenue_range: number; expenses_range: number; est_profit_range: number
  beds_total: number; beds_in_use: number; beds_available: number; normal_capacity: number; actual_customers_now: number
  staff_on_duty: { id: string; name: string }[]; pending_confirmation: number; active_programs: number
  low_stock: { id: string; name: string; quantity: number; min_stock: number; unit: string }[]
}
export interface Series {
  revenue_daily: { day: string; revenue: number }[]; revenue_monthly: { month: string; revenue: number }[]
  top_services: { name: string; qty: number; revenue: number }[]; customers_monthly: { month: string; new_customers: number; total: number }[]
  employee_performance: { name: string; services: number; revenue: number; commission: number }[]
  bed_usage_daily: { day: string; bed_hours: number }[]; expenses_daily: { day: string; amount: number }[]
}
export interface PublicSalon {
  id: string; slug: string; name: string; tagline: string | null; description: string | null; logo_path: string | null; cover_path: string | null
  brand_color: string; address: string | null; whatsapp: string | null; timezone: string
  public_settings?: Record<string, unknown> | null
  branches: { id: string; name: string; address: string | null; phone: string | null; open_hours: Branch['open_hours']; allow_public_booking: boolean; slot_step_minutes: number }[]
  categories: Category[]
  services: { id: string; category_id: string | null; name: string; description: string | null; photo_path: string | null; price: number; duration_min: number }[]
  therapists: { id: string; full_name: string; position: string; photo_path: string | null }[]
}
export interface SlotInfo { start: string; available: boolean; reason: string | null }
export interface NotificationRow { id: string; title: string; body: string | null; kind: string; link: string | null; read_at: string | null; created_at: string; salon_id: string }
