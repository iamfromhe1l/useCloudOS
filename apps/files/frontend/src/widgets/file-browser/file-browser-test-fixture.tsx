import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { HostContext } from '@usecloud/app-sdk'
import { AppContextProvider } from '@usecloud/app-sdk/react'
import { vi } from 'vitest'

import { FileBrowser } from './FileBrowser'

export function view(
  permissions: string[] = ['storage.shared.read', 'storage.shared.write'],
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  const host: HostContext = {
    version: 1,
    applicationId: 'files',
    route: '/',
    permissions,
    theme: { mode: 'dark' },
    styles: [],
    navigation: { open: vi.fn(), setRoute: vi.fn() },
    notifications: { push: vi.fn() },
    events: { subscribe: () => () => {} },
  }
  return render(
    <QueryClientProvider client={client}>
      <AppContextProvider context={host}>
        <FileBrowser portal={document.body} />
      </AppContextProvider>
    </QueryClientProvider>,
  )
}
