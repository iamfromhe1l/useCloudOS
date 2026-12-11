# Setup profile preview · opt-in application suggestions

Roadmap task A1 originally explored an opt-in setup profile preview as an
isolated, read-only Storybook component. A profile is a curated suggestion of which
currently known applications a household or home-server setup might include.
It is not an installer, a manifest, a permission grant, a preinstalled bundle
or a live registry result.

UC-105 introduced local recommendations in Store → Setup profiles. UC-111
extends that entry into an optional, read-only setup plan. It reuses the
curated recommendations and existing Store catalog and registry reads.
The historical Storybook illustration stays separate: its synthetic availability
and defaults are never used in the Store plan.

## Data model

The private Core feature `features/profile-preview` has one local curated
definition of Family and Home Server, referencing only currently known
applications (Files, Backup, Containers) by id. Store uses their names,
descriptions, ordering and plain-language guidance; current status comes
only from existing catalog and registry queries, never the curated metadata. The Storybook-only presentation
adds a static synthetic availability fixture over those same definitions.
In that illustration, availability
is one of `available`, `unavailable` or `unknown` and is presented honestly with
a status chip and an explanatory note. `selectedByDefault` marks a suggested
starting selection; it is not a preinstalled or bundled application, and nothing
is installed by the preview.

```ts
{
  id: 'family',
  label: 'Family',
  tagline: 'Shared storage and protection for the household.',
  suggestions: [
    { appId: 'files', availability: 'available', selectedByDefault: true },
    { appId: 'backup', availability: 'unavailable', selectedByDefault: false },
    { appId: 'containers', availability: 'unknown', selectedByDefault: false },
  ],
}
```

Only `available` entries can be selected; `unavailable` and `unknown` entries
are disabled, show the visible “Selection unavailable” cue and state why.
Switching profiles resets the selection to that profile's defaults. The component renders no buttons and performs no API calls.

## Original Storybook acceptance

- Only currently known applications are suggested; unknown ids are skipped and
  never rendered. Family and Home Server are distinct profiles with their own
  tagline, ordering and default selection.
- Optional entries can be selected and unselected with a switch; the live count
  of selected suggestions updates. Unavailable and unknown entries are disabled.
- Availability is shown honestly: Available, Unavailable and Unknown each carry
  a status chip and explanatory note; the synthetic/non-live availability caveat
  appears before the cards, including on compact screens.
- No application is presented as preinstalled, and no Install, Apply, Remove or
  permission control exists anywhere in the component.
- The preview never reads family data: fixtures are synthetic, there are no API
  calls, and browser checks reject unexpected API and external requests.
- Local fixture Storybook browser checks cover light/dark, desktop/compact,
  layout and scoped axe, with zero critical or serious violations. Keyboard
  checks cover focus, disabled choices, switching profiles, toggling Files,
  live count and resetting defaults; the normal OCI frontend PR CI runs the suite.

## Store acceptance (UC-111)

- The optional Setup profiles button opens the plan from the ordinary Store
  list, including with an unavailable or empty catalog. Initial profile and
  choices are empty; changing profile clears choices, explicitly disclosed.
- Select any subset or nothing, then Review plan. Only selected suggestions
  appear in the overview, with purpose and confirmed installed status.
  A package in the registry is not necessarily running or configured.
  Failed, paused or pending reads produce unknown, never an installed or
  absent claim. Catalog availability is independent of installed status.
- Review in Store opens the existing package detail only for a currently
  offered package. Back to setup plan restores the plan and focus to its
  review action (heading if no longer offered). Ordinary installation is
  separate, not initiated by the plan. Refresh reads existing queries only;
  no new API, mutation, role, route or permission handling.
- All applications restores the prior query, filter and focus. Reopening
  restores the plan while Store is mounted; no persisted or per-user plan.
- Keyboard, layout and scoped axe checks exercise the actual Store path with
  synthetic catalog/registry fixtures, both themes and compact/desktop.
  [UC-111 captures](evidence/store-setup-plan/README.md) record significant
  states, including an empty plan and unknown status. The
  [UC-105 captures](evidence/store-preset-preview/README.md) are historical.
  The [Storybook matrix](evidence/profile-preview/README.md) remains historical
  synthetic illustration evidence.
