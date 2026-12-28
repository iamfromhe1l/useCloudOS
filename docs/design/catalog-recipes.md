# Catalog recipes · local metadata preview

Roadmap 10 begins with an independent metadata contract and read-only preview
component. A recipe describes a proposed collection of applications maintained
by a future catalog curator. It is not an installable package, an OCI image
manifest, a Compose file, a dependency resolver or permission approval.

The current Store lists local `.usecloud` packages. Compose preview belongs to
Containers and describes a different input format. The initial slice did not change
either surface, Core backend, package signing or registry data. Store now
composes the accepted component in its local Recipes view; see integration below.

## Format 1

Input is an already decoded local object, passed to `validateRecipe` and
`RecipePreview` from the private Core feature `features/catalog-recipes`.
Use a curator-reviewed upstream identity and exact version label when this
format is adopted. The validator checks metadata shape, not publisher trust or
upstream identity. Fixtures use invented project names.

```json
{
  "schemaVersion": 1,
  "title": "Example reading room",
  "description": "Synthetic collection",
  "applications": [
    {
      "id": "example-library",
      "name": "Example Library",
      "version": "1.2.0",
      "upstream": "Example project A",
      "dependencies": [],
      "requirements": ["Persistent library storage"]
    },
    {
      "id": "example-reader",
      "name": "Example Reader",
      "version": "2.0.0",
      "upstream": "Example project B",
      "dependencies": ["example-library"],
      "requirements": ["Local browser access"]
    }
  ]
}
```

All fields are mandatory; unknown fields are rejected. Schema version is 1.
A title, name and upstream label are nonempty strings up to 160 characters;
description up to 512. Each recipe contains 1–20 apps with unique lowercase
IDs (letters, digits, hyphens; starts with a letter, up to 64 characters).
Version labels are explicit dotted numeric versions with optional prerelease
or build suffix, up to 64 characters; this is a bounded display format,
not full Semantic Versioning or version resolution. Dependencies are up to
20 declared entries, but at most 19 distinct other applications can be valid;
references must be unique in-recipe IDs without self references or cycles. Requirements are
up to 12 plain descriptions of 240 characters each. Lists can be empty.
Valid data is copied into a normalized typed result. There is no executable
field, image URL, package download, script, runtime option, host path or grant
mapping in this schema.

## Acceptance

- The component displays ready, empty and invalid metadata states. Editing or
  replacing the source invalidates the old result; no stale list is shown.
- Each app shows name, identity/version, declared upstream, dependencies and
  requirements. Empty lists say None declared. Text wraps on compact screens.
- The UI always explains that metadata is read-only and not a trust or
  compatibility decision. No Install/Apply control and no API calls.
- Local fixture Storybook browser checks cover light/dark, desktop/compact,
  layout and scoped axe, and reject API/external requests.
- No real package, upstream verification, network or container action has
  been performed.

## Store integration (UC-063)

Open Store → Recipes, then choose **Shared files and recovery**. This is a
separate read-only view in the existing Store window, not an application
card or a package availability claim. **All applications** returns to the
prior search/filter and restores focus to Recipes; reopening clears the
selection. Choosing a recipe marks its button pressed. A missing collection
source has an explicit empty state; a selected invalid declaration uses
the existing validator error state.

The bundled local declaration lists [Files](../../apps/files/manifest/manifest.yaml)
0.7.0 and [Backup](../../apps/backup/manifest/manifest.yaml) 0.16.0. Neither
declares a dependency on the other. The local labels stay independent of
catalog upgrades. Requirements do not grant access.

[Integrated UI evidence](evidence/store-recipes/README.md) uses actual Store
with synthetic catalog/registry responses, plus isolated Storybook states
for unavailable source and invalid declarations.

## Review on this server

In Store → Recipes select **Shared files and recovery**, then **Review on this
server**. The metadata preview remains local and works offline. The review
observes the existing catalog and application registry queries independently.
Refresh either source without changing the selected recipe.

- Each column counts exact application ID and version string matches. No
  version ranges, name matching or inferred upgrades. A confirmed empty
  list means absent. A missing reading means unknown. Duplicate IDs are
  ambiguous and never produce a card. During refresh, pause or failure
  previous results for that source are withheld.
- A validated recipe is displayed in dependency-first order. Shared prerequisites
  appear once. A dependency chain needs exact installed versions at every
  level to count as matched. This says nothing about running services,
  permissions, compatibility or the package publisher.
- **Review Files in Store** opens the existing catalog card in read-only mode
  for a single exact catalog match with a package digest. If the entry
  disappears, its digest changes or the catalog becomes unconfirmed, the
  previous card is withdrawn. A package signature applies only to that
  package. The recipe does not bind a digest or confer trust.
- Back returns to the originating review button or the review heading if the
  entry disappeared. Back to declarations preserves the selected recipe.
  No action installs, updates, starts or grants access to an application.

The [browser captures](evidence/recipe-readiness/) use synthetic catalog and
registry responses. Run core/frontend/tests/store-recipes.spec.ts with the
compact and desktop projects and USECLOUD_STORE_RECIPES_EVIDENCE set to an
output directory. The test uses both themes, keyboard navigation and axe.
Dependency chains are covered by synthetic unit tests only.

## Compare a documented requirement

Open Store → Recipes → Shared files and recovery → **Review Restic 0.20.0
source**. The [Backup README](../../apps/backup/README.md) identifies a
separate required tool. Its repository and exact release label are curated
alongside the bundled recipe. Neither first-party application has a public
release mapping in recipe format 1. No network target is derived from a
display label, supplied recipe, application version or input field.

Type an owner/repository and a tag from the proposed source. The local
comparison ignores repository name case and compares the entire tag exactly,
including the leading v. Missing labels remain unknown. A different tag is
still different even if GitHub returns the expected repository.

Only when the name matches can an administrator explicitly choose **Check
GitHub**. The existing [public metadata check](github-importer-preview.md)
receives the fixed documented name. Nothing submits automatically. Editing
either field, cancelling, or closing the review discards the result. The
metadata describes the repository at the time of the check. The response
does not cover releases, paths, license, signatures, publisher trust,
installed tools or readiness. No binary or file is requested.

[Browser evidence](evidence/recipe-source-review/) uses synthetic responses.
The scenarios run through store-recipes.spec.ts in the existing Store suite.

## Future integration handoff

Further integration must decide how curator approvals and versioned package
identities are bound to existing signed-package trust, compatibility and
registry state; unknown
availability must stay explicit. The preview cannot be forwarded to an
installer or turned into automatic permission grants. Recipes remain independent
of application search and filters. No input is handed off to Containers,
About or System.

See the [browser matrix](evidence/catalog-recipes/README.md) for provenance
and reproduction.
