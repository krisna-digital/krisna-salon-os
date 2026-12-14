import { useQuery } from '@tanstack/react-query'
import { rpc, run, supabase } from '@/lib/supabase'

export interface SalonRow { id: string; slug: string; name: string; is_active: boolean; is_demo: boolean; created_at: string; plan_name: string | null; sub_status: string | null; sub_ends_on: string | null; payment_status: string | null; branches: number; employees: number; customers: number; appointments_30d: number }
export interface PlanRow { id: string; code: string; name: string; price_idr: number; max_branches: number | null; max_employees: number | null; max_customers: number | null; max_storage_mb: number | null; feature_reports: boolean; feature_inventory: boolean; feature_treatment_programs: boolean; is_active: boolean }
export const useSalonOverview = () => useQuery({ queryKey: ['platform', 'salons'], queryFn: () => rpc<SalonRow[]>('platform_salon_overview') })
export const usePlans = () => useQuery({ queryKey: ['platform', 'plans'], queryFn: () => run<PlanRow[]>(supabase.from('plans').select('*').order('price_idr')) })
export const STATUS_LABEL: Record<string, string> = { trial: 'Trial', active: 'Aktif', past_due: 'Menunggak', expired: 'Kedaluwarsa', cancelled: 'Dibatalkan' }
