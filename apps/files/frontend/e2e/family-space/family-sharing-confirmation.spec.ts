import { expect, test } from '@playwright/test'

test('Family sharing confirms only the read back access', async ({ page, colorScheme }) => {
  const member = { id: 'example-member', name: 'Example member' }
  const folder = {
    id: 'example-folder',
    name: 'Weekend plans',
    owned: true,
    capabilities: { view: true, edit: true, share: true, delete: false },
  }
  let access: 'view' | 'edit' | undefined
  let reflectWrite = true
  let writes = 0
  await page.route('**/api/apps/files/root', (route) =>
    route.fulfill({ json: { name: 'Shared', writable: false } }),
  )
  await page.route('**/api/apps/files/entries**', (route) =>
    route.fulfill({ json: { entries: [], total: 0, offset: 0, limit: 100 } }),
  )
  await page.route('**/api/apps/files/family/**', (route) => {
    const request = route.request()
    const url = new URL(request.url())
    switch (url.pathname.split('/').at(-1)) {
      case 'folders':
        return route.fulfill({ json: { myFolders: [folder], sharedWithMe: [] } })
      case 'entries':
        return route.fulfill({ json: { entries: [], total: 0, offset: 0, limit: 100 } })
      case 'members':
        return route.fulfill({ json: { members: [member] } })
      case 'grants':
        expect(url.searchParams.get('folder')).toBe(folder.id)
        if (request.method() === 'GET')
          return route.fulfill({
            json: { grants: access ? [{ member: member.id, access, active: true }] : [] },
          })
        writes++
        if (request.method() === 'PUT') {
          const choice = request.postDataJSON()
          expect(choice.member).toBe(member.id)
          if (reflectWrite) access = choice.access
        } else {
          expect(request.method()).toBe('DELETE')
          expect(url.searchParams.get('member')).toBe(member.id)
          if (reflectWrite) access = undefined
        }
        return route.fulfill({ status: 204 })
      default:
        return route.abort()
    }
  })
  await page.goto('/e2e/fixture.html?family=1&theme=' + colorScheme)
  const app = page.locator('usecloud-files-v0-7-0')
  await app.getByRole('button', { name: 'My files', exact: true }).click()
  await app.getByRole('button', { name: folder.name }).click()
  await app.getByRole('button', { name: 'Manage sharing' }).click()
  const sharing = app.getByRole('region', { name: 'Folder sharing' })
  const save = sharing.getByRole('button', { name: 'Save choice' })
  await sharing.getByRole('combobox', { name: 'Existing member' }).selectOption(member.id)
  await save.click()
  await expect(sharing.getByText('View access confirmed for Example member.')).toBeVisible()
  await expect(sharing.getByRole('heading', { name: 'Share this folder' })).toBeFocused()

  await sharing.getByRole('radio', { name: 'Edit' }).click()
  await save.click()
  await expect(sharing.getByText('Edit access confirmed for Example member.')).toBeVisible()

  // The query client's normal visibility refresh reads changed grants without writing.
  const refreshOnReturn = () =>
    page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  access = 'view'
  await refreshOnReturn()
  await expect(sharing.getByText('Can view')).toBeVisible()
  await expect(sharing.getByText('Edit access confirmed for Example member.')).toHaveCount(0)
  access = 'edit'
  await refreshOnReturn()
  await expect(sharing.getByText('Can edit')).toBeVisible()
  await expect(sharing.getByText('Edit access confirmed for Example member.')).toHaveCount(0)
  expect(writes).toBe(2)

  reflectWrite = false
  const remove = async () => {
    await sharing.getByRole('button', { name: 'Remove access for Example member' }).click()
    await sharing.getByRole('button', { name: 'Confirm removal' }).click()
  }
  await remove()
  await expect(sharing.getByRole('alert')).toContainText('Sharing change not confirmed')
  await expect(sharing.getByText('Access removed for Example member.')).toHaveCount(0)
  await sharing.getByRole('button', { name: 'Refresh sharing information' }).click()
  await expect(sharing.getByText('Can edit')).toBeVisible()
  expect(writes).toBe(3)
  reflectWrite = true
  await remove()
  await expect(sharing.getByText('Access removed for Example member.')).toBeVisible()
  expect(writes).toBe(4)
})
