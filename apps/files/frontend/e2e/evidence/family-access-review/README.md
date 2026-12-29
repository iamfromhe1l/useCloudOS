# Files · Shared by me

These are local Chromium captures of production Core and Files with a synthetic
owner, three personal folders and three recipients. Two recipients have the same
display name. The eight before images use main
`be548ba3e10e06338721327f285a2cc3410106ea`. The final images use this change.
No account, real file, server grant or native runtime was used.

In Files → My files → Shared by me, compare the default folder list, then switch
to **By member**. Sam has Edit on Weekend plans and Home projects. The two
Alex recipients are listed separately. The number beside **Edit only** counts
folder grants, so three Edit grants belong to two recipients. The short numbers
beside names distinguish people within the current roster, not permanent IDs.

| Filename part          | Meaning                                                                         |
| ---------------------- | ------------------------------------------------------------------------------- |
| desktop / compact      | 1440 × 900 / 390 × 844                                                          |
| root / zoom            | 320 × 844 with 200% root text / Chromium 200% zoom at 160 CSS pixels            |
| folders / members      | Initial report / keyboard switch to By member                                   |
| action / edit / forced | Focus on Review access / Edit only selected / focused action with forced colors |

Both themes use reduced motion. On narrow screens the report scrolls under the
Files area switcher. After each forced-colors capture, opening the existing
folder review and returning restored the same focused action and Edit filter.
The member-access Playwright tests also exercise an explicit synthetic revoke,
incomplete and interrupted reads, session loss and permission changes.

Run `sha256sum -c SHA256SUMS` in this directory to check the 48 original images.
These are review evidence, not replacement golden snapshots.
