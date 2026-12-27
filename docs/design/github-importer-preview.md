# GitHub repository review

## Store · explicit public lookup

Open Store → Store options → Review GitHub repository or Compose. Enter a public
`owner/repository` or `https://github.com/owner/repository` and choose **Check GitHub** or press Enter. Opening the
view and typing make no external request. Server administrators can request
one public metadata check. The server sends the name to GitHub, which can
see its egress IP. Never enter confidential identifiers. Editing, clearing
or leaving cancels the pending result but cannot recall a request already
sent. No history or repository data is persisted by the feature.

GitHub supplies the canonical name, default branch, archive flag and fork
flag. Store derives the review plan locally. Archived repositories prompt a
pause. A fork needs an upstream comparison. A mutable branch needs an
immutable revision before package review. No files, releases, packages,
workflows, signatures or Compose declarations are inspected. No catalog,
installation, permission or publisher state is changed.

A missing public result also covers private repositories. When two
checks are in progress, the server asks you to wait for one to finish.
GitHub rate limits, unavailability and unsupported responses each have
separate guidance. Renames
are never followed. Clear returns focus to the input and All applications
restores the Store options trigger.

[Desktop dark plan](evidence/github-importer-preview/plan-desktop-dark.png)
and [rate limit](evidence/github-importer-preview/limited-desktop-dark.png)
show the real Store with fixture HTTP responses. See the
[network boundary](../architecture/networking.md#store-public-repository-metadata).
Run `tests/store-github.spec.ts` with the Core frontend Playwright runner
on desktop and compact. Set `GITHUB_REVIEW_EVIDENCE` to a scratch directory
for captures. The browser checks keyboard navigation and scoped axe in both
themes. The platform test substitutes an HTTP transport. Neither verifies
live production DNS, TLS, egress or the current GitHub service.

## Offline Storybook preview from #55

Roadmap 11 begins with a **local, read-only preview**, not a GitHub client or
installer. The isolated Storybook feature uses synthetic, already-supplied
repository metadata. It is not integrated into the production Store.

### Input and result

Enter a repository root reference such as
`https://github.com/example-owner/example-library` or
`example-owner/example-library`, then select Preview. The component trims
surrounding whitespace, accepts the conventional repository trailing slash
and optional `.git` suffix, and normalizes owner/repository case for lookup.
The displayed reference is text, not a navigation link. The supported shape
is limited to ordinary repository root names (owner up to 39 characters,
repository segment up to 100, including the optional four-character `.git`
suffix before normalization); branch/file paths and other hosts are not part
of this format. This is a display lookup convention, not a guarantee of actual
GitHub name availability.

The caller supplies a typed local metadata array (`RepositoryMetadata`),
not a URL to fetch or a raw repository archive. Each entry declares:

- repository reference and display name;
- description, reference (for example a branch or tag label) and version,
  each explicitly nullable;
- package names with optional version labels, or no supplied package metadata;
- declared Compose service names, or no supplied Compose metadata.

Metadata is displayed as text. Empty arrays mean None declared; null means
Not supplied. An unsupported reference receives an ordinary error, while a
well-formed reference without a fixture receives Local metadata unavailable.
It does not mean the repository does not exist. Editing the reference discards
the old preview; Clear resets the form and restores focus.

### Scope of the offline example

The component lives in private Core feature `github-importer-preview` and uses
the existing Design System components. The accepted
[Catalog Recipes preview](catalog-recipes.md) presents collections of proposed
applications; the [Compose preview](compose-preview.md) presents local YAML
declarations in Containers. This narrower repository metadata model does not
create either format or import their peer feature code. It can later be
composed with a curator-reviewed recipe by the owning Store widget if that
separate integration is approved.

There are no external requests, repository clones, downloads, archive parsing,
shell scripts, manifest or Compose execution, permissions, credentials or
installation. Metadata does not prove source identity, publisher trust,
compatibility, version availability or that package/Compose files exist.
The current component accepts only caller-supplied synthetic data; it makes
no claims about live GitHub. Assistive-technology announcement behavior should
be verified separately at production integration; scoped axe does not establish
that live announcements are delivered as intended.

### Offline acceptance

- Keyboard Preview/Enter and Clear, deterministic reference normalization,
  empty, ready, partial metadata, unavailable and invalid states.
- Editing invalidates the displayed result; leaving the component discards
  the ephemeral form. No network-backed state or persistent cache.
- Real browser fixture evidence in both themes and viewport sizes, scoped
  axe and no horizontal overflow. Tests intercept and fail on unexpected
  external or API requests; only the local Storybook assets are served.
- Existing CI reuses its Storybook build and Chromium installation to run the
  recipe and GitHub preview specs without changing existing test thresholds.

See [browser evidence and reproduction](evidence/github-importer-preview/README.md).
