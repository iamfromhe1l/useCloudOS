# Shape

| Role               | Radius                        | Use                                               |
| ------------------ | ----------------------------- | ------------------------------------------------- |
| xs                 | 6px                           | Small technical/control details                   |
| small              | 8px                           | Menu items, efficient file/service rows           |
| medium             | 12px                          | Buttons, inputs, icon tiles, menus                |
| large              | 20px                          | Tonal groups, metric surfaces                     |
| extra-large/window | 28px                          | Application windows and major surfaces            |
| expressive         | 32px / asymmetric 12px corner | Desktop identity or empty state                   |
| full               | 999px                         | Chips, segmented selectors, compact shell modules |

Tokens live in @usecloud/theme/styles/tokens.css. Primary action and icon-only controls use full radius; supporting actions use
medium radius. Use the expressive role once in a meaningful group. Compact windows lose outer floating radius, not interior shape.

Geometry refinement: see [DS3 geometry and application layout contract](ds3-geometry-contract.md)
for semantic inset relationships and the public grid API.
