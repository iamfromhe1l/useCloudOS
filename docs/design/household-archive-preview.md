# Household archive · Storybook-only inbox illustration (UC-107)

A household may have new photos, receipts and documents that are easier to
collect first and review later. Existing prototypes explain possible app
choices, find a fictional document's location, show a fictional member view
or explain recovery; this experiment is different: it demonstrates ordinary
language for choosing a purpose for one incoming item.

The isolated Storybook story **Prototype / Household archive preview** shows
three invented items in one sample inbox, or an explicitly empty example.
Choose an item, then a possible purpose: Memories, Purchases or Documents.
Each category explains its meaning. There is no automatic choice; choosing
another item clears the category, and switching between the two examples
clears both choices. All three items remain in the illustrative inbox,
including the selected one. An empty example says nothing about real files.

The component uses the existing Material tonal surfaces, PillButton,
SegmentedControl and EmptyState. Buttons choose only an illustration or
item; file content, paths and operations are not represented as executable
controls. The live status describes the current selection. No account,
file input, upload, move, save, classification, persistence, real file data,
permissions, API or production route exists.

## Architecture question for the owner

Current [Files](files.md) already provides folder navigation, current-folder
upload, folder creation, selection and explicit file operations. Those
capabilities suggest that a future household archive could be a folder
convention or a focused experience inside the existing Files app, rather
than a separate application. The prototype does not decide that.

Before production work, decide whether the inbox and categories correspond
to ordinary folders or separate metadata, what the user expects when
choosing a category, how existing documents and duplicates are handled,
and how the existing file-operation UI would present explicit review and
results. Any actual operation and access behavior must remain in the owning
Files application and needs independent design/authorization review. No
new service, route, storage schema or permission behavior is proposed here.

## Acceptance

- Populated and empty examples are clearly fictional and read-only.
- Photo, receipt and document choices are explicit. All categories are
  selectable, with no automatic inference. The item list never changes.
- Tab/Shift+Tab, arrow keys and Space/Enter select the examples and categories.
- Unit tests plus the dedicated local Storybook browser suite cover the
  populated/empty reset, live status, layout, keyboard and scoped axe.
- [Real browser evidence](evidence/household-archive-preview/README.md) records
  the five states on desktop/compact in both themes.

The existing Core unit/build and Storybook build discover new story files.
The dedicated browser config is opt-in, with no new workflow or CI threshold
change. The illustration cannot establish whether an actual user's files
exist, whether an archive folder is available, or what real sorting should do.
