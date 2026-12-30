# CPU and RAM observation

Local production builds in Chromium. All values and identities are synthetic. Images are review evidence only.

- Before uses 1f2b617b27b4e4a7eaffb251bd1394080ea0f421. The matching current views use the same Home fixture and 12.4% CPU. Compact and narrow enter through Technical details, medium and desktop through System resources. Technical captures center the server widget as in the existing Home visual test.
- Widths are 320 (narrow), 390 (compact), 768 (medium) and 1440 (desktop). Additional root and zoom captures use physical width 320 with doubled root text or Chromium page zoom at 200% (160 CSS pixels). Forced colors and reduced motion are exercised independently of the theme.
- The scripted timeline starts **after** the initial 99% CPU response. It receives 12%, encounters HTTP 503 including the existing retry, and then receives 30%. RAM stays at 37.5%. Times are local browser receipt or gap detection times under a synthetic clock. A gap indicates a failed fetch or at least 15 seconds without a new result. The API does not expose the sampling timestamp.
- Stopping freezes the timeline only. Current readings keep their existing schedule while a consumer is visible. A new observation, dismissal, loss of visibility or change of confirmed account or role discards the previous timeline. There is no server session generation field.
- Reproduce the checks through `tests/resource-visibility.spec.ts` in the Core frontend. The normal, root and zoom scenarios capture idle, stopped, timeline and forced states. Verify the checked-in captures with `sha256sum -c SHA256SUMS` here.
