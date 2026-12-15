/** Reload the app bypassing the CDN/HTML cache (GitHub Pages caches index.html for a few minutes). */
export function reloadFresh(): void {
  const url = new URL(window.location.href)
  url.searchParams.set('v', String(Date.now()))
  window.location.replace(url.toString())
}
