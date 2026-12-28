# Core guidance at native 200% zoom

Source `3b0439274a63daaeac029289782c53cf5dbe95f3` combines PR `31f6ad407fec6d7a843d06ed0ec53c9c2291595c` with main `a8015568914dcd3df42af6204b96498595c4e51b`. The original paired images remain untouched. These captures cover the narrow shell after #191.

Chromium 156.0.8078.79, fresh profile, Appearance → Page zoom → 200%, 390×844 window, measured 195×422 CSS pixels and DPR 2. Real Core routes with synthetic session, account and clipboard fixtures. No CSS font override. The separate guidance-reflow test still checks doubled root text.

| Flow                                                                        | Dark                     | Light                      |
| --------------------------------------------------------------------------- | ------------------------ | -------------------------- |
| Control Center, expanded manual installation, scrolled to the last platform | [Dark](dark-install.png) | [Light](light-install.png) |
| Network, focused phone instructions                                         | [Dark](dark-network.png) | [Light](light-network.png) |
| Account, current session and expiry                                         | [Dark](dark-session.png) | [Light](light-session.png) |
| About, local copy after a failed build read                                 | [Dark](dark-copy.png)    | [Light](light-copy.png)    |

Document width remained 195 CSS pixels. Control Center had no horizontal overflow. After keyboard activation, the copy button retained focus, the complete feedback was visible and the diagnostic explicitly reported the failed read. No successful update check or real clipboard transfer is implied. Review evidence only.

At normal zoom, 20 pairs of fresh captures were byte-identical between the original PR and the synchronized source. Both themes and 390×844 / 1440×900 covered installation, network, current session, diagnostic preview and copy feedback. The original evidence remains at its recorded source commits.
