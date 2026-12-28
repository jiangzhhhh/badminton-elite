import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const read = (file) => readFileSync(file, 'utf8')
const result = await build({
  entryPoints: ['src/app.js'],
  bundle: true,
  minify: true,
  write: false,
  target: ['es2021', 'safari16'],
  loader: { '.webp': 'dataurl', '.woff2': 'dataurl' },
})
const license = read('node_modules/three/LICENSE').replace(/^/gm, '// ')
const html = read('src/page.html')
  .replace('/*STYLE*/', () => read('src/style.css'))
  .replace('/*GAME*/', () => license + '\n' + result.outputFiles[0].text)
mkdirSync('docs', { recursive: true })
writeFileSync('docs/index.html', html)
