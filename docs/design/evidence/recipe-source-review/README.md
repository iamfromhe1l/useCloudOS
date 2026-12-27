# Recipe source comparison

Chromium captures from Store → Recipes → Shared files and recovery →
Review Restic 0.20.0 source. The documented label comes from the Backup
README. GitHub responses are synthetic. No live GitHub request, tag lookup,
signature check, license assessment or installer was run.

| Viewport | Local mismatch | Matching labels and synthetic repository metadata |
| --- | --- | --- |
| Desktop | [Dark](desktop-different.png) | [Dark](desktop-dark.png) · [Light](desktop-light.png) |
| Compact | [Dark](compact-different.png) | [Dark](compact-dark.png) · [Light](compact-light.png) |

The existing store-recipes.spec.ts registers store-recipe-source.cases.ts.
Checks cover keyboard access, axe serious/critical findings, shell layout,
no request on entry or edit, a fixed metadata request body, invalid identity
in the response, permission denial, cancellation and clearing on close.
Unit tests separately resolve a late response after editing.

The [previous result](before-p2/) was captured on 6e1038ba7aeaf5cf5a433ca8168cf862c5ced832.
The dark pair uses the same synthetic response. Light now exercises an archived
fork, including both cautions. The [initial layout](before/) predates both revisions.
