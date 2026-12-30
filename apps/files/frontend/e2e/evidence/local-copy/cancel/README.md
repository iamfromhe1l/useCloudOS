# Cancel during local SHA-256

Synthetic Chromium, 844 px tall, light and dark. Check file → Choose copy → Tab → Enter. The test holds the browser digest after computation to keep Cancel on screen.

- red — c944811bb4a9be05faf74d478e049443b3b2a5f7 with the new test, Vite dev. Visible fractions at 320, 768 and 1440 px were 0.3274, 0.3331 and 0.6982 in both themes.
- green — same Vite fixture with the focused button scrolled into view.
- prod — same synthetic host with built Files JS and CSS. The separate gateway test covers protected reads.
- root and zoom — 320 px with doubled root font or 200% browser zoom (160 CSS px), forced colors and reduced motion.

The regression requires full visibility of Cancel and the returning Choose copy button. The delayed result is released after cancellation. Verify with `sha256sum -c SHA256SUMS`.
