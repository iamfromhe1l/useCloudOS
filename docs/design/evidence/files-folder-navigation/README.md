# Files folder navigation at high zoom

Core Shell with the synthetic Files fixture at /apps/files, Chromium 156.0.8078.79, reduced motion. No real storage or accounts.

- Before — e0abf4af82775a253c9be727156a95db8b79fd1b.
- After and actions — 51c33a417ac2e8089a2268fa74c7f2f74bd1120b.
- Browser200 uses Chromium's 200% default zoom at 320×844 and 390×844. Root200 doubles only the root font at 320×844, 768×844 and 1440×900. Root100 records the last two widths at normal scale.
- Each pair shows the toolbar before focus and the dialog scrolled to its start. The actions directory shows the result of tabbing from the field through Cancel to Open folder at browser zoom. Escape returned focus to Go to folder.
- geometry.csv reports CSS pixels. Button coordinates refer to Go to folder. Title and system bar coordinates use the viewport origin. Horizontal overflow measures the dialog scroll width minus its client width.

The regression in apps/files/frontend/e2e/folder-navigation.spec.ts models fixed shell clearances in forced colors and tests keyboard reachability. The screenshots here use the actual shell and normal theme colors. They are review evidence only. Verify with `sha256sum -c SHA256SUMS`.
