import { useCallback, useEffect, useState } from 'react'
import { DatabaseBackup, Download, ShieldAlert, CheckCircle2, RefreshCw } from 'lucide-react'
import api from '../services/api'
import { Card } from './ui/card'
import { Button } from './ui/button'
import { NotificationBanner } from './ui/feedback'

const ROLE_LABEL = { DEAN: 'Dean', ADMIN: 'Hall Admin' }

function describeLast(status) {
  if (!status?.lastBackupAt) return 'No backup has been taken yet.'
  const when = new Date(status.lastBackupAt).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
  const who =
    status.lastBackupSource === 'command'
      ? 'from the server command'
      : status.lastBackupBy
      ? `by ${status.lastBackupBy}${status.lastBackupRole ? ` (${ROLE_LABEL[status.lastBackupRole] || status.lastBackupRole})` : ''}`
      : ''
  const ago = status.daysSince === 0 ? 'today' : status.daysSince === 1 ? '1 day ago' : `${status.daysSince} days ago`
  return `Last backup: ${when}, ${ago}${who ? ` ${who}` : ''}.`
}

// Full backup of all data, for the Dean and the Hall Admin
export default function BackupPanel() {
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [started, setStarted] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.backup.status()
      setStatus(res?.data || null)
    } catch (err) {
      setError(err?.message || 'Could not check the last backup.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const handleDownload = async () => {
    setBusy(true)
    setError('')
    try {
      await api.backup.download()
      setStarted(true)
      // The server records the backup once the file has been sent
      setTimeout(load, 8000)
    } catch (err) {
      setError(err?.message || 'Could not start the backup download.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="p-5 sm:p-6 space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#EEF3F8] border border-[#234060]/15 text-[#234060] flex items-center justify-center shrink-0">
            <DatabaseBackup className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#0F172A]">Full backup</h2>
            <p className="text-xs text-[#475569] mt-0.5 max-w-xl">
              A complete copy of everything in the system, from the very first booking up to now: logins, bookings,
              signed letters, posters, hall photos, no-show reports and notifications.
            </p>
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={load} disabled={loading}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </Button>
      </div>

      <div
        className={`rounded-xl border p-3.5 text-sm flex items-start gap-2.5 ${
          status && !status.due
            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
            : 'border-amber-200 bg-amber-50 text-amber-900'
        }`}
        id="backup-last"
      >
        {status && !status.due ? (
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-700" />
        ) : (
          <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0 text-amber-700" />
        )}
        <div>
          <p className="font-medium">{loading && !status ? 'Checking the last backup…' : describeLast(status)}</p>
          <p className="text-xs mt-0.5 opacity-90">
            Take a backup at least every {status?.reminderDays || 15} days. Each backup is complete on its own, so the
            newest file is all you need.
          </p>
        </div>
      </div>

      {error && <NotificationBanner variant="error" title="Backup" message={error} />}
      {started && !error && (
        <NotificationBanner
          variant="success"
          title="Your backup is downloading"
          message="It is saved to your Downloads folder as psna-auditorium-backup_….json.gz. Large backups can take a minute."
        />
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" onClick={handleDownload} disabled={busy} id="backup-download">
          <Download className="w-4 h-4" />
          <span>{busy ? 'Preparing…' : 'Download backup'}</span>
        </Button>
      </div>

      <div className="rounded-xl border border-[#E2E8F0] bg-[#F7F9FB] p-4 text-xs text-[#475569] space-y-1.5">
        <p className="font-semibold text-[#0F172A] text-[13px]">Keep the file safe</p>
        <p>It contains everyone's details, including phone numbers and signed letters.</p>
        <p>Save it to a secure college drive. Do not email it, share it or leave it on a shared computer.</p>
        <p>The file is for restoring the system if something goes wrong. It is not meant to be opened like a report.</p>
      </div>
    </Card>
  )
}
