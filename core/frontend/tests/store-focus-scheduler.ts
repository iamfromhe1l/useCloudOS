import { defaultScheduler, notifyManager } from '@tanstack/react-query'

// Loaded only in this test's isolated Vite page. Hold observer notifications
// without delaying the POST promise, Radix events or React's own scheduling.
export function holdNotifications() {
  const queue: (() => void)[] = []
  notifyManager.setScheduler((run) => queue.push(run))
  window.addEventListener(
    'release-observers',
    () => {
      notifyManager.setScheduler(defaultScheduler)
      queue.forEach((run) => run())
    },
    { once: true },
  )
}
