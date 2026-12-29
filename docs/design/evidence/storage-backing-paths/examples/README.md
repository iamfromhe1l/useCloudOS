# Representative disk paths

The synthetic diamond has two routes through sda2 and sda3 to the same disk, sda. The UI shows one shortest route. Both chain headings now say “Example path” even when the inventory resolves to a single disk.

- Before uses production build `685bced0b4c85e610b7fe770266c9956097574b4`. The four diamond captures precede the failing heading assertion. Eight narrow captures show the broken words before correction. Other before images are referenced from the original evidence without copying them.
- After uses the production build in this commit. SHA-256 of the binary Git diff for StoragePaths.tsx and storage-backing.ts is `89c58e80c46dc15f48572032270ce98012aa01e94d5c0ee7e44765799303e658`.
- Chromium 156.0.8078.79, synthetic inventory, Settings → Storage → View devices → Disk paths. The [original profile definitions](../README.md) apply, including separate root text scaling and Chromium browser zoom. Unchanged frames are excluded. These are local review captures.

Run `sha256sum -c SHA256SUMS.before` and `sha256sum -c SHA256SUMS.after` here.

The narrow case shares nvme0n1 and also encounters unresolved loop0. At 320 px the summary uses the icon space for the full identifier and warning. Files marked `active` use forced colors and `none` use the normal palette. Root doubles text size and zoom uses Chromium at 200% (160 CSS px). DOM ranges check entire words and identifiers in the expanded disclosure. Both incomplete coverage and the shared disk remain explicit.

Of eight collapsed controls, seven matched byte for byte. The light desktop distinct control differed at 13 pixels from the original capture and matched the intermediate label-only build byte for byte. The collapsed control has no shared disk icon or visible chain. Its original capture remains unchanged.
