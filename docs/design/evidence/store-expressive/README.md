# Store review evidence

Chromium 156.0.8078.79 opened the Core Store with synthetic same-origin fixtures. Compact is 390 × 844 and desktop is 1440 × 900. No package was installed. These are local review images only.

| Files                                                               | Source                                                                                                                                                                                                                  |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| before/ catalog and details                                         | 0df7036f3dacca6f2449f4fa43457d6124be6ea9, original navigation fixture                                                                                                                                                   |
| after/ catalog and details                                          | 3e5132faf4204084c65347951cb8805df2b6aa81, exact Store patch transplanted as fca57e019253070657c6c5a3b7af2826110fc1a1 on 7bf49c8b8f4e8996e60cb158f49c57dfb0adb7c9. All eight match the later dialog suite byte for byte. |
| after/ install, consent, pending, unknown and all other directories | 67f07db2273dc4bd81793d38fc0477c4434470a3 dialog layout. The subsequent receipt focus correction affects only interrupted first installs, outside these captures.                                                        |

The initial screens use store-material.cases.ts with the same manifest fixtures. The standard update sequence uses store-updates.spec.ts. The enlarged unsigned update in store-dialog-reflow.ts uses a held response and one synthetic submission. Browser zoom uses Chromium's 200% preference with innerWidth checked at 195 CSS pixels. Forced root uses 200% root text with forced colors and reduced motion. Review shows keyboard focus on Cancel after traversing the permission list in store-install-decision.spec.ts.

Run `sha256sum -c SHA256SUMS` here to verify every PNG. The source archives are Store-3e5132fa.zip (744312da53f355b78afbb3292aca8f07e3f4b4b3d1b9d73f5e1b60e86665a53f) and Store-dialog-67f07db2.zip (bf0f8a7420a92dbfac6f64ea5e0b3e08ddc4c0570c3d9dfd5f731e5a550b95ff).
