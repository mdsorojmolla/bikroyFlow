// Plain static server that behaves like GitHub Pages under /bikroyFlow/.
import http from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }
http.createServer((q, r) => {
  let p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^\/bikroyFlow/, '') || '/'
  let f = join('dist', p); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html')
  const ok = existsSync(f); r.writeHead(ok ? 200 : 404, { 'content-type': T[extname(ok ? f : '.html')] ?? 'application/octet-stream' }); r.end(readFileSync(ok ? f : 'dist/404.html'))
}).listen(4173, () => console.log('http://localhost:4173/bikroyFlow/'))
