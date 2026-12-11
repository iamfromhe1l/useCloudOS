# Setup profile preview · opt-in application suggestions

Roadmap task A1 originally explored an opt-in setup profile preview as an
isolated, read-only Storybook component. A profile is a curated suggestion of which
currently known applications a household or home-server setup might include.
It is not an installer, a manifest, a permission grant, a preinstalled bundle
or a live registry result.

UC-105 exposes a read-only recommendations mode of that same component from
Store → Setup profiles. There is no new production route, live lookup,
installer action, automatic application, permission grant or family data.
The original Storybook illustration stays available with its synthetic
availability and selection exercise; those values and switches are not shown
in the Store mode.

## Data model

The private Core feature `features/profile-preview` has one local curated
definition of Family and Home Server, referencing only currently known
applications (Files, Backup, Containers) by id. Store uses their names,
descriptions, ordering and plain-language guidance; it asserts no package
version, availability or installed state. The Storybook-only presentation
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

## Store acceptance (UC-105)

- The optional Setup profiles button opens the local preview from the
  ordinary Store list, including when the current catalog is empty or unavailable.
  No profile is selected on entry. Family and Home Server show their own
  curated ordering and purpose without availability badges or inclusion switches.
- The disclosure precedes selecting a profile: nothing is installed, applied
  or removed; package availability and installed status are unknown.
  Recommendations are not a mandatory bundle or a dependency promise.
- The existing Store search query and Installed/All filter remain intact.
  Back restores focus to Setup profiles; reopening starts unselected.
  Existing Recipes navigation is retained.
- Browser tests use the normal Store entry point with synthetic fixtures,
  both themes and compact/desktop, keyboard and scoped axe. No mutation or
  external request is permitted. [Actual Chromium evidence](evidence/store-preset-preview/README.md)
  records the changed view and reproduction command.

Actual package discovery and review remain in Store. Binding suggestions to
the real registry or applying any group would require a separate decision;
this mode has no such behavior. The original [Storybook browser matrix](evidence/profile-preview/README.md)
continues to document the historical synthetic illustration.
