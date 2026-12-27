# Control Center installation guidance

Source 3d536c5f8d68594eb9f49fa15a13fe440ec9027b. Local Chromium, synthetic API and browser events, desktop 1440×900 and compact 390×844 in both themes. The manual and dismissed captures show keyboard focus. These are functional evidence only, separate from canonical CI references.

Open Control Center → How to install useCloudOS. The disclosure describes possible menu entries without inferring browser support. In insecure contexts it also suggests asking the owner for HTTPS. A real browser offer replaces the disclosure until used. Cancellation or failure opens the instructions. Acceptance does not confirm installation. Standalone mode or appinstalled suppresses the entry. Connection to the server is still required. No service worker or offline data storage.

Run tests/install-shell.spec.ts via Playwright with INSTALL_EVIDENCE set to an absolute output directory to capture. Tests cover keyboard, serious/critical axe findings, insecure context, both standalone signals, dismissal, failed prompt, acceptance and installation. Physical devices and native installation were not exercised.

Menu guidance follows [Safari on iPhone](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/27/ios/27), [Android Chrome](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en) and [desktop Chrome](https://support.google.com/chrome/answer/9658361?hl=en&co=GENIE.Platform%3DDesktop). See [prompt lifecycle](https://web.dev/learn/pwa/installation-prompt) and [secure contexts for installability](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable).
