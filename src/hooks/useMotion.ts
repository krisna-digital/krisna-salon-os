import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import gsap from 'gsap'
import Lenis from 'lenis'

export const prefersReducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** Fade/slide the page content in whenever `key` changes. GSAP context is reverted on unmount. */
export function usePageTransition(ref: RefObject<HTMLElement | null>, key: string) {
  useLayoutEffect(() => {
    if (!ref.current || prefersReducedMotion()) return
    const ctx = gsap.context(() => { gsap.fromTo(ref.current, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.28, ease: 'power2.out', clearProps: 'transform,opacity' }) }, ref)
    return () => ctx.revert()
  }, [ref, key])
}

/** Staggered entrance for direct children matching `selector` (cards, stats, rows). Opacity only → no layout shift. */
export function useReveal(deps: unknown[] = [], selector = '[data-reveal]') {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!ref.current || prefersReducedMotion()) return
    const ctx = gsap.context(() => {
      const els = ref.current!.querySelectorAll(selector)
      if (els.length) gsap.fromTo(els, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.4, stagger: 0.04, ease: 'power2.out', clearProps: 'transform,opacity' })
    }, ref)
    return () => ctx.revert()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return ref
}

/** Scroll-triggered reveal using IntersectionObserver (public pages). */
export function useSectionReveal() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const root = ref.current
    if (!root || prefersReducedMotion() || typeof IntersectionObserver === 'undefined') return
    const els = Array.from(root.querySelectorAll<HTMLElement>('[data-section]'))
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { gsap.fromTo(e.target, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out', clearProps: 'transform,opacity' }); io.unobserve(e.target) }
    }, { threshold: 0.08 })
    els.forEach((el) => { el.style.opacity = '0'; io.observe(el) })
    return () => { io.disconnect(); els.forEach((el) => { el.style.opacity = '' }) }
  }, [])
  return ref
}

/** Smooth scrolling for public/marketing-style pages only. Never enabled in the dashboard or on coarse-pointer devices. */
export function useLenis(enabled = true) {
  useEffect(() => {
    if (!enabled || prefersReducedMotion() || (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches)) return
    const lenis = new Lenis({ duration: 1.05, smoothWheel: true })
    let raf = 0
    const loop = (t: number) => { lenis.raf(t); raf = requestAnimationFrame(loop) }
    raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); lenis.destroy() }
  }, [enabled])
}
