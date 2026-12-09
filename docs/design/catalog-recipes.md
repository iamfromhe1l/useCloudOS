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

The bundled local declaration is based on the accepted first-party
[Files manifest](../../apps/files/manifest/manifest.yaml), [Files guide](../../apps/files/README.md),
[Backup manifest](../../apps/backup/manifest/manifest.yaml) and
[Backup guide](../../apps/backup/README.md) at
`d7db9b4d51cb72dac0b72d6e0ad3c12df913cd98`. It proposes Files 0.4.0 and
Backup 0.15.0 without declaring either an application dependency on the
other. The requirements summarize shared storage, write access for file
changes, Restic 0.20.0 and the documented Backup storage options. These are
metadata descriptions only; availability and installed status are unknown,
and requirements do not grant access. No synthetic recipe is shipped in
production. The local source has no remote/API fetch, and the existing Store
application catalog and registry queries retain their independent behavior.

[Integrated UI evidence](evidence/store-recipes/README.md) uses actual Store
with synthetic catalog/registry responses, plus isolated Storybook states
for unavailable source and invalid declarations.

## Future integration handoff

Further integration must decide how curator approvals and versioned package
identities are bound to existing signed-package trust, compatibility and
registry state; unknown
availability must stay explicit. The preview cannot be forwarded to an
installer or turned into automatic permission grants. Recipes remain independent
of the application search/filter, and GitHub importer, Containers and
About/System integration is out of scope.

See the [browser matrix](evidence/catalog-recipes/README.md) for provenance
and reproduction.
