// GitHub Pages SPA fallback: copy index.html to 404.html (HashRouter is used, this is a safety net).
import { copyFileSync, existsSync, writeFileSync } from 'node:fs'
if (existsSync('dist/index.html')) {
  copyFileSync('dist/index.html', 'dist/404.html')
  writeFileSync('dist/.nojekyll', '')
  console.log('postbuild: 404.html + .nojekyll written')
}
