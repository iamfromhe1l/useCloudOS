# Shared by me

In Files, open **My files → Shared by me**. Each listed folder has at least one
active recipient. View permits downloads. Edit also permits adding new files
and folders. Use **Review access** to read that folder's current access again
in the existing sharing panel. Removing a recipient still requires explicit
confirmation. Return to the overview to recheck all folders.

The overview reads grants sequentially for the signed-in member's own folders.
It never lists their contents or checks grants for incoming folders. The reads
are separate, so simultaneous changes can affect the result. **Refresh access**
rechecks the list. An incomplete read hides the results until a successful
refresh. An empty list requires a completed check.

## Browser evidence

From apps/files/frontend, run the Family Playwright configuration with
FILES_SHARING_EVIDENCE set to an absolute output directory. The
family-shared-by-me spec captures the live Files custom element with synthetic
responses in four profiles. It checks keyboard navigation, axe, an unavailable
read, recovery, confirmed removal and empty results. No real grants are changed.
