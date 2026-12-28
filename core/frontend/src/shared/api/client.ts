const apiBaseURL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBaseURL}${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...init?.headers,
    },
  })

  if (!response.ok) {
    let body: { error?: { message?: unknown; code?: unknown } } | null = null
    try {
      body = await response.json()
    } catch {
      // Keep a stable public error when an intermediary returns non-JSON.
    }
    throw new ApiError(
      typeof body?.error?.message === 'string'
        ? body.error.message
        : `Request failed with status ${response.status}`,
      response.status,
      typeof body?.error?.code === 'string' ? body.error.code : 'REQUEST_FAILED',
    )
  }

  if (response.status === 204) {
    return undefined as T
  }
  return (await response.json()) as T
}
