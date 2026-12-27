# Files session verification · 78b7ccf + 858ef4f

Archived output from the existing synthetic Chromium run completed 2026-12-27 14:48:54 UTC. No tests were rerun during export.

- Core #144 — `78b7ccf6167d9765b5f17b67acb13f36d7b242c2`
- Files #146 — `858ef4f40dd3cd911fd3b7afc4f9343d8aaa70a3`
- Verification spec — `7fdcc60042430a4cc2e8d5bde0fc309f18c43ca7`

Core ran through the local Vite development entry point on port 5173. The fixture served a separately built Files frontend from the Files checkout exported to /tmp/m144. No combined merge commit was used. The archived spec and both helper files match the spec commit and Core commit respectively, byte for byte. The CJS configuration records the actual local paths. The command selected compact Chromium (390 × 844) and one worker.

```sh
node_modules/.bin/playwright test -c /tmp/m144/verify.cjs --project=compact --workers=1
```

All three cases passed in 12.2 seconds. The first move response was released while the session GET was still held. Only One.txt produced a move POST before and after releasing the session response. Changed subject and changed role returned to Home. Unchanged identity reopened Files. The dialog logged a null aria-hidden attribute in each case. These checks cover synthetic browser behavior only.

chromium.txt is the unedited 144compatjoint log. last-run.json is the corresponding Playwright .last-run.json. Verify the exported files from this directory with `sha256sum -c SHA256SUMS`.
