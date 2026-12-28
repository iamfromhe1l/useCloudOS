# Shared folder favorites

Open a folder in **Shared storage**. On its first page, clear any search and
choose **Pin current folder** in Favorites. On narrow screens, expand
**Favorites · this session** above the list. Read-only users can pin too.

- Keep up to eight paths. The full path distinguishes folders with the same
  name. **Unpin** removes only the shortcut.
- Choose a path to open it through Files. This checks the destination on demand.
  An unopened shortcut says nothing about current access. A missing folder,
  denied access and an unconfirmed read have different messages. Retry the read
  or unpin the path. A shortcut does not follow a renamed folder. If the path
  is reused it opens the new folder there.
- Leaving Shared storage, losing Shared read permission, reloading or closing
  Files clears the list. There is no sync, background scan or shared preference.
  HostContext v1 has no stable account and server preference namespace.
  Cross-session favorites would require a host-owned account and instance
  scoped preference store with lifecycle and deletion guarantees.

The four PNGs show two synthetic folders named Letters. To reproduce from
apps/files/frontend with the shared packages built and Chromium installed:

```sh
FAVORITE_EVIDENCE="$PWD/../review/shared-favorites" npm run test:e2e -- shared-favorites.spec.ts
```
