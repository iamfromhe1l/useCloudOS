// Only local concept overlays. No action commits a real change.
const messages = {
  store: [
    'Choose an app',
    'Preview only — nothing is installed.',
    [
      ['Files', 'Keep your household documents together.'],
      ['Backup', 'Keep a separate copy of important files.'],
    ],
  ],
  details: [
    'Your cloud',
    'Synthetic device-information summary. Data capacity has not been reported.',
  ],
  controls: ['Control center', 'Concept preview. Device responding; no settings are changed.'],
  filemenu: [
    'File actions',
    'File actions · concept preview only.',
    [
      ['Open', 'View the selected item'],
      ['Download', 'Save a copy'],
      ['Rename', 'Change its name'],
    ],
  ],
  recovery: [
    'Recovery check',
    'Not verified yet. A created backup does not confirm successful recovery. This concept does not restore data.',
    [
      ['Choose a backup', 'Today at 09:12 AM'],
      ['Choose a file', 'Preview a separate recovery copy'],
    ],
  ],
  upload: ['Add files', 'Concept preview only. No file is selected or uploaded.'],
  newfolder: ['New folder', 'Concept preview only. No folder is created.'],
  search: ['Search documents', 'Concept preview only.'],
  sort: ['Sort documents', 'Concept preview only.'],
  open: ['Open document', 'Concept preview only.'],
  parent: ['Shared storage', 'Concept preview of the parent folder.'],
  'back-up': ['Back up now', 'Concept preview only. No backup is started.'],
  activity: ['Recent activity', 'Two fictional completed copies; recovery remains unverified.'],
  plan: ['Backup plan', 'Household plan · synthetic fixture.'],
  settings: ['Settings', 'Concept navigation only.'],
  files: ['Files', 'Concept navigation only.'],
  backup: ['Backup', 'Concept navigation only.'],
  more: ['Other destinations', 'Concept navigation only.'],
  home: ['Home', 'Concept navigation only.'],
  overview: ['Overview', 'The latest confirmed backup is shown separately from recovery.'],
}
const dialog = document.querySelector('#concept-dialog')
document.addEventListener('click', (e) => {
  const button = e.target.closest('button[data-action]')
  if (!button) return
  const action = button.dataset.action
  const [title, detail, items = []] = messages[action] || ['Concept', 'Preview only.']
  const content = document.querySelector('#dialog-content')
  content.replaceChildren()
  const h = document.createElement('h2')
  h.id = 'dialog-title'
  h.textContent =
    action === 'filemenu'
      ? button.getAttribute('aria-label').replace(/^Actions for /, '')
      : button.dataset.name || title
  content.append(h)
  const p = document.createElement('p')
  p.textContent = detail
  content.append(p)
  for (const [name, description] of items) {
    const row = document.createElement('section'),
      group = document.createElement('div'),
      heading = document.createElement('strong'),
      sub = document.createElement('span')
    heading.textContent = name
    sub.textContent = description
    group.append(heading, sub)
    row.append(group)
    content.append(row)
  }
  dialog.showModal()
})
document.querySelector('#dialog-close').addEventListener('click', () => dialog.close())
