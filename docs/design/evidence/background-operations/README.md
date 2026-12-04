# Background Operations: проверка интерфейса

Коммит со снятым интерфейсом: [`8ccc041b`](https://github.com/iamfromhe1l/useCloudOS/commit/8ccc041b5993386b9a6e5a6cf3bb6b34f41a5c72).
144 PNG из настоящего Chromium: 16 сценариев Backup и 20 сценариев Store, каждый в четырёх вариантах.
Desktop: 1440 × 900. Compact: 390 × 844. На снимках тестовые данные и синтетические HTTP-ответы; это не запись приёмки на Debian.

## Backup

| Состояние | Desktop светлая | Desktop тёмная | Compact светлая | Compact тёмная |
| --- | --- | --- | --- | --- |
| Activity cancelled | [PNG](backup/activity-cancelled-desktop-light.png) | [PNG](backup/activity-cancelled-desktop-dark.png) | [PNG](backup/activity-cancelled-compact-light.png) | [PNG](backup/activity-cancelled-compact-dark.png) |
| Activity interrupted | [PNG](backup/activity-interrupted-desktop-light.png) | [PNG](backup/activity-interrupted-desktop-dark.png) | [PNG](backup/activity-interrupted-compact-light.png) | [PNG](backup/activity-interrupted-compact-dark.png) |
| Перенос длинного сообщения | [PNG](backup/activity-long-label-desktop-light.png) | [PNG](backup/activity-long-label-desktop-dark.png) | [PNG](backup/activity-long-label-compact-light.png) | [PNG](backup/activity-long-label-compact-dark.png) |
| Операция выполняется | [PNG](backup/activity-running-desktop-light.png) | [PNG](backup/activity-running-desktop-dark.png) | [PNG](backup/activity-running-compact-light.png) | [PNG](backup/activity-running-compact-dark.png) |
| Плановый сбой только в Activity | [PNG](backup/activity-scheduled-failed-desktop-light.png) | [PNG](backup/activity-scheduled-failed-desktop-dark.png) | [PNG](backup/activity-scheduled-failed-compact-light.png) | [PNG](backup/activity-scheduled-failed-compact-dark.png) |
| Activity skipped | [PNG](backup/activity-skipped-desktop-light.png) | [PNG](backup/activity-skipped-desktop-dark.png) | [PNG](backup/activity-skipped-compact-light.png) | [PNG](backup/activity-skipped-compact-dark.png) |
| Activity succeeded | [PNG](backup/activity-succeeded-desktop-light.png) | [PNG](backup/activity-succeeded-desktop-dark.png) | [PNG](backup/activity-succeeded-compact-light.png) | [PNG](backup/activity-succeeded-compact-dark.png) |
| Статус неизвестен | [PNG](backup/activity-unknown-desktop-light.png) | [PNG](backup/activity-unknown-desktop-dark.png) | [PNG](backup/activity-unknown-compact-light.png) | [PNG](backup/activity-unknown-compact-dark.png) |
| Подтверждение снимка | [PNG](backup/progress-finalizing-desktop-light.png) | [PNG](backup/progress-finalizing-desktop-dark.png) | [PNG](backup/progress-finalizing-compact-light.png) | [PNG](backup/progress-finalizing-compact-dark.png) |
| Проверка целостности | [PNG](backup/progress-integrity-desktop-light.png) | [PNG](backup/progress-integrity-desktop-dark.png) | [PNG](backup/progress-integrity-compact-light.png) | [PNG](backup/progress-integrity-compact-dark.png) |
| Измеряемый прогресс | [PNG](backup/progress-measured-desktop-light.png) | [PNG](backup/progress-measured-desktop-dark.png) | [PNG](backup/progress-measured-compact-light.png) | [PNG](backup/progress-measured-compact-dark.png) |
| Подготовка | [PNG](backup/progress-preparing-desktop-light.png) | [PNG](backup/progress-preparing-desktop-dark.png) | [PNG](backup/progress-preparing-compact-light.png) | [PNG](backup/progress-preparing-compact-dark.png) |
| Запись | [PNG](backup/progress-writing-desktop-light.png) | [PNG](backup/progress-writing-desktop-dark.png) | [PNG](backup/progress-writing-compact-light.png) | [PNG](backup/progress-writing-compact-dark.png) |
| Restore при недоступном состоянии | [PNG](backup/restore-503-desktop-light.png) | [PNG](backup/restore-503-desktop-dark.png) | [PNG](backup/restore-503-compact-light.png) | [PNG](backup/restore-503-compact-dark.png) |
| Restore во время копирования | [PNG](backup/restore-running-desktop-light.png) | [PNG](backup/restore-running-desktop-dark.png) | [PNG](backup/restore-running-compact-light.png) | [PNG](backup/restore-running-compact-dark.png) |
| Пробное восстановление при временном 503 | [PNG](backup/restore-trial-503-desktop-light.png) | [PNG](backup/restore-trial-503-desktop-dark.png) | [PNG](backup/restore-trial-503-compact-light.png) | [PNG](backup/restore-trial-503-compact-dark.png) |

## Store

| Состояние | Desktop светлая | Desktop тёмная | Compact светлая | Compact тёмная |
| --- | --- | --- | --- | --- |
| Changed package | [PNG](store/changed-package-desktop-light.png) | [PNG](store/changed-package-desktop-dark.png) | [PNG](store/changed-package-compact-light.png) | [PNG](store/changed-package-compact-dark.png) |
| Проверка пакета | [PNG](store/checking-package-desktop-light.png) | [PNG](store/checking-package-desktop-dark.png) | [PNG](store/checking-package-compact-light.png) | [PNG](store/checking-package-compact-dark.png) |
| Consent | [PNG](store/consent-desktop-light.png) | [PNG](store/consent-desktop-dark.png) | [PNG](store/consent-compact-light.png) | [PNG](store/consent-compact-dark.png) |
| Discovery | [PNG](store/discovery-desktop-light.png) | [PNG](store/discovery-desktop-dark.png) | [PNG](store/discovery-compact-light.png) | [PNG](store/discovery-compact-dark.png) |
| Откат после повторного открытия | [PNG](store/frontend-rollback-desktop-light.png) | [PNG](store/frontend-rollback-desktop-dark.png) | [PNG](store/frontend-rollback-compact-light.png) | [PNG](store/frontend-rollback-compact-dark.png) |
| Успешное обновление в истории | [PNG](store/history-data-desktop-light.png) | [PNG](store/history-data-desktop-dark.png) | [PNG](store/history-data-compact-light.png) | [PNG](store/history-data-compact-dark.png) |
| Пустая история | [PNG](store/history-empty-desktop-light.png) | [PNG](store/history-empty-desktop-dark.png) | [PNG](store/history-empty-compact-light.png) | [PNG](store/history-empty-compact-dark.png) |
| История недоступна | [PNG](store/history-error-desktop-light.png) | [PNG](store/history-error-desktop-dark.png) | [PNG](store/history-error-compact-light.png) | [PNG](store/history-error-compact-dark.png) |
| Загрузка истории | [PNG](store/history-loading-desktop-light.png) | [PNG](store/history-loading-desktop-dark.png) | [PNG](store/history-loading-compact-light.png) | [PNG](store/history-loading-compact-dark.png) |
| Необходимо восстановление | [PNG](store/history-recovery-desktop-light.png) | [PNG](store/history-recovery-desktop-dark.png) | [PNG](store/history-recovery-compact-light.png) | [PNG](store/history-recovery-compact-dark.png) |
| Отказ в истории | [PNG](store/history-rejected-desktop-light.png) | [PNG](store/history-rejected-desktop-dark.png) | [PNG](store/history-rejected-compact-light.png) | [PNG](store/history-rejected-compact-dark.png) |
| Откат в истории | [PNG](store/history-rollback-desktop-light.png) | [PNG](store/history-rollback-desktop-dark.png) | [PNG](store/history-rollback-compact-light.png) | [PNG](store/history-rollback-compact-dark.png) |
| Обновление в процессе | [PNG](store/pending-desktop-light.png) | [PNG](store/pending-desktop-dark.png) | [PNG](store/pending-compact-light.png) | [PNG](store/pending-compact-dark.png) |
| Recovery required | [PNG](store/recovery-required-desktop-light.png) | [PNG](store/recovery-required-desktop-dark.png) | [PNG](store/recovery-required-compact-light.png) | [PNG](store/recovery-required-compact-dark.png) |
| Rejected | [PNG](store/rejected-desktop-light.png) | [PNG](store/rejected-desktop-dark.png) | [PNG](store/rejected-compact-light.png) | [PNG](store/rejected-compact-dark.png) |
| Rolled back | [PNG](store/rolled-back-desktop-light.png) | [PNG](store/rolled-back-desktop-dark.png) | [PNG](store/rolled-back-compact-light.png) | [PNG](store/rolled-back-compact-dark.png) |
| Snapshot changed | [PNG](store/snapshot-changed-desktop-light.png) | [PNG](store/snapshot-changed-desktop-dark.png) | [PNG](store/snapshot-changed-compact-light.png) | [PNG](store/snapshot-changed-compact-dark.png) |
| Stale | [PNG](store/stale-desktop-light.png) | [PNG](store/stale-desktop-dark.png) | [PNG](store/stale-compact-light.png) | [PNG](store/stale-compact-dark.png) |
| Success | [PNG](store/success-desktop-light.png) | [PNG](store/success-desktop-dark.png) | [PNG](store/success-compact-light.png) | [PNG](store/success-compact-dark.png) |
| Unknown | [PNG](store/unknown-desktop-light.png) | [PNG](store/unknown-desktop-dark.png) | [PNG](store/unknown-compact-light.png) | [PNG](store/unknown-compact-dark.png) |
