import { forwardRef, type ReactNode } from 'react'
import { motion, type HTMLMotionProps } from 'motion/react'
import { Link, type LinkProps } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/cn'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline'
type Size = 'sm' | 'md' | 'lg' | 'icon'
export const btnClass = (variant: Variant = 'primary', size: Size = 'md', extra?: string) => cn(
  'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-colors disabled:pointer-events-none disabled:opacity-50',
  size === 'sm' && 'h-8 px-3 text-[13px]', size === 'md' && 'h-10 px-4 text-sm', size === 'lg' && 'h-12 px-6 text-base', size === 'icon' && 'size-9 p-0',
  variant === 'primary' && 'bg-brand text-brandfg hover:brightness-110',
  variant === 'secondary' && 'bg-surface2 text-ink hover:bg-line',
  variant === 'outline' && 'border border-line2 bg-surface text-ink hover:bg-surface2',
  variant === 'ghost' && 'text-muted hover:bg-surface2 hover:text-ink',
  variant === 'danger' && 'bg-danger text-white hover:brightness-110', extra)

type Props = Omit<HTMLMotionProps<'button'>, 'children'> & { variant?: Variant; size?: Size; loading?: boolean; children?: ReactNode }
export const Button = forwardRef<HTMLButtonElement, Props>(function Button({ variant, size, loading, className, children, disabled, type = 'button', ...rest }, ref) {
  return (
    <motion.button ref={ref} type={type} whileTap={{ scale: 0.97 }} transition={{ duration: 0.08 }} disabled={disabled || loading} className={btnClass(variant, size, className)} {...rest}>
      {loading && <Loader2 className="size-4 animate-spin" />}{children}
    </motion.button>
  )
})
export function LinkButton({ variant, size, className, ...rest }: LinkProps & { variant?: Variant; size?: Size }) {
  return <Link className={btnClass(variant, size, className)} {...rest} />
}
