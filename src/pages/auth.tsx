import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { supabase } from '@/lib/supabase'
import { toAppError } from '@/lib/errors'
import { useAuth } from '@/hooks/useAuth'
import { Button, Field, Input, Notice } from '@/components/ui'
import { ThemeToggle } from '@/components/Shell'
import { KrisnaMark } from '@/components/Brand'

const PENDING = 'krisna-pending-join'
export const setPendingJoin = (slug: string) => { try { localStorage.setItem(PENDING, slug) } catch { /* ignore */ } }
export const getPendingJoin = () => { try { return localStorage.getItem(PENDING) } catch { return null } }
export const clearPendingJoin = () => { try { localStorage.removeItem(PENDING) } catch { /* ignore */ } }

function AuthFrame({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="fixed right-3 top-3"><ThemeToggle /></div>
      <div className="w-full max-w-sm">
        <Link to="/" className="mb-6 flex items-center justify-center gap-2 text-lg font-semibold"><KrisnaMark />KRISNA SalonOS</Link>
        <div className="rounded-2xl border border-line bg-surface p-6 shadow-card">
          <h1 className="text-lg font-semibold">{title}</h1>{desc && <p className="mt-1 text-[13px] text-muted">{desc}</p>}
          <div className="mt-5">{children}</div>
        </div>
      </div>
    </div>
  )
}

export function homeFor(a: { isPlatformAdmin: boolean; staffMemberships: unknown[]; customerMemberships: unknown[] }) {
  if (a.isPlatformAdmin) return '/platform'
  if (a.staffMemberships.length) return '/app'
  // Customers (and users who have not joined a salon yet) always land in the customer portal.
  return '/me'
}

const loginSchema = z.object({ email: z.string().email('Email tidak valid'), password: z.string().min(1, 'Kata sandi wajib diisi') })
export function LoginPage() {
  const [sp] = useSearchParams(); const auth = useAuth()
  const [err, setErr] = useState<string | null>(null)
  const f = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) })
  const next = sp.get('next'); const salon = sp.get('salon')
  if (auth.user && !auth.loading) return <Navigate to={next ?? homeFor(auth)} replace />
  return (
    <AuthFrame title="Masuk" desc="Gunakan akun KRISNA SalonOS Anda.">
      <form className="space-y-4" onSubmit={f.handleSubmit(async (v) => {
        setErr(null)
        const { error } = await supabase.auth.signInWithPassword(v)
        if (error) return setErr(toAppError(error).message)
        if (salon) setPendingJoin(salon)
        // The <Navigate> above redirects once the session and memberships are loaded.
      })}>
        {err && <Notice tone="danger">{err}</Notice>}
        <Field label="Email" error={f.formState.errors.email?.message}><Input type="email" autoComplete="email" inputMode="email" {...f.register('email')} /></Field>
        <Field label="Kata sandi" error={f.formState.errors.password?.message}><Input type="password" autoComplete="current-password" {...f.register('password')} /></Field>
        <Button type="submit" className="w-full" loading={f.formState.isSubmitting}>Masuk</Button>
        <div className="flex justify-between text-[13px]"><Link className="text-brand" to="/forgot-password">Lupa kata sandi?</Link><Link className="text-brand" to={`/register${salon ? `?salon=${salon}` : ''}`}>Daftar pelanggan</Link></div>
      </form>
    </AuthFrame>
  )
}

const regSchema = z.object({
  full_name: z.string().trim().min(2, 'Nama lengkap wajib diisi'), phone: z.string().trim().regex(/^(\+?62|0)8\d{7,12}$/, 'Nomor HP tidak valid (contoh 081234567890)'),
  email: z.string().email('Email tidak valid'), password: z.string().min(8, 'Minimal 8 karakter'),
})
export function RegisterPage() {
  const [sp] = useSearchParams(); const salon = sp.get('salon'); const next = sp.get('next'); const auth = useAuth()
  const [err, setErr] = useState<string | null>(null); const [done, setDone] = useState(false)
  const f = useForm<z.infer<typeof regSchema>>({ resolver: zodResolver(regSchema) })
  if (!done && auth.user && !auth.loading) return <Navigate to={next ?? homeFor(auth)} replace />
  if (done) return <AuthFrame title="Periksa email Anda" desc="Kami mengirim tautan konfirmasi. Setelah dikonfirmasi, masuk untuk melanjutkan."><Link to="/login"><Button className="w-full">Ke halaman masuk</Button></Link></AuthFrame>
  return (
    <AuthFrame title="Daftar sebagai pelanggan" desc="Nomor HP dibutuhkan agar salon dapat menghubungi Anda.">
      <form className="space-y-4" onSubmit={f.handleSubmit(async (v) => {
        setErr(null)
        const { data, error } = await supabase.auth.signUp({ email: v.email, password: v.password, options: { data: { full_name: v.full_name, phone: v.phone }, emailRedirectTo: window.location.origin + import.meta.env.BASE_URL } })
        if (error) return setErr(toAppError(error).message)
        if (salon) setPendingJoin(salon)
        // With email confirmation disabled a session exists, so the <Navigate> above takes over.
        if (!data.session) setDone(true)
      })}>
        {err && <Notice tone="danger">{err}</Notice>}
        <Field label="Nama lengkap" error={f.formState.errors.full_name?.message} required><Input autoComplete="name" {...f.register('full_name')} /></Field>
        <Field label="Nomor HP / WhatsApp" error={f.formState.errors.phone?.message} required><Input type="tel" inputMode="tel" autoComplete="tel" placeholder="081234567890" {...f.register('phone')} /></Field>
        <Field label="Email" error={f.formState.errors.email?.message} required><Input type="email" autoComplete="email" {...f.register('email')} /></Field>
        <Field label="Kata sandi" error={f.formState.errors.password?.message} hint="Minimal 8 karakter" required><Input type="password" autoComplete="new-password" {...f.register('password')} /></Field>
        <Button type="submit" className="w-full" loading={f.formState.isSubmitting}>Daftar</Button>
        <p className="text-center text-[13px] text-muted">Sudah punya akun? <Link className="text-brand" to={`/login${salon ? `?salon=${salon}` : ''}`}>Masuk</Link></p>
      </form>
    </AuthFrame>
  )
}

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false); const [err, setErr] = useState<string | null>(null)
  const f = useForm<{ email: string }>({ resolver: zodResolver(z.object({ email: z.string().email('Email tidak valid') })) })
  return (
    <AuthFrame title="Atur ulang kata sandi" desc="Kami akan mengirim tautan pengaturan ulang ke email Anda.">
      {sent ? <Notice tone="ok">Jika email terdaftar, tautan telah dikirim. Periksa kotak masuk Anda.</Notice> : (
        <form className="space-y-4" onSubmit={f.handleSubmit(async ({ email }) => {
          setErr(null)
          const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + import.meta.env.BASE_URL })
          if (error) setErr(toAppError(error).message); else setSent(true)
        })}>
          {err && <Notice tone="danger">{err}</Notice>}
          <Field label="Email" error={f.formState.errors.email?.message}><Input type="email" {...f.register('email')} /></Field>
          <Button type="submit" className="w-full" loading={f.formState.isSubmitting}>Kirim tautan</Button>
          <Link className="block text-center text-[13px] text-brand" to="/login">Kembali masuk</Link>
        </form>)}
    </AuthFrame>
  )
}

const resetSchema = z.object({ password: z.string().min(8, 'Minimal 8 karakter'), confirm: z.string() }).refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Kata sandi tidak sama' })
export function ResetPasswordPage() {
  const nav = useNavigate(); const { user, loading } = useAuth(); const [err, setErr] = useState<string | null>(null)
  const f = useForm<z.infer<typeof resetSchema>>({ resolver: zodResolver(resetSchema) })
  if (!loading && !user) return <AuthFrame title="Tautan tidak valid" desc="Tautan kedaluwarsa atau sudah digunakan. Minta tautan baru."><Link to="/forgot-password"><Button className="w-full">Minta tautan baru</Button></Link></AuthFrame>
  return (
    <AuthFrame title="Buat kata sandi baru">
      <form className="space-y-4" onSubmit={f.handleSubmit(async (v) => {
        const { error } = await supabase.auth.updateUser({ password: v.password })
        if (error) setErr(toAppError(error).message); else nav('/', { replace: true })
      })}>
        {err && <Notice tone="danger">{err}</Notice>}
        <Field label="Kata sandi baru" error={f.formState.errors.password?.message}><Input type="password" autoComplete="new-password" {...f.register('password')} /></Field>
        <Field label="Ulangi kata sandi" error={f.formState.errors.confirm?.message}><Input type="password" autoComplete="new-password" {...f.register('confirm')} /></Field>
        <Button type="submit" className="w-full" loading={f.formState.isSubmitting}>Simpan</Button>
      </form>
    </AuthFrame>
  )
}
