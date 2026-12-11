# UC-113 B · Settings Family presentation

Historical Storybook checkpoint. The component now lives in the Family feature; see the [integrated Settings entry](../family-settings-integrated/README.md). The original captures are unchanged.

The isolated Storybook entry **Settings / Family (synthetic) → Preview**
uses invented existing accounts and a fixture-controlled confirmation
result. No production Settings route, Core API client, account change,
permissions or global Settings navigation was introduced.

## Handoff

`core/frontend/src/widgets/family-settings/index.ts` exports
`FamilySettings`, `FamilySettingsProps`, `FamilyAccountsState` and
`FamilyAccount`. The controlled list shape `{id,name,member}` follows the
confirmed [Core contract at 31ee772](https://github.com/iamfromhe1l/useCloudOS/blob/31ee772b21d57cc3b5e5531ec92a2dd76994ad82/apps/files/FAMILY-FOUNDATION.md).
The parent must obtain the authenticated active administrator's confirmed
list and translate explicit enroll/exclude intents using the approved Core
interface. The widget itself determines neither identity nor access.
It waits for confirmed state; unavailable/empty/pending/error are distinct.
Cancel emits no change; confirm emits only an account ID to the supplied
callback. The fixture updates only local fictional display data.

Enrollment is not folder sharing. Exclusion ends family access, not the
account or document lifecycle. As approved by the owner on December 11,
re-enrolling the same existing account is intended to regain its own
personal documents, not the previously shared grants; a different/new
account does not inherit them. The UI explicitly labels document access
and Backup as unverified here. This is intended behavior pending integration,
not a claim of actual lifecycle restoration.

## Actual synthetic browser evidence

Four profiles: compact 390×844 and desktop 1440×900, light/dark. Keyboard
confirm/cancel, focus return, enroll/exclude/re-enroll, change failure,
unavailable/empty and retry. Scoped axe: zero violations; no nonlocal,
API or mutation requests.

| State | Compact light | Compact dark | Desktop light | Desktop dark |
| --- | --- | --- | --- | --- |
| members | [PNG](members-compact-light.png) | [PNG](members-compact-dark.png) | [PNG](members-desktop-light.png) | [PNG](members-desktop-dark.png) |
| exclude-confirmation | [PNG](exclude-confirmation-compact-light.png) | [PNG](exclude-confirmation-compact-dark.png) | [PNG](exclude-confirmation-desktop-light.png) | [PNG](exclude-confirmation-desktop-dark.png) |
| enroll-confirmation | [PNG](enroll-confirmation-compact-light.png) | [PNG](enroll-confirmation-compact-dark.png) | [PNG](enroll-confirmation-desktop-light.png) | [PNG](enroll-confirmation-desktop-dark.png) |
| change-error | [PNG](change-error-compact-light.png) | [PNG](change-error-compact-dark.png) | [PNG](change-error-desktop-light.png) | [PNG](change-error-desktop-dark.png) |
| unavailable | [PNG](unavailable-compact-light.png) | [PNG](unavailable-compact-dark.png) | [PNG](unavailable-desktop-light.png) | [PNG](unavailable-desktop-dark.png) |
| empty | [PNG](empty-compact-light.png) | [PNG](empty-compact-dark.png) | [PNG](empty-desktop-light.png) | [PNG](empty-desktop-dark.png) |

Reproduction:

```sh
npm run build:shared
npm run typecheck -w @usecloud/core-frontend
npm run test -w @usecloud/core-frontend -- src/widgets/family-settings/FamilySettings.test.tsx
STORYBOOK_DISABLE_TELEMETRY=1 npm run storybook:build -w @usecloud/core-frontend
USECLOUD_CHROMIUM=/usr/bin/chromium npm run visual:test -w @usecloud/core-frontend -- --config playwright.family-settings.config.ts --project=compact --project=desktop --workers=2
```

2/2 scoped unit, 4/4 Chromium, build, typecheck and scoped format/lint.
No actual account lifecycle, device, authorization, document availability or
Backup verification. This package is for the unified UC-113 integration,
not a separate PR or release.
