import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { GAME_ID as CROSSWIRED, GAME_SLUG as WIREWISE } from '../apps/crosswired/public/config.mjs'
import { publicCalendar } from '../apps/crosswired/scripts/publication.mjs'
import { publicCalendar as cropCalendar } from '../apps/cropweave/scripts/publication.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const build = ['--prefix', 'apps/unruled', 'run', 'build']
if (process.argv.includes('--analytics')) build.push('--', '--analytics')
execFileSync('npm', build, { cwd: root, stdio: 'inherit' })

const output = join(root, 'dist')
const staging = await mkdtemp(join(root, '.daily-den-build-'))
try {
  await cp(join(root, 'apps/home'), staging, { recursive: true })
  await cp(join(root, 'apps/unruled/dist'), join(staging, 'unruled'), { recursive: true })
  const crosswired = join(root, 'apps', CROSSWIRED)
  const archive = JSON.parse(await readFile(join(crosswired, 'content/calendar.json'), 'utf8'))
  const through = (await readFile(join(crosswired, 'content/published-through.txt'), 'utf8')).trim()
  if (!archive.calendar.some(day => day.date === through)) throw new Error('Invalid WireWise release date')
  await cp(join(crosswired, 'public'), join(staging, WIREWISE), { recursive: true })
  await writeFile(join(staging, WIREWISE, 'calendar.json'), JSON.stringify(publicCalendar(archive, through)) + '\n')
  const crop = join(root, 'apps/cropweave')
  const cropArchive = JSON.parse(await readFile(join(crop, 'content/archive.json'), 'utf8'))
  const cropOutput = join(staging, 'cropweave')
  await cp(join(crop, 'public'), cropOutput, { recursive: true })
  await writeFile(join(cropOutput, 'calendar.json'), JSON.stringify(cropCalendar(cropArchive)) + '\n')
  if (process.argv.includes('--cropweave-analytics')) {
    const cropIndex = join(cropOutput, 'index.html')
    const html = await readFile(cropIndex, 'utf8')
    await writeFile(cropIndex, html.replace('</head>', '  <meta name="cropweave-analytics" content="./api/events">\n</head>'))
  }
  const shell = join(root, 'packages/shell')
  const footer = (await readFile(join(shell, 'footer.html'), 'utf8')).trimEnd().replace(/^/gm, '  ')
  const assets = join(staging, 'assets')
  await mkdir(assets, { recursive: true })
  await cp(join(shell, 'footer.css'), join(assets, 'daily-den-footer.css'))
  await cp(join(root, 'packages/game/daily.mjs'), join(assets, 'game-daily.mjs'))
  await cp(join(root, 'packages/game/analytics.mjs'), join(assets, 'game-analytics.mjs'))
  const footerPages = {
    'index.html': 'Daily Den feedback',
    'privacy.html': 'Daily Den privacy question',
    'about.html': 'Daily Den feedback',
    'unruled/index.html': 'Unruled feedback',
    'unruled/privacy.html': 'Unruled feedback',
    [`${WIREWISE}/index.html`]: 'WireWise feedback',
    'cropweave/index.html': 'CropWeave feedback',
  }
  const slot = /^  <!-- site-footer:start -->[\s\S]*?<!-- site-footer:end -->/m
  for (const [page, subject] of Object.entries(footerPages)) {
    const path = join(staging, page)
    const html = await readFile(path, 'utf8')
    if (!slot.test(html)) throw new Error(`Missing site footer slot in ${page}`)
    const footerHtml = footer.replace('__FEEDBACK_SUBJECT__', encodeURIComponent(subject))
    await writeFile(path, html
      .replace('</head>', '  <link rel="stylesheet" href="/assets/daily-den-footer.css">\n</head>')
      .replace(slot, footerHtml))
  }

  // Browsers may keep scripts and styles for hours. Give their addresses a version
  // that changes with their contents, so a page never mixes old and new files.
  const code = (await readdir(staging, { recursive: true }))
    .filter(path => /\.(html|mjs|css)$/.test(path) && !path.startsWith('fernwater')).sort()
  const hash = createHash('sha256')
  for (const path of code) if (!path.endsWith('.html')) hash.update(path).update(await readFile(join(staging, path)))
  const version = hash.digest('hex').slice(0, 10)
  const reference = /(\b(?:from|import)\s*\(?\s*|\b(?:src|href)=)(["'])((?!https?:)[^"'?\s]+\.(?:mjs|css))\2/g
  for (const path of code) {
    const file = join(staging, path)
    const text = (await readFile(file, 'utf8')).replace(reference, `$1$2$3?v=${version}$2`)
    if (/["'][^"'?\s]+\.mjs["']/.test(text)) throw new Error('Unversioned script in ' + path)
    await writeFile(file, text)
  }

  // Cloudflare Pages reads _headers only at the upload root.
  const gameHeaders = join(staging, 'unruled', '_headers')
  const headers = await readFile(gameHeaders, 'utf8')
  await writeFile(join(staging, '_headers'), headers.replace(/^\//gm, '/unruled/')
    + `/${WIREWISE}/calendar.json\n  Cache-Control: no-cache\n`
    + '/fernwater/*\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-cache\n'
    + '/downloads/lineup/*\n  Content-Disposition: attachment\n  X-Robots-Tag: noindex\n'
    + '/cropweave/calendar.json\n  Cache-Control: no-cache\n')
  await rm(gameHeaders)
  await rm(output, { recursive: true, force: true })
  await rename(staging, output)
  console.log('Built Daily Den, Unruled, WireWise, and CropWeave in dist/.')
} finally {
  await rm(staging, { recursive: true, force: true })
}
