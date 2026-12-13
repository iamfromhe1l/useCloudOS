# Family on accepted DS3

Merge parents: Family 83bbd5ff948a9e92ee7a6c1d60559b3435247464 and main 94e9fd215f3f77055be9f17a965bf75f4e4f4e9c.

Family Files 0.7.0 and manifest package 0.3.0 are source candidate identities only.
Core owns the DS3 window, shared storage keeps the accepted FileBrowser AppLayout, and the family area uses one AppLayout with its existing independent selection, capability and focus semantics. Settings retains the DS3 tab shell and the family subview/back navigation. No backend, permissions or data contract changed compared to the Family parent.

Actual Chromium screenshots from the integrated production frontend preview, with synthetic API and attachment fixtures. Compact 390×844 and desktop 1440×900, light and dark. The keyboard-focus and pending-area captures demonstrate focus and area-switch blocking; other captures show recipient Edit, no inherited shared grants after re-enrollment, and membership confirmation. Screenshots at normal text scale. Separate accepted Files tests check 200% root text (not native browser zoom), keyboard and overflow.

Old DS2/DS3 evidence is historical; no signed installation, private-root qualification, native E2E or package publication has been performed on this pair.
