# Memos · Store candidate review

Chromium 156.0.8078.79 with reduced motion, en-US and UTC. Local Vite production
builds, synthetic administrator and intercepted HTTP only. Review evidence,
independent of the visual test baselines.

- Before uses a0d0fb6e8cfe05bd6b42844aae1551754680f488. After uses the frontend
  in this commit. Both show Store → Recipes → Explore projects with keyboard
  focus on the last collapsed project (Jellyfin before and Memos after).
- Checked shows the result of the explicit Check evidence action. Details shows
  the expanded metadata scrolled to the manifest digest. Blockers shows the
  same dialog scrolled to the two reasons installation is blocked.
- Desktop is 1440×900 and compact is 390×844. Root uses 320×844 with 200% root
  text. Zoom uses 320×844 and Chromium's 200% page zoom (verified width 160
  CSS pixels and devicePixelRatio 2). Each profile includes light and dark.

The synthetic response in ../../memos-response.json uses release metadata and
the three SHA-256 values calculated from the committed index, amd64 and linked
manifest bytes in 0443533eb3d5e12d407e11ee6a0da7ceeb771740. No registry,
upstream login, image, running service, backup or protected backend was tested.
