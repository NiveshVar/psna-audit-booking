const transporter = require('../config/email');
require('dotenv').config();

const EMAIL_FROM = process.env.EMAIL_FROM || '"Auditorium Booking System" <no-reply@college.edu>';

/**
 * Format required arrangements array/string for HTML presentation
 */
function formatArrangements(arrangements) {
  if (!arrangements) return 'None';
  let arr = arrangements;
  if (typeof arrangements === 'string') {
    try {
      arr = JSON.parse(arrangements);
    } catch (e) {
      return arrangements;
    }
  }
  if (Array.isArray(arr)) {
    if (arr.length === 0) return 'None';
    return arr.join(', ');
  }
  return String(arrangements);
}

/**
 * Helper to format date cleanly
 */
function formatDate(dateVal) {
  if (!dateVal) return 'N/A';
  if (typeof dateVal === 'string') {
    return dateVal.slice(0, 10);
  }
  if (dateVal instanceof Date) {
    return dateVal.toISOString().slice(0, 10);
  }
  return String(dateVal);
}

// In-memory idempotency cache to prevent duplicate email dispatches
const sentEmailIdempotency = new Set();

/**
 * Safely send an email without interrupting database transaction or application workflow
 */
async function sendMailSafe(to, subject, html) {
  try {
    const recipient = Array.isArray(to) ? to.filter(Boolean).join(', ') : to;
    if (!recipient || recipient.trim().length === 0) {
      console.warn('⚠️ [Email Notice] Email skipped: No valid recipient email provided.');
      return { success: false, skipped: true, reason: 'No valid recipient email provided' };
    }
    const info = await transporter.sendMail({
      from: EMAIL_FROM,
      to: recipient.trim(),
      subject,
      html,
    });
    console.log(`📧 [Email Dispatched] To: ${recipient} | Subject: "${subject}" | Message ID: ${info.messageId}`);
    return { success: true, messageId: info.messageId, recipient: recipient.trim() };
  } catch (error) {
    const diagnostic = error.diagnosticMessage || error.message || 'Unknown error';
    console.error(`❌ [Email Delivery Failed] To: ${Array.isArray(to) ? to.join(', ') : to} | Subject: "${subject}" | Error: ${diagnostic}`);
    return { success: false, error: diagnostic, recipient: Array.isArray(to) ? to.join(', ') : to };
  }
}

/**
 * 1. HOD Submits Booking -> Email Principal
 */
async function notifyPrincipalNewBooking(booking, principalEmail) {
  const dateStr = formatDate(booking.event_date);
  const subject = `[New Booking Request] Pending Principal Approval - Ref: ${booking.booking_ref}`;
  const html = `
    <div style="font-family: Arial, sans-serif; color: #333; line-height: 1.6;">
      <h2 style="color: #1a365d;">Auditorium Booking Request - Pending Your Review</h2>
      <p>A new auditorium booking request has been raised by <strong>${booking.hod_name || booking.department || 'Department'}</strong>.</p>
      <table style="border-collapse: collapse; width: 100%; max-width: 600px; margin: 15px 0;">
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Booking Ref</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.booking_ref}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Auditorium</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.auditorium_name}</td></tr>
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Event Name</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.event_name}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Purpose</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.event_purpose || booking.event_description || 'Academic Presentation & Event'}</td></tr>
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Date</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${dateStr}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Time & Slot</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.start_time} - ${booking.end_time} (${booking.period_slot || 'N/A'})</td></tr>
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Participant Count</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.participant_count || 'N/A'}</td></tr>
        ${(booking.booking_staff_name || booking.staff_name) ? `<tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Booking Staff</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.booking_staff_name || booking.staff_name} (${booking.booking_staff_phone || booking.staff_phone || 'N/A'})</td></tr>` : ''}
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Status</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong style="color: #d97706;">Pending Principal Review</strong></td></tr>
      </table>
      <p>Please log into the system to approve or reject this request.</p>
    </div>
  `;
  try {
    return await sendMailSafe(principalEmail, subject, html);
  } catch (err) {
    console.warn('⚠️ Principal notification notice:', err.message);
  }
}

/**
 * 2a. Principal Approves -> Email Dean
 */
async function notifyDeanPrincipalApproved(booking, deanEmail) {
  const dateStr = formatDate(booking.event_date);
  const subject = `[Booking Review Needed] Approved by Principal - Ref: ${booking.booking_ref}`;
  const html = `
    <div style="font-family: Arial, sans-serif; color: #333; line-height: 1.6;">
      <h2 style="color: #2b6cb0;">Auditorium Booking Request - Pending Dean Approval</h2>
      <p>The booking request for <strong>${booking.event_name}</strong> raised by <strong>${booking.hod_name || booking.department || 'Department'}</strong> has been <strong style="color: #2b6cb0;">APPROVED BY THE PRINCIPAL</strong> and reached the Dean stage for academic review.</p>
      <table style="border-collapse: collapse; width: 100%; max-width: 600px; margin: 15px 0;">
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Booking Ref</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.booking_ref}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Auditorium</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.auditorium_name}</td></tr>
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Department</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.department || 'General'}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Booking Raised By</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.hod_name || booking.department || 'Department'}</td></tr>
        ${(booking.booking_staff_name || booking.staff_name) ? `<tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Booking Staff</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.booking_staff_name || booking.staff_name} (${booking.booking_staff_phone || booking.staff_phone || 'N/A'})</td></tr>` : ''}
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Event Date & Time</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${dateStr} (${booking.start_time} - ${booking.end_time}, ${booking.period_slot || 'N/A'})</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Principal Remarks</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.principal_remarks || 'Sanctioned.'}</td></tr>
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Current Status</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong style="color: #2b6cb0;">APPROVED BY PRINCIPAL (Pending Dean Review)</strong></td></tr>
      </table>
      <p>Please review and take action in the Dean Review Portal.</p>
    </div>
  `;
  try {
    return await sendMailSafe(deanEmail, subject, html);
  } catch (err) {
    console.warn('⚠️ Dean notification notice:', err.message);
  }
}

/**
 * 2b. Principal Approves -> Email HOD
 */
async function notifyHodPrincipalApproved(booking, hodEmail) {
  const dateStr = formatDate(booking.event_date);
  const subject = `[Status Update] Approved by Principal - Ref: ${booking.booking_ref}`;
  const html = `
    <div style="font-family: Arial, sans-serif; color: #333; line-height: 1.6;">
      <h2 style="color: #2b6cb0;">Auditorium Booking Request Approved by Principal</h2>
      <p>Dear ${booking.hod_name || 'HOD'},</p>
      <p>Your booking request for <strong>${booking.event_name}</strong> at <strong>${booking.auditorium_name}</strong> on <strong>${dateStr}</strong> has been <strong style="color: #2b6cb0;">APPROVED BY THE PRINCIPAL</strong> and forwarded to the Dean for review.</p>
      <table style="border-collapse: collapse; width: 100%; max-width: 600px; margin: 15px 0;">
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Booking Ref</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.booking_ref}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Auditorium</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.auditorium_name}</td></tr>
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Department</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.department || 'General'}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Event Date & Time</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${dateStr} (${booking.start_time} - ${booking.end_time})</td></tr>
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Principal Remarks</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.principal_remarks || 'Sanctioned.'}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Status</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong style="color: #2b6cb0;">APPROVED BY PRINCIPAL (Pending Dean)</strong></td></tr>
      </table>
      <p>Thank you for using the Auditorium Booking Automation System.</p>
    </div>
  `;
  try {
    return await sendMailSafe(hodEmail, subject, html);
  } catch (err) {
    console.warn('⚠️ HOD principal approval notice warning:', err.message);
  }
}

/**
 * 3. Principal Rejects -> Email HOD (with mandatory rejection reason)
 */
async function notifyHodPrincipalRejected(booking, hodEmail, rejectionReason) {
  const dateStr = formatDate(booking.event_date);
  const subject = `[Booking Request Rejected by Principal] - Ref: ${booking.booking_ref}`;
  const html = `
    <div style="font-family: Arial, sans-serif; color: #333; line-height: 1.6;">
      <h2 style="color: #c53030;">Auditorium Booking Request Rejected by Principal</h2>
      <p>Dear ${booking.hod_name || 'HOD'},</p>
      <p>Your booking request for <strong>${booking.event_name}</strong> at <strong>${booking.auditorium_name}</strong> on <strong>${dateStr}</strong> has been <strong style="color: #c53030;">REJECTED BY THE PRINCIPAL</strong>.</p>
      <table style="border-collapse: collapse; width: 100%; max-width: 600px; margin: 15px 0;">
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Booking Ref</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.booking_ref}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Auditorium</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.auditorium_name}</td></tr>
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Department</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.department || 'General'}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Event Date & Time</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${dateStr} (${booking.start_time} - ${booking.end_time})</td></tr>
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Status</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong style="color: #c53030;">REJECTED BY PRINCIPAL</strong></td></tr>
      </table>
      <p><strong>Reason for Rejection:</strong></p>
      <blockquote style="background: #fff5f5; padding: 12px 16px; border-left: 4px solid #e53e3e; margin: 10px 0;">
        ${rejectionReason}
      </blockquote>
    </div>
  `;
  try {
    return await sendMailSafe(hodEmail, subject, html);
  } catch (err) {
    console.warn('⚠️ HOD principal rejection notice:', err.message);
  }
}

/**
 * Helper to dynamically resolve allocated technician(s) assigned by Hall Admin
 */
function resolveAssignedTechnician(booking) {
  let techName = booking.allocated_worker_name;
  let techPhone = booking.allocated_worker_phone;

  if (Array.isArray(booking.allocated_technicians) && booking.allocated_technicians.length > 0) {
    techName = booking.allocated_technicians.map(t => t.name).filter(Boolean).join(', ');
    techPhone = booking.allocated_technicians.map(t => t.phone).filter(Boolean).join(', ');
  } else if (typeof booking.allocated_technicians === 'string') {
    try {
      const parsed = JSON.parse(booking.allocated_technicians);
      if (Array.isArray(parsed) && parsed.length > 0) {
        techName = parsed.map(t => t.name).filter(Boolean).join(', ');
        techPhone = parsed.map(t => t.phone).filter(Boolean).join(', ');
      }
    } catch {}
  }

  if (techName && techName.trim()) {
    return {
      name: techName.trim(),
      phone: techPhone && techPhone.trim() ? techPhone.trim() : 'Contact via Control Room',
      role: 'Assigned On-Duty Technician',
    };
  }

  return getTechnicianForAuditorium(booking.auditorium_name, booking.admin_name);
}

/**
 * Helper to resolve technician / controller for auditorium
 */
function getTechnicianForAuditorium(auditoriumName, customAdminName) {
  const str = String(auditoriumName || '').toLowerCase().trim();
  if (str.includes('srl')) {
    return { name: 'Ganesh Kumar', phone: '9876543210', role: 'Auditorium Controller / Technician', email: 'ganesh@psnacet.edu.in' };
  }
  if (str.includes('civil') || str.includes('mech')) {
    return { name: 'Kumar', phone: '9876512340', role: 'Auditorium Controller / Technician', email: 'kumar.technician@college.edu' };
  }
  if (str.includes('shanon')) {
    return { name: 'Praveen', phone: '9876567890', role: 'Auditorium Controller / Technician', email: 'praveen.technician@college.edu' };
  }
  return { name: customAdminName || 'Ganesh Kumar', phone: '9876543210', role: 'Auditorium Controller / Technician', email: 'ganesh@psnacet.edu.in' };
}

/**
 * 4. Dean Approves -> Email ONE Hall Admin for the Auditorium, and Status Update to HOD & Principal
 */
async function notifyAdminDeanApproved(booking, adminEmail, hodEmail, principalEmail) {
  const arrangementsText = formatArrangements(booking.required_arrangements);
  const tech = resolveAssignedTechnician(booking);
  const dateStr = formatDate(booking.event_date);

  const idempotencyKey = `${booking.id || booking.booking_ref}_dean_approval_admin`;
  if (sentEmailIdempotency.has(idempotencyKey)) {
    console.log(`ℹ️ [Dean Approval Email] Skipping duplicate email dispatch for booking: ${booking.booking_ref || booking.id}`);
    return;
  }

  if (!adminEmail || !adminEmail.includes('@')) {
    console.error(`❌ [Dean Approval Email] Hall Admin email not found for auditorium: ${booking.auditorium_name || booking.auditorium_id}`);
  } else {
    sentEmailIdempotency.add(idempotencyKey);
    const subjectAdmin = `[Action Required] Dean & Principal Approved - ${booking.event_name} (${booking.auditorium_name}) - Ref: ${booking.booking_ref}`;
    const htmlAdmin = `
      <div style="font-family: Arial, sans-serif; color: #333; line-height: 1.6;">
        <h2 style="color: #2b6cb0;">Auditorium Booking Request - Hall Admin Confirmation Required</h2>
        <p style="font-size: 15px; font-weight: bold; color: #2c5282; background: #ebf8ff; padding: 12px 16px; border-left: 4px solid #3182ce; margin: 12px 0;">
          Principal and Dean approvals have been completed for the ${booking.event_name} booking in ${booking.auditorium_name}. Please confirm the booking.
        </p>
        <table style="border-collapse: collapse; width: 100%; max-width: 600px; margin: 15px 0;">
          <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Booking Ref</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.booking_ref}</td></tr>
          <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Event Title</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.event_name}</td></tr>
          <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Department</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.department || 'General'}</td></tr>
          <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Booking Raised By</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.hod_name || booking.department || 'Department'} (${booking.hod_email || ''})</td></tr>
          ${(booking.booking_staff_name || booking.staff_name) ? `<tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Booking Staff</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.booking_staff_name || booking.staff_name} (${booking.booking_staff_phone || booking.staff_phone || 'N/A'})</td></tr>` : ''}
          <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Auditorium / Hall</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.auditorium_name}</td></tr>
          <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Event Date</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${dateStr}</td></tr>
          <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Session / Time</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.start_time} - ${booking.end_time} (${booking.period_slot || 'N/A'})</td></tr>
          <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Assigned Technician / Controller</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong style="color: #4c1d95;">${tech.name}</strong> (${tech.phone})</td></tr>
          <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Expected Attendees</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.participant_count || 'N/A'}</td></tr>
          <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Required Arrangements</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${arrangementsText}</td></tr>
          <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Approval Status</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong style="color: #2b6cb0;">✓ Principal & Dean Approvals Completed</strong></td></tr>
        </table>
        <p><strong>Required Action:</strong> Please log into the Hall Admin portal to perform final confirmation for this booking.</p>
      </div>
    `;
    try {
      const info = await sendMailSafe(adminEmail, subjectAdmin, htmlAdmin);
      if (info) {
        console.log(`✅ [Dean Approval Email] Hall Admin email sent to ${adminEmail} (Message ID: ${info.messageId})`);
      }
    } catch (sendErr) {
      console.error(`❌ [Dean Approval Email] SMTP/email sending failed to ${adminEmail}:`, sendErr.message);
    }
  }

  const subjectStatus = `[Status Update] Approved by Dean - Ref: ${booking.booking_ref}`;
  const htmlStatus = `
    <div style="font-family: Arial, sans-serif; color: #333; line-height: 1.6;">
      <h2 style="color: #2b6cb0;">Auditorium Booking Request Approved by Dean</h2>
      <p>The booking request for <strong>${booking.event_name}</strong> has been <strong style="color: #2b6cb0;">APPROVED BY THE DEAN</strong> and forwarded to the Hall Admin for final confirmation.</p>
      <table style="border-collapse: collapse; width: 100%; max-width: 600px; margin: 15px 0;">
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Booking Ref</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.booking_ref}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Event Title</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.event_name}</td></tr>
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Auditorium</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.auditorium_name}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Department</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.department || 'General'}</td></tr>
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Event Date & Time</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${dateStr} (${booking.start_time} - ${booking.end_time})</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Assigned Technician</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${tech.name} (${tech.phone})</td></tr>
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Status</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong style="color: #2b6cb0;">APPROVED BY DEAN</strong></td></tr>
      </table>
      <p>Thank you for using the Auditorium Booking Automation System.</p>
    </div>
  `;
  try {
    if (hodEmail) await sendMailSafe(hodEmail, subjectStatus, htmlStatus);
  } catch (e) {
    console.warn('⚠️ HOD status notice warning:', e.message);
  }
  try {
    if (principalEmail && (!hodEmail || principalEmail.toLowerCase().trim() !== hodEmail.toLowerCase().trim())) {
      await sendMailSafe(principalEmail, subjectStatus, htmlStatus);
    }
  } catch (e) {
    console.warn('⚠️ Principal status notice warning:', e.message);
  }
}

/**
 * 5. Dean Rejects -> Email HOD and Email Principal (with mandatory rejection reason)
 */
async function notifyHodAndPrincipalDeanRejected(booking, hodEmail, principalEmail, rejectionReason) {
  const dateStr = formatDate(booking.event_date);
  const subject = `[Booking Request Rejected by Dean] - Ref: ${booking.booking_ref}`;
  const html = `
    <div style="font-family: Arial, sans-serif; color: #333; line-height: 1.6;">
      <h2 style="color: #c53030;">Auditorium Booking Request Rejected by Dean</h2>
      <p>The booking request for <strong>${booking.event_name}</strong> at <strong>${booking.auditorium_name}</strong> on <strong>${dateStr}</strong> has been <strong style="color: #c53030;">REJECTED BY THE DEAN</strong>.</p>
      <table style="border-collapse: collapse; width: 100%; max-width: 600px; margin: 15px 0;">
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Booking Ref</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.booking_ref}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Auditorium</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.auditorium_name}</td></tr>
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Department</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.department || 'General'}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Booking Raised By</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.hod_name || booking.department || 'Department'}</td></tr>
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Event Date & Time</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${dateStr} (${booking.start_time} - ${booking.end_time})</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Status</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong style="color: #c53030;">REJECTED BY DEAN</strong></td></tr>
      </table>
      <p><strong>Reason for Rejection:</strong></p>
      <blockquote style="background: #fff5f5; padding: 12px 16px; border-left: 4px solid #e53e3e; margin: 10px 0;">
        ${rejectionReason}
      </blockquote>
    </div>
  `;
  if (hodEmail) await sendMailSafe(hodEmail, subject, html);
  if (principalEmail && (!hodEmail || principalEmail.toLowerCase().trim() !== hodEmail.toLowerCase().trim())) {
    await sendMailSafe(principalEmail, subject, html);
  }
}

/**
 * 6. Admin Final Confirms Booking -> Email HOD, Email Dean, Email Principal
 */
async function notifyFinalConfirmation(booking, hodEmail, deanEmail, principalEmail) {
  const tech = resolveAssignedTechnician(booking);
  const dateStr = formatDate(booking.event_date);

  const subject = `🎉 [CONFIRMED] Auditorium Booking Final Confirmation - Ref: ${booking.booking_ref}`;
  const html = `
    <div style="font-family: Arial, sans-serif; color: #333; line-height: 1.6;">
      <h2 style="color: #276749;">🎉 Auditorium Booking Officially Confirmed</h2>
      <p style="font-size: 15px; font-weight: bold; color: #22543d; background: #f0fff4; padding: 12px 16px; border-left: 4px solid #38a169; margin: 12px 0;">
        Your ${booking.event_name} booking for ${booking.auditorium_name} on ${dateStr} has been confirmed by the Hall Admin.
      </p>
      <table style="border-collapse: collapse; width: 100%; max-width: 600px; margin: 15px 0;">
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Booking Ref</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.booking_ref}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Event Title</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.event_name}</td></tr>
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Department</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.department || 'General'}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Booking Raised By</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.hod_name || booking.department || 'Department'} (${booking.hod_email || ''})</td></tr>
        ${(booking.booking_staff_name || booking.staff_name) ? `<tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Booking Staff</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.booking_staff_name || booking.staff_name} (${booking.booking_staff_phone || booking.staff_phone || 'N/A'})</td></tr>` : ''}
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Auditorium / Hall</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.auditorium_name}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Event Date</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${dateStr}</td></tr>
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Session / Time</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.start_time} - ${booking.end_time} (${booking.period_slot || 'N/A'})</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Assigned Technician / Controller</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong style="color: #4c1d95;">${tech.name}</strong> (${tech.phone})</td></tr>
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Final Status</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong style="color: #276749;">✓ CONFIRMED</strong></td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Hall Admin Remarks</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.admin_remarks || 'Confirmed by Hall Admin.'}</td></tr>
      </table>
      <p>Thank you for using the Auditorium Booking Automation System.</p>
    </div>
  `;
  if (hodEmail) await sendMailSafe(hodEmail, subject, html);
  if (deanEmail && (!hodEmail || deanEmail.toLowerCase().trim() !== hodEmail.toLowerCase().trim())) {
    await sendMailSafe(deanEmail, subject, html);
  }
  if (principalEmail && (!hodEmail || principalEmail.toLowerCase().trim() !== hodEmail.toLowerCase().trim())) {
    await sendMailSafe(principalEmail, subject, html);
  }
}

/**
 * 7. Send Technician Assignment Notification Email
 */
async function notifyTechnicianAssignment(booking, technician) {
  try {
    const techEmail = technician?.email || technician?.technician_email;
    if (!techEmail || !techEmail.includes('@')) {
      console.warn(`⚠️ Technician assignment email skipped: No valid email address provided for assigned technician.`);
      return null;
    }

    const techName = technician?.name || technician?.technician_name || 'Technician';
    const dateStr = formatDate(booking.event_date);
    
    let timeStr = `${booking.start_time || '09:00 AM'} – ${booking.end_time || '01:00 PM'}`;
    if (booking.start_time && booking.end_time) {
      timeStr = `${booking.start_time} – ${booking.end_time}`;
    }

    const sessionStr = booking.period_slot || (booking.start_time && String(booking.start_time).startsWith('09') ? 'FN' : 'AN');
    const bookingRef = booking.booking_ref || `AUD-${booking.id}`;
    const eventName = booking.event_name || 'Auditorium Event';
    const deptName = booking.department || 'General';
    const audName = booking.auditorium_name || 'Auditorium';
    const hodName = booking.hod_name || 'N/A';
    const staffName = booking.booking_staff_name || booking.staff_name || 'N/A';
    const staffPhone = booking.booking_staff_phone || booking.staff_phone || 'N/A';

    // Idempotency check: avoid duplicate email on refresh
    const idempotencyKey = `${booking.id || bookingRef}_tech_assigned_${techEmail.toLowerCase().trim()}`;
    if (sentEmailIdempotency.has(idempotencyKey)) {
      console.log(`ℹ️ [Technician Assignment Email] Skipping duplicate email dispatch to ${techEmail} for booking: ${bookingRef}`);
      return null;
    }
    sentEmailIdempotency.add(idempotencyKey);

    const subject = 'Technician Assignment – Auditorium Event';

    const html = `
      <div style="font-family: Arial, sans-serif; color: #333; line-height: 1.6; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; padding: 20px;">
        <h2 style="color: #2b6cb0; border-bottom: 2px solid #3182ce; padding-bottom: 8px; margin-top: 0;">Technician Assignment – Auditorium Event</h2>
        <p>Dear <strong>${techName}</strong>,</p>
        <p>You have been assigned as the technical staff for the following auditorium event.</p>
        
        <table style="border-collapse: collapse; width: 100%; margin: 15px 0; background-color: #f8fafc; border-radius: 6px; overflow: hidden;">
          <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 10px; font-weight: bold; width: 40%; color: #4a5568;">Event:</td><td style="padding: 10px; color: #1a202c; font-weight: 600;">${eventName}</td></tr>
          <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 10px; font-weight: bold; color: #4a5568;">Department:</td><td style="padding: 10px; color: #1a202c;">${deptName}</td></tr>
          <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 10px; font-weight: bold; color: #4a5568;">Auditorium:</td><td style="padding: 10px; color: #1a202c; font-weight: 600;">${audName}</td></tr>
          <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 10px; font-weight: bold; color: #4a5568;">Date:</td><td style="padding: 10px; color: #1a202c;">${dateStr}</td></tr>
          <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 10px; font-weight: bold; color: #4a5568;">Time:</td><td style="padding: 10px; color: #1a202c;">${timeStr}</td></tr>
          <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 10px; font-weight: bold; color: #4a5568;">Session:</td><td style="padding: 10px; color: #1a202c;">${sessionStr}</td></tr>
          <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 10px; font-weight: bold; color: #4a5568;">Request ID:</td><td style="padding: 10px; color: #1a202c; font-family: monospace; font-weight: bold;">${bookingRef}</td></tr>
          <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 10px; font-weight: bold; color: #4a5568;">Raised By:</td><td style="padding: 10px; color: #1a202c;">${hodName}</td></tr>
          <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 10px; font-weight: bold; color: #4a5568;">Booking Staff:</td><td style="padding: 10px; color: #1a202c;">${staffName}</td></tr>
          <tr><td style="padding: 10px; font-weight: bold; color: #4a5568;">Booking Staff Phone:</td><td style="padding: 10px; color: #1a202c;">${staffPhone}</td></tr>
        </table>
        
        <p style="background-color: #ebf8ff; color: #2c5282; padding: 12px; border-left: 4px solid #3182ce; border-radius: 4px; font-weight: bold;">
          Please report to the auditorium at the specified time to handle the technical requirements.
        </p>

        <p style="margin-top: 20px;">Regards,<br><strong>Auditorium Administration</strong><br>PSNA College</p>
      </div>
    `;

    return await sendMailSafe(techEmail, subject, html);
  } catch (err) {
    console.error('⚠️ Technician assignment email error (handled gracefully):', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * 8. Booking Cancelled -> Email Stakeholders (HOD, Dean, Principal)
 */
async function notifyBookingCancelled(booking, cancelledByRole, cancellationReason, hodEmail, deanEmail, principalEmail) {
  const dateStr = formatDate(booking.event_date);
  const subject = `[Booking Cancelled] Auditorium Booking Cancelled - Ref: ${booking.booking_ref || ('AUD-' + booking.id)}`;
  const html = `
    <div style="font-family: Arial, sans-serif; color: #333; line-height: 1.6;">
      <h2 style="color: #718096;">Auditorium Booking Request Cancelled</h2>
      <p>The booking request for <strong>${booking.event_name || 'Auditorium Event'}</strong> at <strong>${booking.auditorium_name || 'Auditorium'}</strong> scheduled for <strong>${dateStr}</strong> has been <strong style="color: #718096;">CANCELLED</strong> by ${cancelledByRole || 'User'}.</p>
      <table style="border-collapse: collapse; width: 100%; max-width: 600px; margin: 15px 0;">
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Booking Ref</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.booking_ref || ('AUD-' + booking.id)}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Auditorium</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.auditorium_name || 'N/A'}</td></tr>
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Department</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${booking.department || 'General'}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Date & Time</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${dateStr} (${booking.start_time || ''} - ${booking.end_time || ''})</td></tr>
        <tr style="background-color: #f7fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Status</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong style="color: #718096;">CANCELLED</strong></td></tr>
      </table>
      <p><strong>Reason for Cancellation:</strong></p>
      <blockquote style="background: #f7fafc; padding: 12px 16px; border-left: 4px solid #a0aec0; margin: 10px 0;">
        ${cancellationReason || 'No specific reason provided.'}
      </blockquote>
    </div>
  `;
  const results = [];
  if (hodEmail) results.push(await sendMailSafe(hodEmail, subject, html));
  if (deanEmail && (!hodEmail || deanEmail.toLowerCase().trim() !== hodEmail.toLowerCase().trim())) {
    results.push(await sendMailSafe(deanEmail, subject, html));
  }
  if (principalEmail && (!hodEmail || principalEmail.toLowerCase().trim() !== hodEmail.toLowerCase().trim())) {
    results.push(await sendMailSafe(principalEmail, subject, html));
  }
  return results;
}

/**
 * 9. Send 6-digit OTP verification code for Forgot Password flow
 */
async function notifyPasswordResetOtp(user, otp) {
  const recipient = user?.email;
  if (!recipient) return { success: false, skipped: true };
  const subject = '[PSNA Auditorium] Password Reset Verification Code';
  const html = `
    <div style="font-family: Arial, sans-serif; color: #0F172A; line-height: 1.6; max-width: 560px;">
      <h2 style="color: #234060; margin-bottom: 8px;">Password Reset Verification Code</h2>
      <p>Hello ${user.full_name || user.role || 'User'},</p>
      <p>We received a request to reset the password for your <strong>PSNA Auditorium Booking Portal</strong> account (${recipient}).</p>
      <div style="margin: 18px 0; padding: 16px; background: #EEF3F8; border: 1px solid #CBD5E1; border-radius: 10px; text-align: center;">
        <span style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #234060; font-family: monospace;">${otp}</span>
      </div>
      <p style="font-size: 13px; color: #475569;">This code expires in <strong>15 minutes</strong>. If you did not request a password reset, you can safely ignore this email — your password will not change.</p>
    </div>
  `;
  return sendMailSafe(recipient, subject, html);
}

/**
 * Plain detail table shared by the new-flow emails
 */
function buildBookingDetailsTable(booking, statusText) {
  const rows = [
    ['Booking Ref', booking.booking_ref],
    ['Requested by', booking.department || 'Department'],
    ['Auditorium', booking.auditorium_name],
    ['Event', booking.event_name],
    ['Date', formatDate(booking.event_date)],
    ['Time', `${booking.start_time} - ${booking.end_time}${booking.period_slot ? ` (${booking.period_slot})` : ''}`],
    ['Participants', booking.participant_count || 'N/A'],
    ['Staff', booking.booking_staff_name ? `${booking.booking_staff_name}${booking.booking_staff_phone ? ` (${booking.booking_staff_phone})` : ''}` : null],
    ['Status', statusText],
  ].filter(([, v]) => v !== null && v !== undefined && v !== '');
  return `<table style="border-collapse: collapse; width: 100%; max-width: 600px; margin: 15px 0;">${rows
    .map(([k, v], i) => `<tr${i % 2 === 0 ? ' style="background-color: #f7fafc;"' : ''}><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>${k}</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${v}</td></tr>`)
    .join('')}</table>`;
}

/**
 * New booking submitted -> Email Dean (the only approver)
 */
async function notifyDeanNewBookingRequest(booking, deanEmail) {
  const subject = `[New Booking Request] Awaiting Dean approval - Ref: ${booking.booking_ref}`;
  const html = `
    <div style="font-family: Arial, sans-serif; color: #333; line-height: 1.6;">
      <h2 style="color: #1a365d;">New auditorium booking request</h2>
      <p>A booking request has been submitted by <strong>${booking.department || 'a department'}</strong> and is awaiting your approval.</p>
      ${buildBookingDetailsTable(booking, '<strong style="color: #d97706;">Awaiting Dean approval</strong>')}
      <p>Please sign in to review the request and the attached letter.</p>
    </div>
  `;
  return sendMailSafe(deanEmail, subject, html);
}

/**
 * Dean approved (booking is final) -> Email requester and Hall Admin
 */
async function notifyBookingConfirmedByDean(booking, { ownerEmail, adminEmail }) {
  const subject = `[Booking Confirmed] ${booking.event_name} - ${booking.auditorium_name} - Ref: ${booking.booking_ref}`;
  const ownerHtml = `
    <div style="font-family: Arial, sans-serif; color: #333; line-height: 1.6;">
      <h2 style="color: #276749;">Your booking is confirmed</h2>
      <p>The Dean has approved your request. The date is now reserved for you.</p>
      ${buildBookingDetailsTable(booking, '<strong style="color: #276749;">Confirmed</strong>')}
    </div>
  `;
  const adminHtml = `
    <div style="font-family: Arial, sans-serif; color: #333; line-height: 1.6;">
      <h2 style="color: #2b6cb0;">Confirmed booking - assign technicians</h2>
      <p>The Dean has approved the booking below. Please assign technicians for the event.</p>
      ${buildBookingDetailsTable(booking, '<strong style="color: #276749;">Confirmed</strong>')}
    </div>
  `;
  const results = [];
  if (ownerEmail) results.push(await sendMailSafe(ownerEmail, subject, ownerHtml));
  if (adminEmail && (!ownerEmail || adminEmail.toLowerCase() !== ownerEmail.toLowerCase())) {
    results.push(await sendMailSafe(adminEmail, `[Assign Technicians] ${subject.replace('[Booking Confirmed] ', '')}`, adminHtml));
  }
  return results;
}

module.exports = {
  notifyPrincipalNewBooking,
  notifyDeanPrincipalApproved,
  notifyHodPrincipalApproved,
  notifyHodPrincipalRejected,
  notifyAdminDeanApproved,
  notifyHodAndPrincipalDeanRejected,
  notifyFinalConfirmation,
  notifyTechnicianAssignment,
  notifyBookingCancelled,
  notifyPasswordResetOtp,
  sendMailSafe,
  notifyDeanNewBookingRequest,
  notifyBookingConfirmedByDean,
  // Backward compatibility aliases
  notifyDeanNewBooking: notifyPrincipalNewBooking,
  notifyPrincipalDeanApproved: notifyDeanPrincipalApproved,
  notifyHodDeanApproved: notifyHodPrincipalApproved,
  notifyHodDeanRejected: notifyHodPrincipalRejected,
  notifyAdminPrincipalApproved: notifyAdminDeanApproved,
  notifyHodAndDeanPrincipalRejected: notifyHodAndPrincipalDeanRejected,
};

