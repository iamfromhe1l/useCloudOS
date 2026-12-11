# C review: forced-color selectable PillButton

The generic `.pill-button:not(:disabled)` now supplies the paired system
foreground/background without reserving a 1px edge for selectable buttons.
The existing selectable rule reserves a 3px solid edge before selection; the
selected state changes it to 3px double without changing geometry. No Backup or
Files-specific override.

Actual compiled independent SDK fixture in Chromium 156.0.8078.79, forced
colors, real Tab/Space/Shift+Tab. Both focused states measure 157.171875 × 44px,
3px border, #fff on #000 system colors; selected-unfocused retains its distinct
double edge and loses its external focus ring. Toggle back equals initial
geometry. UI build and targeted lint passed.

Reproduction: build UI + fixture as in parent README, serve on loopback,
then run `GEOMETRY_FIXTURE_URL=http://127.0.0.1:4186
node packages/ui/test/geometry-selectable-forced.mjs /tmp/selectable-evidence`.
Historical screenshots in parent evidence remain unchanged.
