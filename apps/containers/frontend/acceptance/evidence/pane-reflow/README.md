# Containers pane reflow review

Source commit 61a1856baa4d61d8f47d01fe9dc2730dff3b96c9 includes accepted integration 5cfc7af. Chromium opened the Core route /apps/containers and loaded the built Containers bundle. The acceptance fixture supplied synthetic service and resource responses. The outer shell is the integration shell at this commit.

Standard captures use 1440×900 and 390×844 in dark and light. Additional desktop forced-colors captures use an actual app workspace constrained to 883 CSS pixels after crossing 877 pixels, 200% root text and reduced motion. The scenario activates the neighboring service by keyboard, crosses the split boundary, verifies focus recovery, checks Stats width and exercises native Back and Forward.

Run apps/containers/frontend/acceptance/surfaces.pw.ts after building the app, with CONTAINERS_BROWSER_EVIDENCE set to the capture directory.
