# UC-066 · Household helper Storybook prototype

This is a standalone Storybook experiment, not a production route or an AI
assistant. The component searches exactly three fixed synthetic cards using
case-insensitive, punctuation-normalized English and Russian phrase aliases.
Matching is whole-phrase and deterministic; multiple matches use the authored
card order, editing clears previous results, and no match gives an explicit empty response. No text is interpreted
as an instruction, sent anywhere, persisted, or used to execute an action.

Examples: free space / свободное место, last Backup / последний бэкап,
app status / статус приложений. All example capacities, times and statuses
are fixture values, not live system facts. A completed example backup does not
imply a tested restore. Unknown example app status is explicitly unknown.

The prototype uses existing TextField, PillButton and TonalSurface components,
form submission, keyboard-operable examples, and a polite result announcement.
No model, MCP, live API, command/terminal, app action, network request,
permission, filesystem, user data, or product integration is introduced.

[Browser evidence](evidence/household-helper/README.md) is from the local
Storybook story only. Product placement and real data access are outside scope.

## Optional product search

Control Center now offers an explicitly opened household command search.
The original fixed English/Russian phrase matcher is shared; the example
values remain Storybook-only. Production reads the existing Control Center
capacity/registry responses, not new endpoints. It offers Settings → Storage,
admin-only Settings → Apps. Backup time and an authorized destination are
not inferred: the existing registry response does not bind effective permissions
to a participant, so the search offers no Backup link. No Backup API is queried. Invalid/unavailable readings are
unknown; no failed registry entries is not a health check.

Queries are local component state, cleared when the disclosure closes.
Results only navigate on an explicit activation; no model, network request
from the search itself, shell, command execution, mutation, history or
additional permission. The native server and real backup remain NOT RUN.
