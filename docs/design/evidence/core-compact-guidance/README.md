# Core guidance visual review

[Before](before) at `e8d291cd8332030a8ea7ce28eae3cec389724cb2`. [After](after) installation, network and account at `644e2081d6194fa9e096c7f83e4bcbbb9ba0805b`, and final diagnostic screenshots at `19a8929cb5500d5ca69af9da19b7b344a7e2eaa1`. Later edits leave the other three surfaces unchanged.

Chromium 158.0.8127.0 on Dot cloud with synthetic API responses. Desktop 1440 × 900, compact 390 × 844. Match filenames across the two directories.

- manual — Control Center installation guidance by browser and device, both themes and sizes.
- guide — Settings Network, desktop dark and compact light, local HTTP with a secure browser context.
- dark-desktop and light-compact — Account security, expiry and last activity.
- confirmed — expanded developer diagnostics and the exact local copy preview, both sizes in dark mode.

The original account test captured its screenshot before a later race between two partial responses (23/24 passed). It now waits for the calendar response and enabled refresh control before proceeding. Updated installation, account, network and diagnostic checks passed 24/24. Developer steps and doubled root text passed 8/8, with 2/2 final copy checks after the capture helper change. Keyboard and axe run in the scoped browser specs. Text scaling is not native browser zoom.

These screenshots are review evidence only. No real account, live HTTPS setup, native installation, update, or actual session changes were exercised.

## Diagnostic feedback

The final confirmed screenshots replace the earlier review captures from `432d69705a18155926ca3a3fd0243ec96a9822cc`. The added stale-denied screenshots show a blocked copy. Chromium passed 4/4 copy and reflow cases, including axe at doubled root text. Before any capture helper scrolls, the tests require the entire feedback message in the viewport, at least 95% of the copy button visible and keyboard focus retained. The component scrolls the group only while the button is focused.
