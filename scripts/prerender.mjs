// Writes a real index.html for every route so no direct link returns a 404.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
const routes = JSON.parse(readFileSync('src/routes.json', 'utf8'))
const html = readFileSync('dist/index.html', 'utf8')
for (const [route, title] of Object.entries(routes)) {
  const page = html.replace(/<title>.*?<\/title>/, `<title>${route === '/' ? 'BikroyFlow: from message to order' : title + ' | BikroyFlow'}</title>`)
  mkdirSync(`dist${route}`, { recursive: true })
  writeFileSync(`dist${route === '/' ? '' : route}/index.html`, page)
}
writeFileSync('dist/404.html', html)
writeFileSync('dist/.nojekyll', '')
console.log(`Wrote ${Object.keys(routes).length} route pages`)
