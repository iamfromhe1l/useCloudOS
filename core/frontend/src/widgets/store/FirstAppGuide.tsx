import { PillButton } from '@/shared/ui'

export function FirstAppGuide({ plan }: { plan: () => void }) {
  return (
    <section
      aria-labelledby="first-app-heading"
      className="flex flex-wrap items-baseline gap-x-3 px-2"
    >
      <h3 id="first-app-heading" className="text-title-medium font-semibold">
        Choose your first app
      </h3>
      <p className="mt-1 text-body-small text-on-surface-variant">
        Review access before installing. Browsing does not install apps.
      </p>
      <PillButton tone="tonal" onClick={plan}>
        Plan my setup
      </PillButton>
    </section>
  )
}
