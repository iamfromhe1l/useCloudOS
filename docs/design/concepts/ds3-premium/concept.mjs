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
const button = (i, n, cls = '') =>
  `<button class="button ${cls}" type="button">${icon(i)}${n}</button>`
const small = (i, n) =>
  `<button class="icon-button" type="button" aria-label="${n}">${icon(i)}</button>`
const bar = (screen) =>
  `<header class="bar"><div class="brand">${icon('cloud')}<strong>useCloudOS</strong><span class="divider"></span><span class="bar-app">${screen}</span></div><div class="system"><span class="signal"><i></i> Online</span><span class="bar-date">Fri 11 Dec</span><time>09:41</time><button class="control-trigger" aria-label="Control Center" aria-expanded="false">${icon('tune')}</button></div></header>`
const dock = (screen, clean = false) =>
  `<nav class="dock" aria-label="App launcher">${[['home', 'Home'], ...(clean ? applications.filter((a) => ['Store', 'Settings'].includes(a[1])) : applications)].map(([i, n]) => `<button aria-label="${n}" ${n === screen ? 'aria-current="page"' : ''}>${app(i)}<span class="dock-indicator"></span></button>`).join('')}</nav>`
const control = (clean) =>
  `<aside class="control" aria-label="Control Center" hidden><div class="control-header"><h2>Control Center</h2><button class="icon-button close-control" aria-label="Close Control Center">${icon('close')}</button></div><div class="control-status">${icon('check_circle')}<div><strong>Server responding</strong><small>Last checked just now</small></div></div><div class="control-pair"><section><small>Data space</small><b>30 <small>GB</small></b><span>Available</span></section><section><small>Latest backup</small>${clean ? '<span>Backup not installed</span>' : '<b>09:12</b><span>Today · completed</span>'}</section></div>${clean ? '' : `<div class="notice">${icon('warning')}<span>Recovery not verified</span></div>`}<details><summary>Developer details</summary><p>Technical information is not supplied in this concept.</p></details></aside>`
const home = (clean) =>
  `<main class="desktop"><div class="home-heading"><div class="date">FRIDAY, 11 DECEMBER</div><h1>Your home cloud</h1></div><div class="launcher-grid" aria-label="Applications">${(clean ? applications.filter((a) => ['Store', 'Settings'].includes(a[1])) : applications).map(([i, n]) => `<button class="launcher">${app(i)}<span>${n}</span></button>`).join('')}</div>${clean ? `<section class="onboarding"><div class="onboarding-icon">${icon('add')}</div><div><h2>Make it yours.</h2><p>No optional apps installed.</p>${button('arrow_forward', 'Explore Store', 'primary')}</div></section>` : `<aside class="widgets"><section class="capacity"><header>${icon('hard_drive')}<span>Data space</span></header><div class="big-value">30<span>GB</span></div><p>Available for your data</p></section><section class="last-copy"><header>${icon('backup')}<span>Latest backup</span></header><span class="copy-time">09:12</span><p>Today · 14 files · 26.8 MB</p><span class="warning">${icon('warning')} Recovery not verified</span></section></aside>`}<div class="home-footer"><i></i> Server responding</div></main>`
const rows = [
  ['folder', 'Family', '3 items', '—'],
  ['folder', 'Home &amp; bills', '6 items', '—'],
  ['picture_as_pdf', 'House insurance.pdf', '2.4 MB', 'Yesterday'],
  ['description', 'Weekend plans.txt', '4 KB', '10 Dec'],
  ['image', 'Kitchen photo.jpg', '3.8 MB', '8 Dec'],
]
const windowHeader = (i, n) =>
  `<header class="window-title"><div>${app(i)}<h1>${n}</h1></div><div class="window-actions">${small('more_horiz', 'Window options')}${small('close', 'Close window')}</div></header>`
const files = () =>
  `<main class="window files">${windowHeader('folder', 'Files')}<div class="window-body"><aside class="sidebar"><div class="side-label">LOCATION</div><button class="side-selected">${icon('hard_drive')} Shared storage</button><button>${icon('folder')} Documents</button><div class="side-bottom">${icon('storage')}<span>30 GB available</span></div></aside><section class="file-content"><nav class="crumb" aria-label="Location"><span>Shared storage</span>${icon('chevron_right')}<strong>Documents</strong></nav><div class="content-heading"><div><h2>Documents</h2><p>5 items</p></div><div class="commands">${button('upload', 'Upload', 'primary')}${button('create_new_folder', 'New folder')}${small('search', 'Search files')}</div></div><div class="file-table"><div class="table-head"><span>Name</span><span>Size</span><span>Modified</span><span></span></div>${rows.map(([i, n, s, d]) => `<div class="file-row"><button class="file-name"><span class="file-type ${i}">${icon(i)}</span><span>${n}<small>${s}${d === '—' ? '' : ' · ' + d}</small></span></button><span class="file-size">${s}</span><span class="file-date">${d}</span>${small('more_horiz', 'Actions for ' + n)}</div>`).join('')}</div><footer class="file-footer">Shared storage <span>30 GB available</span></footer></section></div></main>`
const backup = () =>
  `<main class="window backup">${windowHeader('backup', 'Backup')}<div class="window-body"><aside class="sidebar"><div class="side-label">HOUSEHOLD PLAN</div>${[
    ['backup', 'Overview'],
    ['history', 'Activity'],
    ['folder_open', 'Restore'],
    ['settings', 'Settings'],
  ]
    .map(
      ([i, n], x) =>
        `<button class="${x === 0 ? 'side-selected' : ''}">${icon(i)} ${n}</button>`,
    )
    .join(
      '',
    )}</aside><section class="backup-content"><div class="content-heading"><div><h2>Backup overview</h2><p>Household plan</p></div>${button('backup', 'Back up now', 'primary')}</div><div class="backup-grid"><section class="backup-hero"><span class="complete">${icon('check_circle')} Completed</span><div class="hero-clock">09:12 <small>Today</small></div><div class="backup-stats"><span><strong>14</strong> files</span><span><strong>26.8</strong> MB</span></div><p>Documents → Backup storage</p></section><section class="verify"><span class="warning-mark">${icon('warning')}</span><h3>Recovery not verified</h3><p>A completed copy alone does not confirm that your files can be restored.</p>${button('arrow_forward', 'Review recovery')}</section></div><section class="activity"><h3>Recent activity</h3><div>${icon('check_circle')}<strong>Backup completed</strong><span>Today, 09:12</span><span>14 files · 26.8 MB</span></div><div>${icon('check_circle')}<strong>Backup completed</strong><span>Yesterday, 09:12</span><span>12 files · 24.1 MB</span></div></section></section></div></main>`
const css = fs.readFileSync(new URL('./premium.css', import.meta.url), 'utf8')
const font = fs
  .readFileSync(path.join(fonts, 'roboto-flex-latin-wght-normal.woff2'))
  .toString('base64')
for (const [name, theme, screen, body] of [
  ['home-configured', 'moss', 'Home', home(false)],
  ['home-control', 'moss', 'Home', home(false)],
  ['files-desktop', 'moss', 'Files', files()],
  ['home-clean', 'moss', 'Home', home(true)],
  ['files-compact', 'moss', 'Files', files()],
  ['backup-dark', 'dark', 'Backup', backup()],
]) {
  fs.writeFileSync(
    path.join(target, name + '.html'),
    `<!doctype html><html lang="en" data-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Premium Tonal OS — ${screen}</title><style>@font-face{font-family:Roboto Flex;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:100 1000}:root{${palettes[theme]}}${css}</style></head><body>${bar(screen)}${body}${dock(screen, name === 'home-clean')}${control(name === 'home-clean')}<script>const trigger=document.querySelector('.control-trigger'),panel=document.querySelector('.control');function set(open){panel.hidden=!open;trigger.setAttribute('aria-expanded',String(open));if(open)panel.querySelector('.close-control').focus();else trigger.focus()}trigger.addEventListener('click',()=>set(panel.hidden));panel.querySelector('.close-control').addEventListener('click',()=>set(false));document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden)set(false)})</script></body></html>`,
  )
}
console.log(target)
