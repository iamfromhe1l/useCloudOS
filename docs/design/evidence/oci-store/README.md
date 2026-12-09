# OCI Store UI evidence

Chromium captures using synthetic application API fixtures: failed and running headless container apps, Store cards, Settings Apps management, and removal confirmation. No real containers or user data were involved.

Each state is captured in compact (390 x 844) and desktop (1440 x 900), light and dark. Qwen reported eight passing browser scenarios; the implementation review inspected representative captures. This is not final independent module acceptance.

## Evidence provenance

The 24 PNGs present at base revision
`93da578a81f0c1d50755e9842a616c78f54df566` are historical repository captures.
They have been retained unchanged: they are not the recovered review archive
and are not claimed as newly captured or independently accepted.

The separately verified review archive was retained in Library with expected SHA-256
`3666524beddf643394460e8af0fd993fda8a18ba0a3cdd48c9d770d7decd784a`.
Its authorized materialization was blocked by HTTP 403 in the new
environment. Its contents, digest and paths could not be reverified here.
No replacement images were generated, and no historical images were
substituted for that archive. The prior local commit was not recovered.

The existing `store-oci-install.spec.ts` was rerun on that base in the new
environment using system Chromium: all eight compact/desktop light/dark
fixture scenarios passed, including the accessibility assertions, management
navigation, and removal with data retention. No evidence screenshots were
captured during this rerun; it does not validate the missing archive or a
real OCI service.
