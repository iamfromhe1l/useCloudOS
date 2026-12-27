# UC-1227 mobile shell

Chromium at 390×844 and 1440×900 with the project’s synthetic Core responses. Set MOBILE_EVIDENCE to capture the connection and install states in mobile-shell.spec.ts. The install event is simulated. A native browser decides whether to make an offer. The manifest uses the existing Material Symbols rounded cloud (Google, Apache-2.0) on the default forest palette.

Start at Home, enter Control Center and choose Install useCloudOS if offered. Launching from the OS starts at the same origin's root through the usual session gate. The loaded shell covers old readings on browser connection loss. Reconnection checks the session, then refreshes active shell readings. Failed module downloads support manual reload of the same URL.

The captures cover the in-page offer and disconnected state. Native installation and HTTPS were not exercised. A cold launch requires the server. There is no service worker or offline copy of application data.

## Reconnect review

Source 1dd022856083c2a0d52122fab5a92ddf83f1d7fd. The desktop and compact waiting captures show Retry after a simulated session 503 while the new Device info response is held. The timeout captures show the retry action after 15 seconds. Both the session and readings tests release stale responses after recovery and check the route and new hostname.

A changed account ID or role discards the running document and query cache and starts a fresh session check at Home. The two identity tests check the old document marker, previous hostname and Settings window are gone. A 401 returns to sign-in. An unchanged identity keeps the original route. No real accounts or server operations were used.
