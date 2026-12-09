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

/**
 * Synthetic preview fixture. Availability reflects an invented server snapshot,
 * not a live registry: Files is offered, Backup is not offered, and the
 * container runtime could not be probed. Nothing here is installed or applied.
 */
const FAMILY_PROFILE: SetupProfile = {
  id: 'family',
  label: 'Family',
  tagline: 'Shared storage and protection for the household.',
  suggestions: [
    { appId: 'files', availability: 'available', selectedByDefault: true },
    { appId: 'backup', availability: 'unavailable', selectedByDefault: false },
    { appId: 'containers', availability: 'unknown', selectedByDefault: false },
  ],
}

const HOME_SERVER_PROFILE: SetupProfile = {
  id: 'home-server',
  label: 'Home Server',
  tagline: 'Run services and protect data on your own hardware.',
  suggestions: [
    { appId: 'containers', availability: 'unknown', selectedByDefault: false },
    { appId: 'files', availability: 'available', selectedByDefault: false },
    { appId: 'backup', availability: 'unavailable', selectedByDefault: false },
  ],
}

export const SETUP_PROFILES: readonly SetupProfile[] = [FAMILY_PROFILE, HOME_SERVER_PROFILE]

export const DEFAULT_SETUP_PROFILE: SetupProfile = FAMILY_PROFILE

const applicationsById = new Map(KNOWN_APPLICATIONS.map((app) => [app.id, app]))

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
