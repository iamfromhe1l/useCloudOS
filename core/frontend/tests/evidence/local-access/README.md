# Local access in Settings

Source 91e345e4fe5a8711a28ed1df56a61a136e9982b1. Local Chromium, synthetic API, desktop 1440×900 and compact 390×844. Run settings-friendly-ux.spec.ts with USECLOUD_SETTINGS_EVIDENCE set to an absolute folder. The phone guide captures include keyboard focus.

Settings → Network displays only the current origin (no URL path, query or fragment), protocol, browser context and last session check. The existing session gate handles offline and reconnect. The local browser fixture uses loopback HTTP. An isolated model test covers HTTPS, independent security signals and unknown state. Browser tests also simulate absent and negative security signals, and pause session revalidation. No physical device, LAN reachability, certificate validation, real HTTPS or remote access was tested.

[Secure contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts) can include loopback. [Browser online status](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/onLine) does not prove server connectivity. [Installation support](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable) depends on browser and platform.
