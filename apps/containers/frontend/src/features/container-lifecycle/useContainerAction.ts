import { useMutation, useMutationState, useQueryClient } from '@tanstack/react-query'

import { type ContainerAction, containerKeys } from '@/entities/container'
import { engineKeys } from '@/entities/engine'
import { request } from '@/shared/api'
export function useContainerAction(id: string) {
  const client = useQueryClient()
  const mutationKey = ['container-action', id]
  const results = useMutationState({
    filters: { mutationKey, exact: true },
    select: ({ state }) => state,
  })
  const mutation = useMutation({
    mutationKey,
    mutationFn: (action: ContainerAction) =>
      request<void>('/containers/' + encodeURIComponent(id) + '/' + action, {
        method: 'POST',
      }),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: containerKeys.all }),
        client.invalidateQueries({ queryKey: engineKeys.info }),
      ])
    },
  })
  const latest = results.at(-1)
  return { mutate: mutation.mutate, pending: latest?.status === 'pending', latest }
}
