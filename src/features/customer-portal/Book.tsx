import { useCustomerSalon } from '@/layouts/CustomerLayout'
import BookingFlow from '@/features/booking/BookingFlow'
import { Loading, PageHeader, ErrorBox } from '@/components/ui'
import { usePublicSalon } from '@/pages/PublicSalon'

export default function Book() {
  const { salon } = useCustomerSalon(); const q = usePublicSalon(salon.slug)
  if (q.isLoading) return <Loading />
  if (q.error || !q.data) return <ErrorBox error={q.error ?? new Error('Salon tidak tersedia untuk booking online')} />
  return <div className="max-w-3xl"><PageHeader title="Booking treatment" desc="Permintaan booking dikonfirmasi oleh salon, termasuk durasi finalnya." /><BookingFlow salon={q.data} /></div>
}
