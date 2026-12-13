# DS3 integration of Files compact accessibility (#96)

Parents: DS3 e034af78b2794a59386110fa6b4478e63dd4ae4b and main a4854240db8b979a1a954a9f7056feb936ca7aed.

The DS3 AppLayout already owns the named keyboard-focusable content region and responsive toolbar. The merge keeps those components and uses that region instead of introducing a nested scroll region. The narrow list layout stacks the decorative icon above the label, preserving short names on one rendered line and the independent actions target. The full longer fixture name remains exposed in the menu and accessible label.

Synthetic standalone Files browser fixture, Chromium, 200% root font size (not native browser zoom). Captures at 390×844 and 1440×900 in both themes. The compact list captures are scrolled to the rows; the through-line captures demonstrate all eight rendered empty-state fragments in one visible viewport after keyboard traversal. Historical #96 captures remain unchanged in their original directory and are not evidence of this merge.

Native signed package install/update, real Debian/systemd and full release qualification were not run.
