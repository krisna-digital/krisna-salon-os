import { useQuery } from '@tanstack/react-query'
import { run, supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { useCustomerSalon } from '@/layouts/CustomerLayout'
import type { Appointment, Customer, Plan, Session, Transaction } from '@/types/db'

export function useMe() {
  const { salon } = useCustomerSalon(); const { user } = useAuth()
  return useQuery({ queryKey: ['customer', 'me', salon.id, user?.id], enabled: Boolean(user), queryFn: async () => {
    const rows = await run<Customer[]>(supabase.from('customers').select('*').eq('salon_id', salon.id).eq('user_id', user!.id).limit(1)); return rows[0] ?? null } })
}
export function useMyAppointments() {
  const { salon } = useCustomerSalon(); const me = useMe()
  return useQuery({ queryKey: ['customer', 'appointments', salon.id, me.data?.id], enabled: Boolean(me.data), queryFn: () => run<Appointment[]>(supabase.from('appointments').select('*, appointment_items(*)').eq('salon_id', salon.id).eq('customer_id', me.data!.id).order('requested_start', { ascending: false }).limit(200)) })
}
export function useMyPlans() {
  const { salon } = useCustomerSalon(); const me = useMe()
  return useQuery({ queryKey: ['customer', 'plans', salon.id, me.data?.id], enabled: Boolean(me.data), queryFn: async () => {
    const plans = await run<Plan[]>(supabase.from('treatment_plans').select('*').eq('salon_id', salon.id).eq('customer_id', me.data!.id).order('created_at', { ascending: false }))
    const sessions = plans.length ? await run<Session[]>(supabase.from('treatment_sessions').select('*').in('plan_id', plans.map((p) => p.id)).order('session_no').order('created_at')) : []
    return { plans, sessions } } })
}
export function useMyTransactions() {
  const { salon } = useCustomerSalon(); const me = useMe()
  return useQuery({ queryKey: ['customer', 'transactions', salon.id, me.data?.id], enabled: Boolean(me.data), queryFn: () => run<Transaction[]>(supabase.from('transactions').select('*').eq('salon_id', salon.id).eq('customer_id', me.data!.id).order('created_at', { ascending: false }).limit(200)) })
}
export const CUST_KEYS = ['customer', 'calendar', 'dashboard']
