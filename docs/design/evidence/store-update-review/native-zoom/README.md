# Store update comparison at native 200% zoom

Runtime source `5fbc5850001be6a1d4680f74395294a15d340469` integrates original PR `0a60f2725badb29bbcf9b06f19665cb2b1606af2` with main `3b60b4d1505642bae68303f1739372ac3f17c29c`. All original fixtures and paired evidence remain unchanged.

Chromium 156.0.8078.79, fresh profiles with Appearance → Page zoom set to 200%. The local capture harness used the Store review fixture and native zoom instead of the additional root-text override. The unmodified suite checks doubled root text separately. Synthetic HTTP only.

| View                                               | Dark                                | Light                                 |
| -------------------------------------------------- | ----------------------------------- | ------------------------------------- |
| Compact, focused disclosure and publisher reminder | [Dark](compact-dark-comparison.png) | [Light](compact-light-comparison.png) |
| Compact, high risk and new request                 | [Dark](compact-dark-risk.png)       | [Light](compact-light-risk.png)       |
| Compact, recorded rollback                         | [Dark](compact-dark-history.png)    | [Light](compact-light-history.png)    |
| Desktop, permission comparison                     | [Dark](desktop-dark-risk.png)       | [Light](desktop-light-risk.png)       |

At 390×844 and 1440×900, measured CSS viewports were 195×422 and 720×450 (DPR 2). The comparison used 153 and 622 CSS pixels respectively, without horizontal overflow. After scrolling to docker.manage, the complete high-risk label was in view. The request remains distinct from its missing current grant. History identifies a past outcome without asserting that the target failed.

An additional local synthetic check supplied inconsistent grants, retried a 403 history response and verified that a regular user made no history requests. The review flow issued no writes or individual attempt reads. These files are review evidence only.

At ordinary zoom, all eight local comparison and history captures matched the earlier preflight byte for byte (original PR over main `9559dfff3d6b95cb00d6aafae20297f204f2941d`, same browser and sizes).
