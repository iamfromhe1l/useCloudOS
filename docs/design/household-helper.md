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
