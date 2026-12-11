# UC-113 B · connected presentation journey (synthetic)

This extends the isolated [first UI package](../family-files-ui/README.md).
That initial 40-PNG matrix remains historical (before the contract-specific
capabilities and additions). No actual backend connection, production route,
file operation or account change is included here.

| State | Compact light | Compact dark | Desktop light | Desktop dark |
| --- | --- | --- | --- | --- |
| personal-created | [PNG](personal-created-compact-light.png) | [PNG](personal-created-compact-dark.png) | [PNG](personal-created-desktop-light.png) | [PNG](personal-created-desktop-dark.png) |
| nested-upload | [PNG](nested-upload-compact-light.png) | [PNG](nested-upload-compact-dark.png) | [PNG](nested-upload-desktop-light.png) | [PNG](nested-upload-desktop-dark.png) |
| recipient-view | [PNG](recipient-view-compact-light.png) | [PNG](recipient-view-compact-dark.png) | [PNG](recipient-view-desktop-light.png) | [PNG](recipient-view-desktop-dark.png) |
| addition-failed | [PNG](addition-failed-compact-light.png) | [PNG](addition-failed-compact-dark.png) | [PNG](addition-failed-desktop-light.png) | [PNG](addition-failed-desktop-dark.png) |
| recipient-edit | [PNG](recipient-edit-compact-light.png) | [PNG](recipient-edit-compact-dark.png) | [PNG](recipient-edit-desktop-light.png) | [PNG](recipient-edit-desktop-dark.png) |
| contents-unavailable | [PNG](contents-unavailable-compact-light.png) | [PNG](contents-unavailable-compact-dark.png) | [PNG](contents-unavailable-desktop-light.png) | [PNG](contents-unavailable-desktop-dark.png) |


[Compact sharing removal regression](sharing-removal-compact-light.png) reuses
the existing journey with the corrected contract copy.

## Integration handoff, Files

- `apps/files/frontend/src/widgets/family-space/index.ts` is the public
  component/types entry. `FamilySpaceProps` stays controlled; `selected.path`
  is the confirmed folder-relative location, entries carry the opaque
  returned path, name and kind. The adapter does not build requests.
- `family-view-adapter.ts` projects the confirmed FolderView, Entry and
  grant/member response shapes from
  [B1 foundation 8e82879](https://github.com/iamfromhe1l/useCloudOS/blob/8e82879f4f2695cc34f02ecbf48881ddd6fc2c08/apps/files/FAMILY-FOUNDATION.md)
  and the
  [Core integration checkpoint 31ee772](https://github.com/iamfromhe1l/useCloudOS/blob/31ee772b21d57cc3b5e5531ec92a2dd76994ad82/apps/files/FAMILY-FOUNDATION.md).
  Folder ownership is not server ownership. Only confirmed edit/share flags
  are used for presentation. The API has no folder owner display name: no
  owner identity is invented. Inactive grants are counted separately, not
  shown as current access. The adapter expects typed confirmed data; the
  owning application must handle unavailable responses independently.
- `canCreatePersonal` comes from confirmed parent context, not a role guessed
  in the widget. `onCreatePersonal(name)`, `onCreateDirectory(name)`,
  `onUpload(File)`, `onOpenDirectory(entry)`, `onUp()`,
  `onOpenDocument(entry)`, `onDownload(entry)` emit explicit intentions.
  The parent owns the active folder/path, operation results and actual
  attachment reading. The standalone fixture only uses local, invented
  lists and file names; it does not open/download real bytes or transfer
  the chosen file. `contentChange` is independent from sharing change state;
  success is based on a confirmed next list, not optimistic mutation.
- View can open/download. Edit currently adds new files and folders;
  overwrite, permanent deletion and onward sharing are not supported.
  Sharing remains owner-only with explicit update/revoke confirmation.
  Displayed flags are not tokens or authorization; real integration must
  use authoritative server responses. No production Files imports or routes
  have been registered, and the existing FileBrowser/FileList are untouched.
- Personal documents remain separate from Shared with me and existing Shared
  storage. Neither Backup nor actual lifecycle availability is qualified.

## Checks

Files typecheck, six scoped unit tests, four new Chromium profiles (390×844,
1440×900, light/dark), and one targeted compact-light rerun of the existing
sharing journey. Native file chooser used fictional content only; no external,
API, or mutation requests. Scope axe had zero violations. The original
40 PNG remain as prior evidence; only the connected new states are added here.

```sh
npm run build:shared
npm run typecheck -w @usecloud/files
npm run test -w @usecloud/files -- src/widgets/family-space
USECLOUD_CHROMIUM=/usr/bin/chromium npm run test:e2e -w @usecloud/files -- --config playwright.family-space.config.ts --grep 'synthetic personal folder'
USECLOUD_CHROMIUM=/usr/bin/chromium npm run test:e2e -w @usecloud/files -- --config playwright.family-space.config.ts --project=compact-light --grep 'synthetic folder sharing'
```

See [Settings Family evidence](../family-settings-ui/README.md) for the
separate controlled Core membership presentation.


The next B checkpoint adds the nonactivated typed
[Files client and integrated Settings handoff](../family-settings-integrated/README.md).
Folder sharing IDs are opaque Files member-picker IDs, never Core Settings
account IDs; the earlier fixtures have been updated to distinguish those domains.
