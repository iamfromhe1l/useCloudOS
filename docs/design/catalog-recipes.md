# Catalog recipes · local metadata preview

Roadmap 10 begins with an independent metadata contract and read-only preview
component. A recipe describes a proposed collection of applications maintained
by a future catalog curator. It is not an installable package, an OCI image
manifest, a Compose file, a dependency resolver or permission approval.

The current Store lists local `.usecloud` packages. Compose preview belongs to
Containers and describes a different input format. This slice does not change
either surface, Core backend, package signing or registry data. The component
is available in Storybook only; **there is no new production Store route**.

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

## Future integration handoff

Store can later supply recipes from a deliberate local catalog source and
embed this private feature on its own route or details surface. That work
must decide how curator approvals and versioned package identities are bound
to existing signed-package trust, compatibility and registry state; unknown
availability must stay explicit. The preview cannot be forwarded to an
installer or turned into automatic permission grants. No integration with
Store search, Containers or About/System is included here.

See the [browser matrix](evidence/catalog-recipes/README.md) for provenance
and reproduction.
