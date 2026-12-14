import { useQuery } from '@tanstack/react-query'
import { run, supabase } from '@/lib/supabase'
import { fmtDateTime } from '@/lib/format'
import { Async, DataTable, PageHeader } from '@/components/ui'

export default function AuditPage() {
  const q = useQuery({ queryKey: ['platform', 'audit'], queryFn: () => run<{ id: string; action: string; salon_id: string | null; created_at: string; details: Record<string, unknown> }[]>(supabase.from('audit_logs').select('id, action, salon_id, created_at, details').like('action', 'platform.%').order('created_at', { ascending: false }).limit(300)) })
  return (
    <div><PageHeader title="Audit Platform" desc="Perubahan oleh platform owner: pembuatan salon, paket, aktivasi." />
      <Async q={q} empty={(r) => !r.length}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} cols={[{ key: 't', header: 'Waktu', primary: true, cell: (r) => fmtDateTime(r.created_at, 'Asia/Makassar') }, { key: 'a', header: 'Aksi', cell: (r) => <code className="text-xs">{r.action}</code> }, { key: 'd', header: 'Rincian', hideMobile: true, cell: (r) => <span className="text-xs text-muted">{JSON.stringify(r.details)}</span> }]} />}</Async></div>
  )
}
