# Restore copy destination

Synthetic Chromium review captures. No golden images or user data. Verify here with `sha256sum -c SHA256SUMS`.

- **Before and after** use the manual copy editor in `nested-copy.pw.ts` on main `5c3e2a05b5b6552ada93244c892cb3cfce45d8ba` and this change, with the same production Core shell and fixture.
- **Empty and review** come from `nested-destination.pw.ts`. Open Browse Shared, navigate to page two of 101 folders, then enter Этаж and 3. Selecting this empty folder does not create a copy. Review copy sends the existing explicit preview for `Этаж/3/Restored-Receipt.pdf`.
- **Small, compact, medium and desktop** show an explicit search in the current folder at widths 320, 390, 768 and 1440. Root uses 200% root text at width 320. Zoom uses actual Chromium 200% page zoom at physical width 320 (160 CSS pixels). Forced colors captures show keyboard focus on the long result. The browser checks run with reduced motion, assert no horizontal overflow, run axe and verify Escape returns focus to Browse Shared.
- The images use the built Backup module and synthetic HTTP responses. They do not establish server authorization. The existing transfer still requires Files to check the destination at preview and creation.
