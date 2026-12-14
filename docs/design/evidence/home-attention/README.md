# Home attention evidence

Actual Chromium captures of the built Core frontend using synthetic HTTP
fixtures: desktop dark (1440×900) and compact light (390×844, scrolled to
the attention section). Both verified keyboard navigation, shell geometry,
role-sensitive app status, unknown readings and serious/critical axe.
The screenshots show synthetic capacity and app failure, not a real server.

The two targeted production-preview scenarios passed. The preceding dev
server run hit the original 30-second test budget near the last navigation;
the new multi-navigation scenario has a 60-second budget. A subsequent
concurrent build/dev run timed out on cold loading. Final isolated
production-preview execution passed both scenarios without relaxing
individual assertions. Existing canonical visual baselines are unchanged.
