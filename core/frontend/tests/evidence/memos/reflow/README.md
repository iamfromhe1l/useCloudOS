# Upstream project labels at 320 px

The original 36 captures in the parent directory predate this correction.
These pairs use ab6e376ff40b586ebe5870caaf847adc2a0dcc24 before and the
corrected Store in this commit after. No visual test baselines were changed.

Chromium 156.0.8078.79, production preview, reduced motion, synthetic admin.
Open Store → Recipes, focus Memos and collapse it with Enter. Center the
summary after fonts load. Root uses 320×844 and 200% root text. Zoom uses the
same viewport with Chromium page zoom at 200% (160 CSS px wide, DPR 2).
Forced pairs use forced colors. Dark and light themes use the same fixture.

| Memos       | Text width before → after | Card height before → after |
| ----------- | ------------------------- | -------------------------- |
| Root        | 30 → 222                  | 1157 → 204                 |
| Root forced | 28 → 220                  | 1157 → 204                 |
| Zoom        | 62 → 110                  | 152 → 102                  |
| Zoom forced | 60 → 108                  | 152 → 102                  |

DOM Range measured one line per project name and one per version after the
change for all five cards. At 390×844 and 1440×900 all eight corresponding
normal and forced before/after pairs were byte-identical and are omitted.
