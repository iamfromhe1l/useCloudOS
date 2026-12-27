# Review a temporary inbox in Shared storage

Open an existing folder in Shared storage. On its first page, with no active
search, open **View → Use this folder as session inbox**. The action appears
after the folder and storage reads finish successfully. This is a shortcut
to one path for the current Shared view. It does not create a directory,
mark individual documents or change who can read them.

- Upload directly in that folder if you have write access. From elsewhere,
  use **Select items → Move to… → Choose session inbox**. Check the full
  destination and confirm the move separately. A shortcut never starts a move.
- **Review inbox** returns to the folder from elsewhere. Search or preview
  files normally. **Show from start** clears the search and returns to the
  first page. **Refresh inbox** reads the folder again. Changing the view
  resets the selection. Hidden files follow the existing View preference.
- Select documents and use **Move to…** to file them in another existing
  folder. Inspect each result. A name collision skips that item. After a lost
  response check both folders before deciding what to do. There is no automatic retry.
- **Clear shortcut** forgets the path. Leaving Shared for a Family area or
  closing Files also clears it. Nothing is deleted. A moved or renamed folder
  is not tracked by identity. If the path changes, clear it and choose again.

## Synthetic Chromium evidence

The [journey](../../frontend/e2e/session-inbox.spec.ts) uses the actual Files
element with synthetic gateway responses. The fixture collects a mock upload
and another selected item, then files two items with one existing name.
[Read-only review](../../frontend/e2e/inbox-read-only.spec.ts) exercises preview
without write permission. The [reconnect test](../../frontend/e2e/move-reconnect.spec.ts)
interrupts the first move into the chosen inbox and verifies no second POST.

| Profile       | Review                          | Per-item result                  |
| ------------- | ------------------------------- | -------------------------------- |
| Desktop dark  | [PNG](desktop-dark-review.png)  | [PNG](desktop-dark-results.png)  |
| Desktop light | [PNG](desktop-light-review.png) | [PNG](desktop-light-results.png) |
| Compact dark  | [PNG](compact-dark-review.png)  | [PNG](compact-dark-results.png)  |
| Compact light | [PNG](compact-light-review.png) | [PNG](compact-light-results.png) |
