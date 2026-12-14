'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { attachReminderTapListener, restoreReminderIfNeeded } from '@/lib/studyReminder'

/** Restore scheduled reminder on launch and route notification taps to /home. */
export default function StudyReminderBootstrap() {
  const router = useRouter()

  useEffect(() => {
    void restoreReminderIfNeeded()
    let detach: (() => void) | undefined
    void attachReminderTapListener(() => {
      router.push('/home')
    }).then((fn) => {
      detach = fn
    })
    return () => {
      detach?.()
    }
  }, [router])

  return null
}
