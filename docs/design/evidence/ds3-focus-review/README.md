# UC-115-I · C review P2 forced-colors focus separation

[Review by C](https://github.com/iamfromhe1l/useCloudOS/pull/103#pullrequestreview-6298634252)
on exact parent `eadb601efd11378063af5d7672307ad9e6f57d77`. Scope: shared UI
forced-colors rules and targeted browser evidence only; palette and component
behavior/API unchanged, no consumer modifications. The selected state now
uses a 3px double system Highlight border and an unselected control uses a
reserved 3px solid ButtonText border. Independent keyboard focus uses a solid
external outline with 3px gap; focus and selection may coexist without one
replacing the other. Visual segments retain their check and switches retain
thumb position. No Radix behavior is changed.

## Real keyboard comparison

Chromium 156.0.8078.79, actual built Storybook, forced-colors active. These pairs
are the same selected control before/after keyboard focus, not recolored mockups:

| Control                   | Selected, unfocused                       | Selected, focused                       |
| ------------------------- | ----------------------------------------- | --------------------------------------- |
| Ordinary SegmentedControl | [System](ordinary-selected-unfocused.png) | [System](ordinary-selected-focused.png) |
| Switch                    | [Checked](switch-checked-unfocused.png)   | [Checked](switch-checked-focused.png)   |
| Visual SegmentedControl   | [Split](visual-selected-unfocused.png)    | [Split](visual-selected-focused.png)    |

Real Tab, ArrowLeft and Space verified that selected and focused are independent;
checked/selected border persists after focus leaves, unselected focus has solid
border + external outline, Space changes the selected radio/switch. Visual check
remains visible. Computed style assertions measure stable painted state (Chromium
can briefly expose its native ring at the keyboard event before the app rule
settles). [Machine-readable measurements](browser-results.json).

The same targeted harness reran all eight Storybook axe cases on **current**
forest palette (1440×900 / 390×844 × dark/light × Moss/Lavender), zero reported
violations. All eight actual screenshots fit the viewport and loaded local fonts.
Shared build, Storybook build, scoped ESLint and formatting passed. Per C request,
no broad 384-unit, consumer matrix, budget or runtime test rerun for this CSS-only
P2. Earlier evidence remains unchanged at its stated ancestor SHA.

```sh
npm run build:shared
npm run storybook:build -w @usecloud/core-frontend
python -m http.server 8767 --bind 127.0.0.1 --directory core/frontend/storybook-static
# another shell
DS3_FOCUS_ONLY=1 node packages/ui/test/ds3-browser-evidence.mjs docs/design/evidence/ds3-focus-review
```

No independent final review sign-off is claimed here; C reviews this delta and
Dot owns normal integration. P3 AppIcon default scale stays D's separate concern.
