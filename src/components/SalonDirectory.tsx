import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ArrowRight, MapPin } from 'lucide-react'
import { rpc } from '@/lib/supabase'
import { publicUrl } from '@/lib/storage'
import { brandVars } from '@/lib/brand'
import { Avatar, Card, Empty, ErrorBox, Loading } from '@/components/ui'
import type { PublicSalonCard } from '@/types/db'

/** Public list of salons that customers can open and book. Cached across the session. */
export function usePublicSalons() {
  return useQuery({
    queryKey: ['public-salons'], staleTime: 60_000,
    queryFn: () => rpc<PublicSalonCard[]>('list_public_salons'),
  })
}

export default function SalonDirectory({ className }: { className?: string }) {
  const q = usePublicSalons()
  if (q.isLoading) return <Loading text="Memuat daftar salon…" />
  if (q.error) return <ErrorBox error={q.error} retry={() => void q.refetch()} />

  const salons = q.data ?? []
  if (!salons.length) {
    return <Card><Empty title="Belum ada salon yang menerima booking online" hint="Silakan coba lagi nanti atau hubungi salon langsung." /></Card>
  }

  return (
    <div className={className ?? 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3'}>
      {salons.map((s) => {
        const logo = publicUrl(s.logo_path); const cover = publicUrl(s.cover_path)
        return (
          <div key={s.slug} style={brandVars(s.brand_color)}>
            <Card hover className="h-full overflow-hidden">
              <Link to={`/s/${s.slug}`} className="flex h-full flex-col">
                <div className="relative h-28 shrink-0 bg-brandsoft">
                  {cover
                    ? <img src={cover} alt="" loading="lazy" className="size-full object-cover" />
                    : <div className="grid size-full place-items-center text-2xl font-semibold text-brand">{s.name.slice(0, 1).toUpperCase()}</div>}
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-center gap-3">
                    <Avatar name={s.name} src={logo} size={40} />
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{s.name}</div>
                      {s.tagline && <div className="truncate text-xs text-muted">{s.tagline}</div>}
                    </div>
                  </div>
                  {s.address && <div className="mt-3 flex items-start gap-1.5 text-[13px] text-muted"><MapPin className="mt-0.5 size-3.5 shrink-0" /><span className="line-clamp-2">{s.address}</span></div>}
                  <span className="mt-auto inline-flex items-center gap-1 pt-3 text-[13px] font-medium text-brand">Lihat salon & booking <ArrowRight className="size-3.5" /></span>
                </div>
              </Link>
            </Card>
          </div>
        )
      })}
    </div>
  )
}
