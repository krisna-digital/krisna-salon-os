export function KrisnaMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" style={{ fill: 'var(--brand)' }} />
      <path d="M10 8v16M10 16l9-8M10 16l9 8" stroke="var(--brand-fg)" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
  )
}
