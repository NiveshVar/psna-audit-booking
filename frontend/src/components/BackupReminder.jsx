import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { DatabaseBackup } from 'lucide-react'
import api from '../services/api'
import { useBooking } from '../context/BookingContext'
import { DialogModal } from './ui/sheet'
import { Button } from './ui/button'

const BACKUP_PAGE = { DEAN: '/dean/dashboard?tab=backup', ADMIN: '/profile?tab=backup' }
const SNOOZE_HOURS = 24

const snoozeKey = (user) => `psna_backup_reminder_snooze_${user?.dbId || user?.email || 'user'}`

// Reminds the Dean and the Hall Admin to download a full backup when none was taken in 15 days.
// "Later" hides it for a day; taking a backup (by either of them) clears it for everyone.
export default function BackupReminder() {
  const { currentUser } = useBooking()
  const navigate = useNavigate()
  const location = useLocation()
  const [status, setStatus] = useState(null)
  const [open, setOpen] = useState(false)

  const role = String(currentUser?.role || '').toUpperCase()
  const target = BACKUP_PAGE[role]
  const onBackupPage = new URLSearchParams(location.search).get('tab') === 'backup'

  useEffect(() => {
    if (!target) {
      setOpen(false)
      return undefined
    }
    const snoozedUntil = Number(localStorage.getItem(snoozeKey(currentUser)) || 0)
    if (snoozedUntil > Date.now()) return undefined

    const controller = new AbortController()
    api.backup
      .status({ signal: controller.signal })
      .then((res) => {
        const data = res?.data
        if (data?.due) {
          setStatus(data)
          setOpen(true)
        }
      })
      .catch(() => {})
    return () => controller.abort()
    // Check once per signed-in account
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, currentUser?.dbId])

  useEffect(() => {
    if (onBackupPage) setOpen(false)
  }, [onBackupPage])

  const later = () => {
    localStorage.setItem(snoozeKey(currentUser), String(Date.now() + SNOOZE_HOURS * 3600 * 1000))
    setOpen(false)
  }

  const goToBackup = () => {
    setOpen(false)
    navigate(target)
  }

  if (!open || onBackupPage || !target) return null

  const days = status?.daysSince
  return (
    <DialogModal
      open
      onClose={later}
      icon={DatabaseBackup}
      title="Time to take a backup"
      subtitle={
        status?.lastBackupAt
          ? `The last full backup was taken ${days} day${days === 1 ? '' : 's'} ago.`
          : 'No backup of the system has been taken yet.'
      }
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <Button variant="outline" onClick={later} id="backup-reminder-later">
            Later
          </Button>
          <Button variant="primary" onClick={goToBackup} id="backup-reminder-go">
            Go to backup
          </Button>
        </div>
      }
    >
      <p className="text-sm text-[#475569]">
        Download a full copy of all data (bookings, letters, reports and logins) and keep it on a safe college drive.
        It takes about a minute.
      </p>
    </DialogModal>
  )
}
