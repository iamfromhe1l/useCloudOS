export interface RecipeApplication {
  id: string
  name: string
  version: string
  upstream: string
  dependencies: string[]
  requirements: string[]
}

export interface CatalogRecipe {
  schemaVersion: 1
  title: string
  description: string
  applications: RecipeApplication[]
}

export type RecipeResult = { recipe: CatalogRecipe } | { error: string }

const idPattern = /^[a-z][a-z0-9-]{0,63}$/
const versionPattern = /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?(?:\+[a-zA-Z0-9.-]+)?$/
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown, limit = 160): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= limit
const keys = (value: Record<string, unknown>, allowed: string[]) =>
  Object.keys(value).every((key) => allowed.includes(key))
const list = (
  value: unknown,
  limit: number,
  item: (value: unknown) => value is string,
): value is string[] => Array.isArray(value) && value.length <= limit && value.every(item)

export function validateRecipe(input: unknown): RecipeResult {
  if (
    !record(input) ||
    !keys(input, ['schemaVersion', 'title', 'description', 'applications']) ||
    input.schemaVersion !== 1 ||
    !text(input.title) ||
    !text(input.description, 512) ||
    !Array.isArray(input.applications) ||
    input.applications.length === 0 ||
    input.applications.length > 20
  )
    return { error: 'Expected recipe version 1, a title, description and 1–20 applications.' }
  const applications: RecipeApplication[] = []
  for (const app of input.applications) {
    if (
      !record(app) ||
      !keys(app, ['id', 'name', 'version', 'upstream', 'dependencies', 'requirements']) ||
      !text(app.id, 64) ||
      !idPattern.test(app.id) ||
      !text(app.name) ||
      !text(app.version, 64) ||
      !versionPattern.test(app.version) ||
      !text(app.upstream) ||
      !list(
        app.dependencies,
        20,
        (value): value is string => text(value, 64) && idPattern.test(value),
      ) ||
      !list(app.requirements, 12, (value): value is string => text(value, 240))
    )
      return { error: 'An application has missing, invalid or unsupported metadata.' }
    if (applications.some((existing) => existing.id === app.id))
      return { error: 'Application IDs must be unique.' }
    if (
      new Set(app.dependencies).size !== app.dependencies.length ||
      app.dependencies.includes(app.id)
    )
      return { error: 'Dependencies must be unique and cannot refer to the same application.' }
    applications.push({
      id: app.id,
      name: app.name,
      version: app.version,
      upstream: app.upstream,
      dependencies: [...app.dependencies],
      requirements: [...app.requirements],
    })
  }
  const byId = new Map(applications.map((app) => [app.id, app]))
  if (applications.some((app) => app.dependencies.some((dependency) => !byId.has(dependency))))
    return { error: 'Every dependency must refer to an application in this recipe.' }
  const done = new Set<string>()
  const active = new Set<string>()
  function cyclic(id: string): boolean {
    if (active.has(id)) return true
    if (done.has(id)) return false
    active.add(id)
    if (byId.get(id)?.dependencies.some(cyclic)) return true
    active.delete(id)
    done.add(id)
    return false
  }
  if (applications.some((app) => cyclic(app.id)))
    return { error: 'Application dependencies must not contain a cycle.' }
  return {
    recipe: { schemaVersion: 1, title: input.title, description: input.description, applications },
  }
}
