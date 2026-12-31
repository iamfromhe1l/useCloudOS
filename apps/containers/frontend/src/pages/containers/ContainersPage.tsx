import { ContainersApp } from '@/widgets/containers-app'
export function ContainersPage({ canRead = false }: { canRead?: boolean } = {}) {
  return <ContainersApp canRead={canRead} />
}
