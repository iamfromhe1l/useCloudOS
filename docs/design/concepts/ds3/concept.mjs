// Offline visual hypothesis. Uses the project's installed Material utilities,
// Symbols assets and Roboto Flex. No production routes, fetches or app APIs.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
const deps = process.env.DS3_DEPS || path.resolve('node_modules')
const fonts =
  process.env.DS3_FONTS ||
  path.resolve('core/frontend/node_modules/@fontsource-variable/roboto-flex/files')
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
      .readFileSync(path.join(deps, '@material-symbols/svg-400/rounded', i + '.svg'), 'utf8')
      .replace(/<svg /, '<svg aria-hidden="true" ')
      .replace(/fill="[^"]*"/g, 'fill="currentColor"'),
  ]),
)
const icon = (n, cls = '') => `<span class="ico ${cls}">${svg[n]}</span>`
const app = (n, cls = '') => `<span class="app-icon ${n} ${cls}">${icon(n)}</span>`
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
    return [name, roles.map((r) => `--${token(r)}:${m.hexFromArgb(s[r])}`).join(';')]
  }),
)
const btn = (i, label, cls = '', action = '') =>
  `<button class="button ${cls}" ${action ? 'data-action="' + action + '"' : ''}>${icon(i)}<span>${label}</span></button>`
const ib = (i, label, action = '') =>
  `<button class="icon-button" aria-label="${label}" ${action ? 'data-action="' + action + '"' : ''}>${icon(i)}</button>`
const dock = (active, withApps = false) =>
  `<nav class="dock" aria-label="Concept navigation">${[
    ['home', 'Home'],
    ['settings', 'Settings'],
    ['storefront', 'Store'],
    ...(withApps
      ? [
          ['folder', 'Files'],
          ['backup', 'Backup'],
        ]
      : []),
  ]
    .map(
      ([i, n]) =>
        `<button class="dock-item ${i === active ? 'current' : ''}" ${i === active ? 'aria-current="page"' : ''} data-action="${i === 'storefront' ? 'store' : i === 'home' ? 'home' : i === 'folder' ? 'files' : i === 'backup' ? 'backup' : 'settings'}">${app(i)}<span>${n}</span></button>`,
    )
    .join(
      '',
    )}<span class="dock-separator"></span>${ib('more_horiz', 'More destinations', 'more')}</nav>`
const bar = (name, compact = false) =>
  `<header class="system-bar"><div class="leftbar">${app('apps', 'brand')}${compact ? '' : `<strong>${name}</strong><span class="bar-divider"></span><span class="device-name">My home cloud</span>`}</div><div class="rightbar"><span class="bar-status">${icon('check_circle')} Online</span><span class="clock">09:41 <span>FRI 11 DEC</span></span>${ib('tune', 'Concept control center', 'controls')}</div></header>`
const home = (theme) =>
  `<div class="desktop home-screen">${bar('Home')}<main class="home-main"><section class="workspace-title"><span class="eyebrow">YOUR SPACE</span><h1>Home</h1><p>No optional apps installed.</p></section><section class="launchers" aria-label="Your apps"><button class="launcher" data-action="settings">${app('settings')}<span>Settings</span></button><button class="launcher" data-action="store">${app('storefront')}<span>Store</span></button></section><section class="welcome"><div class="welcome-content"><span class="eyebrow">GET STARTED</span><h2>Choose your<br>first app.</h2><p>Start with what matters to you. Add files, backups and more whenever you need them.</p>${btn('arrow_forward', 'Explore Store', 'primary', 'store')}</div><div class="welcome-art" aria-hidden="true"><span class="art-orbit"></span><span class="art-tile art-one">${icon('folder')}</span><span class="art-tile art-two">${icon('backup')}</span><span class="art-tile art-three">${icon('add')}</span></div></section><aside class="home-status" aria-label="Your cloud status"><div class="status-heading"><span class="status-signal">${icon('check')}</span><div><strong>Server responding</strong><span>Last checked just now</span></div></div><div class="status-line"></div><div class="status-heading storage-status">${icon('hard_drive')}<div><strong>Data space</strong><span>Not reported yet</span></div></div><button class="text-button" data-action="details">Technical details ${icon('chevron_right')}</button></aside></main>${dock('home')}</div>`
const files = () =>
  `<div class="desktop files-screen">${bar('Files', true)}<main class="mobile-window"><header class="mobile-heading"><div>${app('folder')}<h1>Files</h1></div>${ib('close', 'Close Files', 'home')}</header><div class="file-body"><div class="breadcrumb"><button data-action="parent">${icon('arrow_back')} Shared storage</button>${icon('chevron_right')}<span>Documents</span></div><div class="folder-heading"><div><h2>Documents</h2><p>5 items</p></div><span class="folder-emblem">${icon('folder_open')}</span></div><div class="file-actions">${btn('upload', 'Upload', 'primary', 'upload')}${btn('create_new_folder', 'New folder', 'secondary', 'newfolder')}${ib('search', 'Search files', 'search')}</div><section class="file-list"><header><strong>Name</strong><button data-action="sort">${icon('sort')} Sort</button></header>${[
    ['folder', 'Family', '3 items', ''],
    ['folder', 'Home & bills', '6 items', ''],
    ['picture_as_pdf', 'House insurance.pdf', '2.4 MB', 'Yesterday'],
    ['description', 'Weekend plans.txt', '4 KB', '10 Dec'],
    ['image', 'Kitchen photo.jpg', '3.8 MB', '8 Dec'],
  ]
    .map(
      ([i, n, meta, date], x) =>
        `<article class="file-row"><button class="file-open" data-action="open" data-name="${n}"><span class="file-type ${i}">${icon(i)}</span><span class="file-text"><strong>${n}</strong><small>${meta}${date ? ' · ' + date : ''}</small></span></button>${ib('more_horiz', 'Actions for ' + n, 'filemenu')}</article>`,
    )
    .join(
      '',
    )}</section><div class="storage-footer">${icon('storage')}<span>30 GB available</span><span>Shared storage</span></div></div></main>${dock('folder', true)}</div>`
const backup = () =>
  `<div class="desktop backup-screen">${bar('Backup')}<main class="backup-window"><header class="window-heading"><div>${app('backup')}<h1>Backup</h1><span class="window-subtitle">Household plan</span></div>${ib('close', 'Close Backup', 'home')}</header><div class="backup-nav"><nav aria-label="Backup sections"><button class="selected" data-action="overview">Overview</button><button data-action="recovery">Restore</button><button data-action="activity">Activity</button><button data-action="settings">Settings</button></nav>${btn('keyboard_arrow_down', 'Household plan', 'quiet', 'plan')}</div><div class="backup-content"><section class="backup-title"><span class="eyebrow">HOUSEHOLD PLAN</span><h2>Your last backup</h2><p>One confirmed copy, separate from recovery verification.</p></section><div class="backup-layout"><section class="copy-panel"><span class="copy-badge">${icon('check_circle')} Completed</span><div class="copy-data"><strong>Today</strong><span>09:12 AM</span><p>14 files · 26.8 MB</p></div><div class="copy-art" aria-hidden="true"><span class="copy-sheet back"></span><span class="copy-sheet front">${icon('check')}</span></div><div class="copy-bottom">${btn('backup', 'Back up now', 'primary', 'back-up')}<span>Source: Documents<br>Destination: Backup storage</span></div></section><section class="restore-panel"><div class="restore-title"><span class="warning-symbol">${icon('warning')}</span><span class="eyebrow">RECOVERY CHECK</span></div><h3>Not verified yet</h3><p>A completed copy does not prove that a file can be restored. Run a recovery check before relying on it.</p>${btn('arrow_forward', 'Review recovery', 'secondary', 'recovery')}</section></div><section class="backup-activity"><div><h3>Recent activity</h3><button class="text-button" data-action="activity">View activity ${icon('arrow_forward')}</button></div><article><span class="activity-dot">${icon('check')}</span><div><strong>Backup completed</strong><small>Today, 09:12 AM</small></div><span>14 files</span><span>26.8 MB</span></article><article><span class="activity-dot">${icon('check')}</span><div><strong>Backup completed</strong><small>Yesterday, 09:12 AM</small></div><span>12 files</span><span>24.1 MB</span></article></section></div></main>${dock('backup', true)}</div>`
const css = fs.readFileSync(new URL('./concept.css', import.meta.url), 'utf8')
const runtime = fs.readFileSync(new URL('./interaction.js', import.meta.url), 'utf8')
const font = fs
  .readFileSync(path.join(fonts, 'roboto-flex-latin-wght-normal.woff2'))
  .toString('base64')
for (const [name, theme, body] of [
  ['home-moss', 'moss', home('moss')],
  ['home-lavender', 'lavender', home('lavender')],
  ['files-compact', 'moss', files()],
  ['backup-dark', 'dark', backup()],
]) {
  fs.writeFileSync(
    path.join(target, name + '.html'),
    `<!doctype html><html lang="en" data-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>useCloudOS – ${name} concept</title><style>@font-face{font-family:Roboto Flex;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:100 1000;font-display:swap}:root{${palettes[theme]}}${css}</style></head><body>${body}<dialog id="concept-dialog" aria-labelledby="dialog-title"><div id="dialog-content"></div><button class="button primary" id="dialog-close">Done</button></dialog><script>${runtime}</script></body></html>`,
  )
}
console.log(target)
