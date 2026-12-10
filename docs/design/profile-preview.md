# Setup profile preview · opt-in application suggestions

Roadmap task A1 explores an opt-in setup profile preview as an isolated,
read-only Storybook component. A profile is a curated suggestion of which
currently known applications a household or home-server setup might include.
It is not an installer, a manifest, a permission grant, a preinstalled bundle
or a live registry result.

The current Store installs signed local packages and Containers manages Docker.
This slice changes neither surface, the Core backend, package signing or any
family data. The component is available in Storybook only; **there is no new
production route and no install, apply or removal action**.

## Data model

Input is a static, synthetic fixture in the private Core feature
`features/profile-preview`. Each profile lists suggestions that reference only
the currently known applications (Files, Backup, Containers) by id. Availability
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

## Acceptance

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

## Future integration handoff

A future setup or onboarding surface could supply profiles from a deliberate,
versioned catalog source and embed this private feature on its own route. That
work must decide how suggested availability is bound to real registry state and
how an explicit user choice becomes an actual, separately approved install; the
preview cannot be forwarded to an installer or turned into automatic permission
grants. Permission preview and any production integration are explicitly
outside this isolated prototype. No integration with Store, Containers, About/System or any
family data is included here.

See the [browser matrix](evidence/profile-preview/README.md) for provenance
and reproduction.
