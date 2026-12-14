# Family member preview · Storybook-only illustration

UC-103 explores how a household organiser might explain a simple everyday
view before involving another person. It does not show the actual view of
another user, and does not evaluate visibility or access. The existing
[setup profile](profile-preview.md), [helper](household-helper.md),
[file-location](household-file-location.md) and
[recovery illustration](household-recovery-preview.md) address different
questions. This prototype illustrates a possible visual Home and shared
folder experience instead of recommending modules, finding a file or
checking a backup.

The component is isolated under `core/frontend/stories/household-member-preview`.
The only state is the selected illustration:

- **Home example:** one static Files card, explaining the purpose of familiar
  shared folders. It is not a launcher or a list of installed apps.
- **Shared files:** three invented names (a folder and two documents), with
  a read-only example label and an example location.
- **Empty folder:** an explicitly fictional empty folder, not a statement
  about actual stored files or other folders.

The disclosure precedes the selector. The existing tonal surfaces, icon,
status chip and keyboard-operable SegmentedControl use the current design
system. File names and locations are noninteractive text; no operational
buttons, links, file inputs, actual data, permission settings, account
selection, persistence, APIs, network or production route exist. Switching
examples changes only the displayed illustration, not an application or
its runtime state.

## Acceptance and evidence

- Plain-language disclosure and read-only label remain visible in each
  example; the live status announces the selected illustration.
- Keyboard Tab, arrow keys, Space and Home navigate only the three examples.
  Populated and empty contents switch without inferred real visibility.
- Unit tests and isolated Storybook browser checks cover both themes and
  compact/desktop, containment, axe and absence of operational controls.
- The browser blocks nonlocal requests and all API/non-GET requests; the
  Storybook build is served locally.
- [Actual Chromium evidence](evidence/household-member-preview/README.md)
  links the twelve viewport captures and reproduction command.

The existing Core unit/build and Storybook builds discover the new files.
The dedicated browser config is an opt-in local suite under
`acceptance/`, not a new production CI job or a required gate. No existing
workflow or threshold is changed.

## Limits

The prototype cannot establish what an actual family member can see, whether
a real account has access, whether files are present, or how household data
would be handled. Any future integration requires a separate product decision,
real authorization review and controlled testing; this illustration is not a
permission model, account-management screen or executable workflow.
