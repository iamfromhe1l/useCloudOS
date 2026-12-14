# Fresh Store install decision

Exact baseline `09996221e8077597a4932fab14f1d5760a3ae0c8`.
Earlier #67 / #72 cover catalog detail and access explanations; #112 covers
the first-app guide. The remaining gap is direct fresh-install consent:
opening Install from the catalog on baseline Chromium compact dark failed
the assertion that the selected package source was displayed. The same
review omitted declared author and size/unknown resource information.

Real built Core frontend with synthetic HTTP responses only. The catalog
fixture is a fictional verified OCI package with a reported 1 MiB archive,
pinned fictional image, and ordinary declared permissions. The sideload
fixture is an unsigned Files manifest with no reported size; the only POST
allowed is the existing inspect endpoint returning a synthetic response.
No install or permission mutation, external request or image pull occurred.

Final browser scenario: compact 390×844 and desktop 1440×900, light/dark,
4/4 PASS. Each case checks source, trust, version, permissions, known/unknown
resources, bounded dialog and axe serious/critical; sequential Tab reaches
Confirm then Cancel without invoking install; Escape cancels local review.
Focus returns to the actual triggers, and no mutation or external request
was observed. The captures are evidence, not canonical visual baselines.

Targeted unit: InstallDecisionSummary, CatalogDetail and StoreApp, 17/17 PASS.
Core production build PASS; bundle budget 147.5 KiB JS gzip (150 KiB limit),
16.8 KiB CSS and 73.0 KiB locale fonts. Update behavior was not changed.
The existing Storage frontend browser gate now includes the new spec.

Native installation, actual publisher verification, network/OCI pull,
resource consumption and release: NOT RUN.
