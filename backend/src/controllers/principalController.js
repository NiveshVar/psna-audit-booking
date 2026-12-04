const pool = require('../config/db');
const { logHistory, getBookingDetailsWithHistory, getEmailsByRole, getActiveUserByRole, sanitizeBookingsForPrincipal } = require('../services/bookingService');
const { notifyDeanPrincipalApproved, notifyHodPrincipalApproved, notifyHodPrincipalRejected } = require('../services/emailService');
const { emitBookingWorkflowNotificationsInTx } = require('../services/notificationService');
const { flushOutboxAfterCommit } = require('../services/pushService');

const PRINCIPAL_SELECT_SQL = `SELECT 
        b.*, 
        a.name as auditorium_name, a.location as auditorium_location, a.capacity as auditorium_capacity,
        u_hod.full_name as hod_name,
        u_dean.full_name as dean_name,
        u_prin.full_name as principal_name,
        u_adm.full_name as admin_name
       FROM bookings b
       JOIN auditoriums a ON b.auditorium_id = a.id
       JOIN users u_hod ON b.hod_id = u_hod.id
       LEFT JOIN users u_dean ON b.dean_id = u_dean.id
       LEFT JOIN users u_prin ON b.principal_id = u_prin.id
       LEFT JOIN users u_adm ON b.admin_id = u_adm.id`;

const getPendingPrincipalBookings = async (req, res) => {
  try {
    const result = await pool.query(
      `${PRINCIPAL_SELECT_SQL}
       WHERE b.status = 'PENDING_PRINCIPAL'
       ORDER BY b.created_at DESC`
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      bookings: sanitizeBookingsForPrincipal(result.rows),
    });
  } catch (error) {
    console.error('getPendingPrincipalBookings error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error fetching Principal requests.',
    });
  }
};

const getPrincipalBookingHistory = async (req, res) => {
  try {
    const result = await pool.query(
      `${PRINCIPAL_SELECT_SQL}
       WHERE b.status IS NOT NULL
       ORDER BY b.created_at DESC`
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      bookings: sanitizeBookingsForPrincipal(result.rows),
    });
  } catch (error) {
    console.error('getPrincipalBookingHistory error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error fetching Principal booking history.',
    });
  }
};

const approveBookingByPrincipal = async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { comments } = req.body;
    const principalId = req.user.userId;

    const isNum = /^\d+$/.test(String(id).trim());
    const bookingRes = isNum
      ? await client.query('SELECT * FROM bookings WHERE id = $1', [parseInt(id, 10)])
      : await client.query('SELECT * FROM bookings WHERE booking_ref = $1', [String(id).trim()]);
    if (bookingRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    const booking = bookingRes.rows[0];
    const bookingId = booking.id;

    if (booking.status !== 'PENDING_PRINCIPAL') {
      return res.status(400).json({
        success: false,
        message: `Invalid action. Booking is in '${booking.status}' status, not 'PENDING_PRINCIPAL'.`,
      });
    }

    await client.query('BEGIN');

    await client.query(
      `UPDATE bookings 
       SET status = 'APPROVED_BY_PRINCIPAL', principal_id = $1, principal_action_at = NOW(), updated_at = NOW()
       WHERE id = $2`,
      [principalId, bookingId]
    );

    const historyId = await logHistory(client, {
      booking_id: bookingId,
      action_by: principalId,
      action_role: req.user.role,
      action_name: 'APPROVED_BY_PRINCIPAL',
      previous_status: 'PENDING_PRINCIPAL',
      new_status: 'APPROVED_BY_PRINCIPAL',
      comments_or_reason: comments || 'Approved by Principal.',
    });

    const outboxIds = await emitBookingWorkflowNotificationsInTx(client, {
      booking: { ...booking, status: 'APPROVED_BY_PRINCIPAL', principal_id: principalId },
      eventType: 'APPROVED_BY_PRINCIPAL',
      historyId,
    });

    await client.query('COMMIT');
    flushOutboxAfterCommit(outboxIds);

    // Send emails to Dean and HOD asynchronously (non-blocking)
    getBookingDetailsWithHistory(bookingId).then(async (fullDetails) => {
      if (fullDetails) {
        fullDetails.principal_remarks = comments;

        // 1. Dean email (actual registered Dean from PostgreSQL)
        let deanEmail = fullDetails.dean_email;
        if (!deanEmail) {
          const activeDean = await getActiveUserByRole('DEAN');
          deanEmail = activeDean?.email || (await getEmailsByRole('DEAN'))[0];
        }

        if (deanEmail) {
          notifyDeanPrincipalApproved(fullDetails, deanEmail).catch(e => console.warn('Email notice warning:', e.message));
        }

        // 2. HOD email (actual registered HOD from PostgreSQL)
        let hodEmail = fullDetails.hod_email;
        if (!hodEmail && fullDetails.department) {
          const deptRes = await pool.query(
            'SELECT hod_email FROM departments WHERE LOWER(name::text) = LOWER($1::text) OR LOWER(code::text) = LOWER($1::text) LIMIT 1',
            [fullDetails.department]
          );
          if (deptRes.rows.length > 0 && deptRes.rows[0].hod_email) {
            hodEmail = deptRes.rows[0].hod_email;
          }
        }
        if (!hodEmail && fullDetails.department) {
          const hodUser = await pool.query(
            "SELECT email FROM users WHERE role = 'HOD' AND LOWER(department::text) = LOWER($1::text) ORDER BY id DESC LIMIT 1",
            [fullDetails.department]
          );
          if (hodUser.rows.length > 0) hodEmail = hodUser.rows[0].email;
        }

        if (hodEmail) {
          notifyHodPrincipalApproved(fullDetails, hodEmail).catch(e => console.warn('Email notice warning:', e.message));
        }
      } else {
        console.error(`❌ [Principal Approval] Booking not found for ID: ${bookingId}`);
      }
    }).catch(e => console.error('❌ [Principal Approval] Notification error:', e.message));

    return res.status(200).json({
      success: true,
      message: 'Booking request approved by Principal successfully. Notifications sent to Dean and HOD.',
      status: 'APPROVED_BY_PRINCIPAL',
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('approveBookingByPrincipal error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error approving booking request by Principal.',
    });
  } finally {
    client.release();
  }
};

const rejectBookingByPrincipal = async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { rejection_reason } = req.body;
    const principalId = req.user.userId;

    if (!rejection_reason || rejection_reason.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Rejection reason is mandatory when rejecting a booking request.',
      });
    }

    const isNum = /^\d+$/.test(String(id).trim());
    const bookingRes = isNum
      ? await client.query('SELECT * FROM bookings WHERE id = $1', [parseInt(id, 10)])
      : await client.query('SELECT * FROM bookings WHERE booking_ref = $1', [String(id).trim()]);
    if (bookingRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    const booking = bookingRes.rows[0];
    const bookingId = booking.id;

    if (booking.status !== 'PENDING_PRINCIPAL') {
      return res.status(400).json({
        success: false,
        message: `Invalid action. Booking is in '${booking.status}' status, not 'PENDING_PRINCIPAL'.`,
      });
    }

    await client.query('BEGIN');

    await client.query(
      `UPDATE bookings 
       SET status = 'REJECTED_BY_PRINCIPAL', rejection_reason = $1, principal_id = $2, principal_action_at = NOW(), updated_at = NOW()
       WHERE id = $3`,
      [rejection_reason.trim(), principalId, bookingId]
    );

    const historyId = await logHistory(client, {
      booking_id: bookingId,
      action_by: principalId,
      action_role: req.user.role,
      action_name: 'REJECTED_BY_PRINCIPAL',
      previous_status: booking.status,
      new_status: 'REJECTED_BY_PRINCIPAL',
      comments_or_reason: rejection_reason.trim(),
    });

    const outboxIds = await emitBookingWorkflowNotificationsInTx(client, {
      booking: { ...booking, status: 'REJECTED_BY_PRINCIPAL', principal_id: principalId },
      eventType: 'REJECTED_BY_PRINCIPAL',
      historyId,
      reason: rejection_reason.trim(),
    });

    await client.query('COMMIT');
    flushOutboxAfterCommit(outboxIds);

    // Email notification to HOD asynchronously
    try {
      const fullDetails = await getBookingDetailsWithHistory(bookingId);
      if (fullDetails) {
        let hodEmail = fullDetails.hod_email;
        if (!hodEmail && fullDetails.department) {
          const deptRes = await pool.query(
            'SELECT hod_email FROM departments WHERE LOWER(name) = LOWER($1) OR LOWER(code) = LOWER($1) LIMIT 1',
            [fullDetails.department]
          );
          if (deptRes.rows.length > 0 && deptRes.rows[0].hod_email) {
            hodEmail = deptRes.rows[0].hod_email;
          }
        }
        if (!hodEmail && fullDetails.department) {
          const hodUser = await pool.query(
            "SELECT email FROM users WHERE role = 'HOD' AND LOWER(department) = LOWER($1) LIMIT 1",
            [fullDetails.department]
          );
          if (hodUser.rows.length > 0) hodEmail = hodUser.rows[0].email;
        }

        if (hodEmail) {
          await notifyHodPrincipalRejected(fullDetails, hodEmail, rejection_reason.trim());
        }
      }
    } catch (emailErr) {
      console.warn('⚠️ Principal rejection email notification warning:', emailErr.message);
    }

    return res.status(200).json({
      success: true,
      message: 'Booking request rejected by Principal. Notification sent to HOD.',
      status: 'REJECTED_BY_PRINCIPAL',
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('rejectBookingByPrincipal error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error rejecting booking request by Principal.',
    });
  } finally {
    client.release();
  }
};

module.exports = {
  getPendingPrincipalBookings,
  getPrincipalBookingHistory,
  approveBookingByPrincipal,
  rejectBookingByPrincipal,
};

