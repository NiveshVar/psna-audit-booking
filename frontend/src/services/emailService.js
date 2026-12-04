/**
 * Background Email Notification Service
 *
 * NOTE: The website strictly displays booking STATUS only.
 * This service handles sending ACTUAL emails to recipient inboxes via the backend server.
 * No email preview, email card, or email layout is rendered on the website UI.
 */

import { DUMMY_USERS } from '../data/mockData'

// Client-side idempotency cache to prevent duplicate email dispatches
const sentEmailHistory = new Set()

/**
 * Sends separate email notifications to HOD and Dean upon Principal Approval.
 * 
 * Flow:
 * Principal clicks Approve
 *    ├──→ HOD actual email (exactly 1)
 *    └──→ Dean actual email (exactly 1)
 * Principal ──→ NO email (0 emails)
 *
 * @param {Object} request - The approved booking request object
 * @param {string} principalRemarks - Remarks entered by the Principal
 * @returns {Promise<{ success: boolean, hodEmailSent?: boolean, deanEmailSent?: boolean, skippedDuplicate?: boolean }>}
 */
export async function sendPrincipalApprovalEmails(request, principalRemarks = 'Institutional clearance granted.') {
  if (!request || !request.id) {
    return { success: false, reason: 'Invalid request object' }
  }

  // Idempotency check: prevent duplicate emails for the same Principal approval
  const idempotencyKey = `${request.id}_principal_approval`
  if (sentEmailHistory.has(idempotencyKey)) {
    console.info(`[EmailService] Skipping duplicate email dispatch for request: ${request.id}`)
    return { success: true, skippedDuplicate: true }
  }

  // Mark as dispatched immediately on client to prevent race conditions
  sentEmailHistory.add(idempotencyKey)

  // 1. Resolve HOD recipient (Requester) from registered account data
  const hodEmail = request.requesterEmail || 'hod.cse@college.edu'
  const hodName = request.hodName || 'Dr. R. Arumugam'

  // 2. Resolve Dean recipient from registered account data
  const deanEmail = DUMMY_USERS.dean?.email || 'dean.academics@college.edu'
  const deanName = DUMMY_USERS.dean?.name || 'Dr. K. Vijayakumar'

  const timeString =
    request.period === 'FN'
      ? '09:00 AM – 01:00 PM (Forenoon)'
      : request.period === 'AN'
      ? '02:00 PM – 05:30 PM (Afternoon)'
      : request.periodName || request.period

  const payload = {
    requestId: request.id,
    eventName: request.eventName,
    department: request.department,
    auditoriumName: request.auditoriumName,
    date: request.date,
    timeString,
    hodName,
    hodEmail,
    deanName,
    deanEmail,
    principalRemarks,
  }

  try {
    const response = await fetch('/api/send-approval-emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`)
    }

    const data = await response.json()
    console.log('[EmailService] Backend dispatch response:', data)
    return data
  } catch (error) {
    console.warn('[EmailService] Backend email endpoint notice:', error.message)
    return {
      success: false,
      error: error.message,
    }
  }
}
