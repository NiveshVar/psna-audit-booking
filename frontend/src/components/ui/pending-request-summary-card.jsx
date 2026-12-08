import { Eye } from 'lucide-react'
import { Card, CardContent } from './card'
import { Button } from './button'
import { formatDepartmentLabel } from '../../data/departments'
import { LetterButton } from './letter-button'

/**
 * Compact inbox-style card showing Ref ID, status, Event Name, and Department
 * who raised the booking, with a single Details & Review trigger.
 */
export function PendingRequestSummaryCard({ request, statusPill, onReview, showLetter = false }) {
  const raisedByLabel = request.hodName || formatDepartmentLabel(request.department)
  const showDeptParen =
    request.department &&
    !String(raisedByLabel).toLowerCase().includes(request.department.toLowerCase())

  return (
    <Card
      onClick={() => onReview(request)}
      className="cursor-pointer transition-all hover:border-[#234060]/40 hover:shadow-md"
    >
      <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-semibold text-[#234060] bg-[#EEF3F8] px-2.5 py-0.5 rounded-md border border-[#234060]/15 tabular-nums">
              {request.id}
            </span>
            {statusPill}
          </div>

          <h3 className="text-base sm:text-lg font-bold text-[#0F172A] leading-snug">
            {request.eventName}
          </h3>

          <p className="text-xs text-[#475569]">
            Raised by:{' '}
            <strong className="text-[#0F172A]">{raisedByLabel}</strong>
            {showDeptParen && (
              <span className="text-[#64748B] ml-1">({request.department})</span>
            )}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 shrink-0 w-full sm:w-auto">
          {showLetter && <LetterButton request={request} variant="button" stopPropagation className="h-8" />}
          <Button
            variant="primary"
            size="sm"
            onClick={(e) => {
              e.stopPropagation()
              onReview(request)
            }}
            className="w-full sm:w-auto justify-center whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>View Details &amp; Decide</span>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
