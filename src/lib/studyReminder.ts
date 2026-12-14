/** Fixed id for the single daily study reminder. */
export const STUDY_REMINDER_ID = 1001

const ENABLED_KEY = 'notification_enabled'
const TIME_KEY = 'notification_time'

async function notificationsAvailable(): Promise<boolean> {
  if (typeof window === 'undefined') return false
  const { Capacitor } = await import('@capacitor/core')
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('LocalNotifications')
}

export async function isStudyReminderSupported(): Promise<boolean> {
  return notificationsAvailable()
}

function parseTime(time: string): { hour: number; minute: number } {
  const [h, m] = time.split(':').map(Number)
  return {
    hour: Number.isFinite(h) ? Math.min(23, Math.max(0, h)) : 9,
    minute: Number.isFinite(m) ? Math.min(59, Math.max(0, m)) : 0,
  }
}

function reminderBody(): string {
  const lang = typeof window !== 'undefined' ? localStorage.getItem('app_language') : 'ko'
  return lang === 'en'
    ? 'Your words are waiting for review 📚'
    : '오늘 복습할 단어가 기다리고 있어요 📚'
}

async function cancelScheduled(): Promise<void> {
  const { LocalNotifications } = await import('@capacitor/local-notifications')
  try {
    await LocalNotifications.cancel({ notifications: [{ id: STUDY_REMINDER_ID }] })
  } catch {
    // Nothing scheduled
  }
}

/**
 * Request permission and schedule a daily reminder.
 * Returns false if permission is denied or the plugin is unavailable.
 */
export async function enableReminder(time: string): Promise<boolean> {
  if (!(await notificationsAvailable())) return false

  const { LocalNotifications } = await import('@capacitor/local-notifications')
  const perm = await LocalNotifications.requestPermissions()
  if (perm.display !== 'granted') return false

  const { hour, minute } = parseTime(time)
  await cancelScheduled()
  await LocalNotifications.schedule({
    notifications: [
      {
        id: STUDY_REMINDER_ID,
        title: 'Memori',
        body: reminderBody(),
        schedule: {
          on: { hour, minute },
          allowWhileIdle: true,
        },
        extra: { route: '/home' },
      },
    ],
  })
  return true
}

export async function disableReminder(): Promise<void> {
  if (!(await notificationsAvailable())) return
  await cancelScheduled()
}

/** Re-schedule if the user has reminders ON but nothing is pending. */
export async function restoreReminderIfNeeded(): Promise<void> {
  if (!(await notificationsAvailable())) return
  if (typeof window === 'undefined') return
  if (localStorage.getItem(ENABLED_KEY) !== 'true') return

  const { LocalNotifications } = await import('@capacitor/local-notifications')
  const pending = await LocalNotifications.getPending()
  const exists = pending.notifications.some(n => n.id === STUDY_REMINDER_ID)
  if (exists) return

  const time = localStorage.getItem(TIME_KEY) || '09:00'
  const perm = await LocalNotifications.checkPermissions()
  if (perm.display !== 'granted') return
  await enableReminder(time)
}

export async function openNotificationSettings(): Promise<void> {
  if (typeof window === 'undefined') return
  // Opens this app's iOS Settings page (notification permission).
  window.location.href = 'app-settings:'
}

let tapListenerAttached = false

/** Open /home when the study reminder is tapped. */
export async function attachReminderTapListener(
  onOpenHome: () => void,
): Promise<() => void> {
  if (!(await notificationsAvailable())) return () => {}
  if (tapListenerAttached) return () => {}
  tapListenerAttached = true

  const { LocalNotifications } = await import('@capacitor/local-notifications')
  const handle = await LocalNotifications.addListener(
    'localNotificationActionPerformed',
    (event) => {
      const id = event.notification?.id
      if (id != null && id !== STUDY_REMINDER_ID) return
      onOpenHome()
    },
  )

  return () => {
    tapListenerAttached = false
    void handle.remove()
  }
}
