# Bounded reference refinement and window portal regression

From 8404fce0f5ceafbaed86410f73619161631ac415. The source JPEG remained
inaccessible to this workspace; this pass follows the root's personal
side-by-side review. No reference originals are committed.

- Greeting reduced to approximately 53px at 1536×961 instead of 72px.
- Differentiated elliptical corner geometry, long soft server silhouette,
  local radial tonal gradients instead of identical hard arcs. All real
  content and focus targets remain normal layout, no clipping mask.
- One flowing top-center wallpaper shape, dark layered bottom-left, brighter
  gradient bottom-right, subdued procedural SVG grain. Light composition
  mirrors the same local vector shapes.
- Used capacity displays validated API used_bytes instead of equating
  unavailable space with used space. No new requests or simulated data.
- Glass is on a non-ancestor AppWindow ::before visual layer. Its content
  ancestor has no backdrop-filter. Existing radius and content clipping
  remain, and the underlay is pointer-inert.
- Actual Files Rename modal opened and canceled with synthetic fixture, no
  mutation request. viewport-relative overlay x=0,y=0 and exact viewport
  size; dialog center errors 0px in both axes.

| View             | Overlay size | Dialog bounds (x,y,w,h) |
| ---------------- | ------------ | ----------------------- |
| Desktop 1536×961 | 1536×961     | 528,355.81,480,249.38   |
| Compact 390×844  | 390×844      | 19.5,305.31,351,233.38  |
| Compact 200%     | 390×844      | 19.5,170.77,351,502.47  |

The Cancel action remains fully reachable. Explicit reduced transparency
leaves underlay blur none; regular underlay blur 28px. Existing shell-level
stacking order retained; the floating bar/Dock are still drawn above the
scrim, not clipped by the content window. No new portal or HostContext API.

Targeted production Chromium 8/8 PASS (Home both themes desktop+compact,
shell two sizes, actual Files portal two sizes); compact 200%, forced colors,
axe and geometry pass. Home unit baseline 7/7 and new actual used-byte
regression 1/1 PASS; scoped lint PASS. Core initial JS gzip 146.7/150 KiB,
CSS 16.1/40, fonts 73/150. Existing Core production build plus Files frontend
build, existing loopback Vite preview and system Chromium; no real host data
or signed installation. No full matrix repeated. Integrated B2 Files portal
retest remains for B2 after merge.

Visual verdict is not accepted yet. Based on observed output, the root's
specific mismatches have been addressed; lower route tiles intentionally
remain truthful and use only installed application links.
