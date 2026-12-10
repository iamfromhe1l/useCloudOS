# Where is my file? · Storybook-only household prototype

D audit hypothesis: a household member may need a short, understandable answer
about a familiar document's folder and its last known backup status. This is
distinct from the general Household Helper information cards: it illustrates
how two independent facts about a document can be presented without claiming
the file was found or that recovery is possible.

The prototype is isolated under `core/frontend/stories/household-file-location`.
There is no product route, search or file action. The only interaction switches
among three authored examples using the existing SegmentedControl:

- Calendar: known fictional folder and a historical example record explicitly
  including the fictional document.
- Recipe notes: known fictional folder; backup status unknown, not a claim that
  no copy exists.
- Timetable: location unknown; historical example copy recorded independently.
  Unknown location is not evidence of a missing file.

All names, paths, records and timestamps are fictional. The UI states that
before any example is selected. A recorded copy is not proof of currentness
or a tested restore. Folder strings are noninteractive text, not links or
filesystem paths passed to an operation. The component imports no APIs,
queries, live data, search service or app integration. Its only state is the
selected fixture id; nothing is persisted.

## Acceptance and evidence

- The existing theme and tonal surfaces, semantic text scale, chips and
  segmented control are reused. The current fixture is selected accessibly,
  and arrow/Space navigation changes only the displayed example.
- Unknown and recorded states are independent and expressed in plain language.
  No operational controls, real file input, links or external calls exist.
- Compact/desktop, dark/light, keyboard navigation, axe and containment
  assertions are checked in the isolated local Storybook browser test.
- [Screenshot gallery](evidence/household-file-location/README.md) contains
  real browser captures of the three scenarios in both themes and viewports.

From the repository root:

```sh
npm run build:shared
npm run check -w @usecloud/core-frontend
npm run storybook:build -w @usecloud/core-frontend
npm run visual:test -w @usecloud/core-frontend -- --config playwright.household-file-location.config.ts --project=compact --project=desktop
```

The acceptance spec is isolated at `core/frontend/acceptance/household-file-location.storybook.ts`; default Playwright discovery under `tests` does not include it. The dedicated config blocks service workers and the test enters the segmented control with Tab.

The standalone browser config uses the existing pinned Playwright browser by
default. `USECLOUD_CHROMIUM` is an optional local executable path, and
`USECLOUD_FILE_LOCATION_EVIDENCE` is an optional output directory for evidence.
No production workflow or existing CI threshold is changed.
