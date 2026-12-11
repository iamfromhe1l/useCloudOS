export type AppAvailability = 'available' | 'unavailable' | 'unknown'

export interface KnownApplication {
  id: string
  name: string
  description: string
}

export interface ProfileSuggestion {
  appId: string
  availability: AppAvailability
  selectedByDefault: boolean
}

export interface SetupProfile {
  id: string
  label: string
  tagline: string
  suggestions: ProfileSuggestion[]
}

export interface ProfileEntry {
  application: KnownApplication
  availability: AppAvailability
  selectedByDefault: boolean
}

export interface AvailabilityPresentation {
  label: string
  tone: 'success' | 'warning' | 'neutral'
  note: string
}

/**
 * The applications currently known to the platform catalog. A setup profile may
 * only suggest these; it can never invent an application that is not known.
 */
export const KNOWN_APPLICATIONS: readonly KnownApplication[] = [
  {
    id: 'files',
    name: 'Files',
    description: 'Browse and manage your shared storage',
  },
  {
    id: 'backup',
    name: 'Backup',
    description: 'Protect shared files and folders and recover previous versions',
  },
  {
    id: 'containers',
    name: 'Containers',
    description: 'Manage existing Docker containers on this server',
  },
]

export interface CuratedProfile {
  id: string
  label: string
  tagline: string
  guidance: string
  appIds: readonly string[]
}

// Local recommendations only: no version, availability, grant or installation status.
export const CURATED_SETUP_PROFILES = [
  {
    id: 'family',
    label: 'Family',
    tagline: 'Shared storage and protection for the household.',
    guidance:
      'Start with Files for household documents. Consider Backup when you are ready to configure protection. Containers is optional for managing existing services.',
    appIds: ['files', 'backup', 'containers'],
  },
  {
    id: 'home-server',
    label: 'Home Server',
    tagline: 'Run services and protect data on your own hardware.',
    guidance:
      'Consider Containers if you manage existing containers. Files and Backup are optional according to your storage and protection needs.',
    appIds: ['containers', 'files', 'backup'],
  },
] as const satisfies readonly CuratedProfile[]

/** Synthetic Storybook-only availability snapshot; never shown in the Store preview. */
const fixtureAvailability: Readonly<Record<string, AppAvailability>> = {
  files: 'available',
  backup: 'unavailable',
  containers: 'unknown',
}

const illustrationProfile = (profile: CuratedProfile): SetupProfile => ({
  id: profile.id,
  label: profile.label,
  tagline: profile.tagline,
  suggestions: profile.appIds.map((appId) => ({
    appId,
    availability: fixtureAvailability[appId] ?? 'unknown',
    selectedByDefault: profile.id === 'family' && appId === 'files',
  })),
})

export const SETUP_PROFILES: readonly SetupProfile[] =
  CURATED_SETUP_PROFILES.map(illustrationProfile)
export const DEFAULT_SETUP_PROFILE = illustrationProfile(CURATED_SETUP_PROFILES[0])

const applicationsById = new Map(KNOWN_APPLICATIONS.map((app) => [app.id, app]))

export function resolveRecommendations(profile: CuratedProfile): KnownApplication[] {
  return profile.appIds.flatMap((id) => {
    const application = applicationsById.get(id)
    return application ? [application] : []
  })
}

export function resolveProfile(profile: SetupProfile): ProfileEntry[] {
  const entries: ProfileEntry[] = []
  for (const suggestion of profile.suggestions) {
    const application = applicationsById.get(suggestion.appId)
    if (application) entries.push({ application, ...suggestion })
  }
  return entries
}

export function initialSelection(profile: SetupProfile): ReadonlySet<string> {
  const selected = new Set<string>()
  for (const entry of resolveProfile(profile)) {
    if (entry.selectedByDefault && entry.availability === 'available')
      selected.add(entry.application.id)
  }
  return selected
}

export function availabilityPresentation(availability: AppAvailability): AvailabilityPresentation {
  switch (availability) {
    case 'available':
      return { label: 'Available', tone: 'success', note: 'Offered in this preview snapshot.' }
    case 'unavailable':
      return {
        label: 'Unavailable',
        tone: 'warning',
        note: 'Not offered in this preview snapshot.',
      }
    case 'unknown':
      return { label: 'Unknown', tone: 'neutral', note: 'Availability could not be determined.' }
  }
}
