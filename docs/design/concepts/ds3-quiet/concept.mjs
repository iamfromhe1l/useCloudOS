// Offline visual hypothesis. Uses the project's installed Material utilities,
// Symbols assets and Roboto Flex. No production routes, fetches or app APIs.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
const deps = process.env.DS3_DEPS || path.resolve('node_modules')
const fonts =
  process.env.DS3_FONTS ||
  path.resolve(
    'core/frontend/node_modules/@fontsource-variable/roboto-flex/files',
  )
const target = path.resolve(process.argv[2] || '/tmp/usecloud-ds3')
fs.mkdirSync(target, { recursive: true })
const bundled = path.join(target, 'material-colors.mjs')
execFileSync(
  path.join(deps, '.bin/esbuild'),
  [
    path.join(deps, '@material/material-color-utilities/index.js'),
    '--bundle',
    '--platform=node',
    '--format=esm',
    '--outfile=' + bundled,
  ],
  { stdio: 'inherit' },
)
const m = await import(pathToFileURL(bundled))
const icons = [
  'home',
  'settings',
  'storefront',
  'folder',
  'backup',
  'apps',
  'arrow_forward',
  'arrow_back',
  'more_horiz',
  'search',
  'upload',
  'create_new_folder',
  'description',
  'picture_as_pdf',
  'image',
  'check_circle',
  'warning',
  'cloud',
  'tune',
  'history',
  'close',
  'chevron_right',
  'folder_open',
  'check',
  'hard_drive',
  'keyboard_arrow_down',
  'shield',
  'verified',
  'add',
  'schedule',
  'list',
  'sort',
  'download',
  'photo_library',
  'article',
  'storage',
  'calendar_month',
  'info',
]
const svg = Object.fromEntries(
  icons.map((i) => [
    i,
    fs
      .readFileSync(
        path.join(deps, '@material-symbols/svg-400/rounded', i + '.svg'),
        'utf8',
      )
      .replace(/<svg /, '<svg aria-hidden="true" ')
      .replace(/fill="[^"]*"/g, 'fill="currentColor"'),
  ]),
)
const icon = (n, cls = '') => `<span class="ico ${cls}">${svg[n]}</span>`
const app = (n, cls = '') =>
  `<span class="app-icon ${n} ${cls}">${icon(n)}</span>`
const token = (n) => n.replace(/[A-Z]/g, (v) => '-' + v.toLowerCase())
const roles = [
  'primary',
  'onPrimary',
  'primaryContainer',
  'onPrimaryContainer',
  'secondary',
  'onSecondary',
  'secondaryContainer',
  'onSecondaryContainer',
  'tertiary',
  'onTertiary',
  'tertiaryContainer',
  'onTertiaryContainer',
  'surface',
  'onSurface',
  'onSurfaceVariant',
  'surfaceContainerLowest',
  'surfaceContainerLow',
  'surfaceContainer',
  'surfaceContainerHigh',
  'surfaceContainerHighest',
  'outline',
  'outlineVariant',
  'error',
  'errorContainer',
  'onErrorContainer',
]
const palettes = Object.fromEntries(
  [
    ['moss', '#a7c957', false],
    ['lavender', '#ab93e8', false],
    ['dark', '#a7c957', true],
  ].map(([name, seed, dark]) => {
    const s = new m.SchemeTonalSpot(m.Hct.fromInt(m.argbFromHex(seed)), dark, 0)
    return [
      name,
      roles.map((r) => `--${token(r)}:${m.hexFromArgb(s[r])}`).join(';'),
    ]
  }),
)
const applications = [
  ['folder', 'Files'],
  ['backup', 'Backup'],
  ['storefront', 'Store'],
  ['settings', 'Settings'],
  ['apps', 'Containers'],
]
const small = (i, n) =>
  `<button class="icon-button" aria-label="${n}">${icon(i)}</button>`
const bar = () =>
  `<header class="bar"><div class="bar-home">${icon('cloud')}<span>My home</span></div><time>Fri 11 Dec · 09:41</time><button class="status" aria-label="System status: server responding">${icon('check_circle')}<span>Online</span>${icon('tune')}</button></header>`
const dock = (current) =>
  `<nav class="dock" aria-label="App launcher">${[['home', 'Home'], ...applications].map(([i, n]) => `<button aria-label="${n}" ${current === n ? 'aria-current="page"' : ''}>${icon(i)}<span>${n}</span></button>`).join('')}</nav>`
const home = () =>
  `<main class="home"><div class="greeting"><p>Friday, 11 December</p><h1>Welcome home.</h1></div><section class="launchers" aria-label="Your apps">${applications.map(([i, n]) => `<button class="launcher ${i}">${app(i)}<span>${n}</span></button>`).join('')}</section><section class="summary" aria-label="Home status"><div>${icon('hard_drive')}<span><strong>30 GB</strong> free</span></div><span class="separator"></span><div>${icon('backup')}<span>Last backup <strong>Today, 09:12</strong></span></div><span class="separator"></span><div class="warn">${icon('warning')}<span>Recovery not verified</span></div></section></main>`
const rows = [
  ['folder', 'Family', '3 items', '—'],
  ['folder', 'Home &amp; bills', '6 items', '—'],
  ['picture_as_pdf', 'House insurance.pdf', '2.4 MB', 'Yesterday'],
  ['description', 'Weekend plans.txt', '4 KB', '10 Dec'],
  ['image', 'Kitchen photo.jpg', '3.8 MB', '8 Dec'],
]
const files = () =>
  `<main class="window"><header class="window-bar"><div>${icon('folder')}<h1>Files</h1></div><div>${small('more_horiz', 'Window options')}${small('close', 'Close Files')}</div></header><div class="window-body"><nav class="places" aria-label="Locations"><span class="caption">Places</span><button>${icon('hard_drive')} Shared storage</button><button aria-current="page">${icon('folder_open')} Documents</button><div class="disk">${icon('storage')}<div><strong>30 GB</strong><small>available</small></div></div></nav><section class="content"><div class="toolbar"><div class="crumb">${icon('arrow_back')}<span>Shared storage</span>${icon('chevron_right')}<strong>Documents</strong></div><div class="commands"><button class="primary">${icon('upload')} Upload</button><button>${icon('create_new_folder')} New folder</button>${small('search', 'Search files')}</div></div><div class="folder-title"><h2>Documents</h2><span>5 items</span></div><div class="file-table"><div class="columns"><span>Name</span><span>Size</span><span>Modified</span><span></span></div>${rows.map(([i, n, s, d]) => `<div class="row"><button class="file-name"><span class="file-type ${i}">${icon(i)}</span>${n}</button><span>${s}</span><span>${d}</span>${small('more_horiz', 'Actions for ' + n)}</div>`).join('')}</div><footer>5 items <span>Shared storage</span></footer></section></div></main>`
const css = fs.readFileSync(new URL('./quiet.css', import.meta.url), 'utf8')
const font = fs
  .readFileSync(path.join(fonts, 'roboto-flex-latin-wght-normal.woff2'))
  .toString('base64')
for (const [name, screen, body] of [
  ['home-desktop', 'Home', home()],
  ['files-desktop', 'Files', files()],
  ['home-compact', 'Home', home()],
]) {
  fs.writeFileSync(
    path.join(target, name + '.html'),
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Quiet premium OS · ${screen}</title><style>@font-face{font-family:Roboto Flex;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:100 1000;font-display:swap}:root{${palettes.moss}}${css}</style></head><body>${bar()}${body}${dock(screen)}</body></html>`,
  )
}
