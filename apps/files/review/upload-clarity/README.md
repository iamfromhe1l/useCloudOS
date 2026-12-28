# Shared upload review

Chromium, synthetic HTTP responses and local test files. The before captures use
`e8d291cd8332030a8ea7ce28eae3cec389724cb2`. The after captures use the change in
this branch. Compare matching filenames at 390×844 and 1440×900 in light and dark.

| Screen             | Before                                                                                 | After                                                                                |
| ------------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Folder review      | [Desktop](before-review-desktop-dark.png) · [Phone](before-review-compact-light.png)   | [Desktop](after-review-desktop-dark.png) · [Phone](after-review-compact-light.png)   |
| Interrupted folder | [Desktop](before-partial-desktop-dark.png) · [Phone](before-partial-compact-light.png) | [Desktop](after-partial-desktop-dark.png) · [Phone](after-partial-compact-light.png) |
| Individual files   | [Desktop](before-files-desktop-dark.png) · [Phone](before-files-compact-light.png)     | [Desktop](after-files-desktop-dark.png) · [Phone](after-files-compact-light.png)     |

Review shows the destination, creation rules, hidden-file caveat, totals and
relative paths before confirmation. In a partial folder, compare the unconfirmed
request with the untouched tail. The warning appears once. In a batch, matching
names cannot establish file contents. Closing clears the retained selection.

From apps/files/frontend with project dependencies and Chromium available:

```sh
mkdir -p /tmp/files-upload-review
UPLOAD_CAPTURE=/tmp/files-upload-review npx playwright test folder-upload.spec.ts upload-review.spec.ts
```

The standard projects cover compact light and desktop dark. For the complementary
captures the local Playwright configuration swapped colorScheme at the same
viewports. Folder screenshots are in Playwright test output. The root-200 images
exercise 200% root text at the original viewport. Browser zoom, physical phones
and real storage were not exercised.
