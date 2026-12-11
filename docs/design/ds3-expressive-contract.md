# DS3 expressive direction

Baseline a013aa2acfc861a84286da6e7664082d38474cca. Home's competing cards,
repeated decorative arcs and disproportionate greeting weaken the hierarchy.
Working windows should remain calm and precise, not become dashboards of shapes.

- Use a single semantic focal surface, with a large value or action and a concise label.
- Use ordinary concentric geometry for work surfaces and controls; reserve asymmetric
  hero and callout shapes for distinct, infrequent content. Do not nest expressive shapes.
- Pair a tonal container with its on-color. Use size and weight, not extra borders,
  to separate primary information from supporting facts.
- Group related links/actions without turning them into fake toggle controls; preserve
  actual link/button semantics. Use existing SegmentedControl for mutually exclusive choices.
- Motion is restrained, never required to understand state; preserve reduced motion,
  44px minimum targets, focus distinction, forced colors, and reflow.

Shared API: `ExpressiveSurface` accepts `shape="hero" | "callout"` and
`tone="primary" | "secondary" | "tertiary" | "neutral"` (default neutral);
`ActionGroup` is a wrapping semantic group for adjacent actions. Use button
`shape="control"` inside it; avoid pill-within-panel geometry. AppLayout and
HostContext v1 are unchanged. Both components are opt-in; no consumer migration
is implied. Existing semantic roles and palette generation remain authoritative.

## Applied Home decision

The focal storage hero uses the paired primary container and on-color, with
an original decorative organic silhouette behind the actual capacity meter.
The smaller neutral server callout is explicitly subordinate. Existing Files
and Backup shortcuts share one action group and only appear when running.
Desktop launchers use a wider left area, rather than oversized greeting text;
the usual compact order remains intact. No new API request or data field.
The shape tokens are `--shape-hero-major: 3rem`, `--shape-hero-minor: 1rem`,
`--shape-callout-major: 2rem`, and `--shape-callout-minor: .75rem`.
The small logical end-end corner mirrors in RTL. The existing
`--shape-expressive` tuple aliases the callout scale, avoiding divergent values.
Hero and callout are intentionally static; existing native action motion and its
reduced-motion override are reused rather than add a new animation system.
See [actual before/after evidence](evidence/expressive-foundation/README.md).
