# Files: индикатор сортировки и пустое хранилище — проверка интерфейса

Коммит с интерфейсом: [`eefc7a8`](https://github.com/iamfromhe1l/useCloudOS/commit/eefc7a884533f167de29a9a4dda2a0d2743f7b7d).
8 PNG из настоящего Chromium: 2 состояния, каждое в четырёх вариантах.
Desktop: 1440 × 900. Compact: 390 × 844. На снимках тестовые данные и синтетические HTTP-ответы; это не запись приёмки на Debian.

Индикатор активного столбца сортировки виден только на Desktop: компактная раскладка скрывает заголовок столбцов по договору дизайна, а состояние сортировки передаётся скрытым описанием для скринридеров (`aria-describedby`) на любой ширине. Пустое состояние только для чтения объясняет, что файлы нельзя добавить, и не предлагает загрузку.

## Состояния

| Состояние | Desktop светлая | Desktop тёмная | Compact светлая | Compact тёмная |
| --- | --- | --- | --- | --- |
| Активный столбец Name со стрелкой | [PNG](sort-name-desktop-light.png) | [PNG](sort-name-desktop-dark.png) | [PNG](sort-name-compact-light.png) | [PNG](sort-name-compact-dark.png) |
| Пустое хранилище только для чтения | [PNG](empty-readonly-desktop-light.png) | [PNG](empty-readonly-desktop-dark.png) | [PNG](empty-readonly-compact-light.png) | [PNG](empty-readonly-compact-dark.png) |