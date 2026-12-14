import { useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { AlertCircle, Inbox, Loader2 } from 'lucide-react'
import type { UseQueryResult } from '@tanstack/react-query'
import { cn } from '@/lib/cn'
import { errMsg } from '@/lib/errors'

export type Tone = 'neutral' | 'ok' | 'warn' | 'danger' | 'info' | 'brand'
const TONES: Record<Tone, string> = {
  neutral: 'bg-surface2 text-muted', ok: 'bg-oksoft text-ok', warn: 'bg-warnsoft text-warn', danger: 'bg-dangersoft text-danger', info: 'bg-infosoft text-info', brand: 'bg-brandsoft text-brand',
}
export const Badge = ({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) =>
  <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium', TONES[tone], className)}>{children}</span>

export const STATUS: Record<string, { label: string; tone: Tone; color: string }> = {
  pending: { label: 'Menunggu konfirmasi', tone: 'warn', color: '#d97706' },
  scheduled: { label: 'Terjadwal', tone: 'info', color: '#0284c7' },
  confirmed: { label: 'Dikonfirmasi', tone: 'info', color: '#0284c7' },
  arrived: { label: 'Sudah tiba', tone: 'brand', color: '#0891b2' },
  in_progress: { label: 'Berlangsung', tone: 'ok', color: '#16a34a' },
  completed: { label: 'Selesai', tone: 'neutral', color: '#64748b' },
  cancelled: { label: 'Dibatalkan', tone: 'danger', color: '#e11d48' },
  no_show: { label: 'Tidak hadir', tone: 'neutral', color: '#a8a29e' },
}
export function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, tone: 'neutral' as Tone }
  return (
    <motion.span key={status} initial={{ scale: 0.92, opacity: 0.6 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.18 }} className="inline-block">
      <Badge tone={s.tone}>{s.label}</Badge>
    </motion.span>
  )
}

export function Card({ children, className, hover, ...p }: { children: ReactNode; className?: string; hover?: boolean } & React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-card border border-line bg-surface shadow-card', hover && 'transition-shadow hover:shadow-md', className)} {...p}>{children}</div>
}
export const CardHeader = ({ title, action, desc }: { title: string; action?: ReactNode; desc?: string }) => (
  <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3"><div><h3 className="text-sm font-semibold">{title}</h3>{desc && <p className="text-xs text-muted">{desc}</p>}</div>{action}</div>
)

export function Stat({ label, value, sub, icon, tone }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: Tone }) {
  return (
    <motion.div data-reveal whileHover={{ y: -2 }} transition={{ duration: 0.15 }} className="rounded-card border border-line bg-surface p-4 shadow-card">
      <div className="flex items-start justify-between gap-2"><span className="text-xs font-medium text-muted">{label}</span>{icon && <span className={cn('grid size-7 place-items-center rounded-lg [&>svg]:size-4', TONES[tone ?? 'brand'])}>{icon}</span>}</div>
      <div className="mt-1.5 text-xl font-semibold tracking-tight md:text-2xl">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </motion.div>
  )
}

export function PageHeader({ title, desc, actions }: { title: string; desc?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0"><h1 className="text-xl font-semibold tracking-tight md:text-2xl">{title}</h1>{desc && <p className="mt-0.5 text-[13px] text-muted">{desc}</p>}</div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export const Spinner = ({ className }: { className?: string }) => <Loader2 className={cn('size-5 animate-spin text-muted', className)} />
export const Loading = ({ text = 'Memuat…' }: { text?: string }) => <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted"><Spinner />{text}</div>
export const Empty = ({ title = 'Belum ada data', hint, action }: { title?: string; hint?: string; action?: ReactNode }) => (
  <div className="flex flex-col items-center gap-2 px-4 py-10 text-center"><Inbox className="size-8 text-faint" /><div className="text-sm font-medium">{title}</div>{hint && <div className="max-w-sm text-[13px] text-muted">{hint}</div>}{action}</div>
)
export const ErrorBox = ({ error, retry }: { error: unknown; retry?: () => void }) => (
  <div className="flex items-start gap-2 rounded-lg border border-danger/30 bg-dangersoft p-3 text-sm text-danger" role="alert"><AlertCircle className="mt-0.5 size-4 shrink-0" /><div className="flex-1">{errMsg(error)}</div>{retry && <button className="font-medium underline" onClick={retry}>Coba lagi</button>}</div>
)
export const Notice = ({ tone = 'info', children, className }: { tone?: Tone; children: ReactNode; className?: string }) => (
  <div className={cn('rounded-lg border px-3 py-2.5 text-[13px]', tone === 'warn' ? 'border-warn/30 bg-warnsoft text-warn' : tone === 'danger' ? 'border-danger/30 bg-dangersoft text-danger' : tone === 'ok' ? 'border-ok/30 bg-oksoft text-ok' : 'border-info/25 bg-infosoft text-info', className)}>{children}</div>
)

export function Async<T>({ q, children, empty }: { q: UseQueryResult<T>; children: (d: T) => ReactNode; empty?: (d: T) => boolean }) {
  if (q.isLoading) return <Loading />
  if (q.error) return <ErrorBox error={q.error} retry={() => void q.refetch()} />
  if (q.data === undefined) return null
  if (empty?.(q.data)) return <Empty />
  return <>{children(q.data)}</>
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; count?: number }[] }) {
  return (
    <div className="scroll-x -mx-1 mb-4 flex gap-1 border-b border-line px-1" role="tablist">
      {items.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cn('relative whitespace-nowrap px-3 py-2 text-sm font-medium transition-colors', value === t.id ? 'text-brand' : 'text-muted hover:text-ink')}>
          {t.label}{t.count !== undefined && <span className="ml-1.5 rounded-full bg-surface2 px-1.5 text-xs">{t.count}</span>}
          {value === t.id && <motion.span layoutId={`tab-${items.map((i) => i.id).join('')}`} className="absolute inset-x-2 -bottom-px h-0.5 rounded bg-brand" />}
        </button>
      ))}
    </div>
  )
}
export function useTab<T extends string>(initial: T) { return useState<T>(initial) }

export interface Col<T> { key: string; header: string; cell: (r: T) => ReactNode; className?: string; hideMobile?: boolean; primary?: boolean }
export function DataTable<T>({ cols, rows, rowKey, onRow, empty }: { cols: Col<T>[]; rows: T[]; rowKey: (r: T) => string; onRow?: (r: T) => void; empty?: ReactNode }) {
  if (!rows.length) return <>{empty ?? <Empty />}</>
  const primary = cols.find((c) => c.primary) ?? cols[0]
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead><tr className="border-b border-line text-xs text-muted">{cols.map((c) => <th key={c.key} className={cn('px-4 py-2.5 font-medium', c.className)}>{c.header}</th>)}</tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={rowKey(r)} onClick={onRow ? () => onRow(r) : undefined} className={cn('border-b border-line last:border-0', onRow && 'cursor-pointer transition-colors hover:bg-surface2')}>
              {cols.map((c) => <td key={c.key} className={cn('px-4 py-3 align-middle', c.className)}>{c.cell(r)}</td>)}
            </tr>))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-line md:hidden">
        {rows.map((r) => (
          <li key={rowKey(r)} onClick={onRow ? () => onRow(r) : undefined} className={cn('space-y-1.5 px-4 py-3', onRow && 'active:bg-surface2')}>
            <div className="font-medium">{primary.cell(r)}</div>
            {cols.filter((c) => c !== primary && !c.hideMobile).map((c) => (
              <div key={c.key} className="flex items-start justify-between gap-3 text-[13px]"><span className="shrink-0 text-muted">{c.header}</span><span className="min-w-0 text-right">{c.cell(r)}</span></div>
            ))}
          </li>
        ))}
      </ul>
    </>
  )
}

export function Avatar({ name, src, size = 32 }: { name: string; src?: string | null; size?: number }) {
  return src
    ? <img src={src} alt={name} loading="lazy" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
    : <span className="grid shrink-0 place-items-center rounded-full bg-brandsoft font-semibold text-brand" style={{ width: size, height: size, fontSize: size * 0.38 }}>{name.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join('')}</span>
}
