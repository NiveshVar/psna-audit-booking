const pool = require('../config/db');
const { logHistory, getBookingDetailsWithHistory, getEmailsByRole, getActiveUserByRole, sanitizeBookingsForDean } = require('../services/bookingService');
const { notifyAdminDeanApproved, notifyHodAndPrincipalDeanRejected } = require('../services/emailService');
const { emitBookingWorkflowNotificationsInTx } = require('../services/notificationService');
const { flushOutboxAfterCommit } = require('../services/pushService');

const DEAN_SELECT_SQL = `SELECT 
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

const getPendingDeanBookings = async (req, res) => {
  try {
    const result = await pool.query(
      `${DEAN_SELECT_SQL}
       WHERE b.status IN ('APPROVED_BY_PRINCIPAL', 'PENDING_DEAN')
       ORDER BY b.created_at DESC`
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      bookings: sanitizeBookingsForDean(result.rows),
    });
  } catch (error) {
    console.error('getPendingDeanBookings error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error fetching Dean requests.',
    });
  }
};

const getDeanBookingHistory = async (req, res) => {
  try {
    const result = await pool.query(
      `${DEAN_SELECT_SQL}
       WHERE b.status IS NOT NULL
       ORDER BY b.created_at DESC`
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      bookings: sanitizeBookingsForDean(result.rows),
    });
  } catch (error) {
    console.error('getDeanBookingHistory error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error fetching Dean booking history.',
    });
  }
};

const approveBookingByDean = async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { comments } = req.body;
    const deanId = req.user.userId;

    const isNum = /^\d+$/.test(String(id).trim());
    const bookingRes = isNum
      ? await client.query('SELECT * FROM bookings WHERE id = $1', [parseInt(id, 10)])
      : await client.query('SELECT * FROM bookings WHERE booking_ref = $1', [String(id).trim()]);
    if (bookingRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    const booking = bookingRes.rows[0];
    const bookingId = booking.id;

    if (!['APPROVED_BY_PRINCIPAL', 'PENDING_DEAN'].includes(booking.status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid action. Booking is in '${booking.status}' status, not 'APPROVED_BY_PRINCIPAL'.`,
      });
    }

    await client.query('BEGIN');

    await client.query(
      `UPDATE bookings 
       SET status = 'APPROVED_BY_DEAN', dean_id = $1, dean_action_at = NOW(), updated_at = NOW()
       WHERE id = $2`,
      [deanId, bookingId]
    );

    const historyId = await logHistory(client, {
      booking_id: bookingId,
      action_by: deanId,
      action_role: req.user.role,
      action_name: 'APPROVED_BY_DEAN',
      previous_status: booking.status,
      new_status: 'APPROVED_BY_DEAN',
      comments_or_reason: comments || 'Approved by Dean.',
    });

    const outboxIds = await emitBookingWorkflowNotificationsInTx(client, {
      booking: { ...booking, status: 'APPROVED_BY_DEAN', dean_id: deanId },
      eventType: 'APPROVED_BY_DEAN',
      historyId,
    });

    await client.query('COMMIT');
    flushOutboxAfterCommit(outboxIds);

    // Send emails to Hall Admin, HOD, and Principal asynchronously (non-blocking)
    getBookingDetailsWithHistory(bookingId).then(async (fullDetails) => {
      if (fullDetails) {
        fullDetails.dean_remarks = comments;

        // 1. Resolve Auditorium-specific Hall Admin email from PostgreSQL
        let adminEmail = null;
        let adminName = null;

        if (fullDetails.auditorium_id) {
          const audRes = await pool.query('SELECT id, name, admin_name, admin_email FROM auditoriums WHERE id = $1', [fullDetails.auditorium_id]);
          if (audRes.rows.length > 0 && audRes.rows[0].admin_email && audRes.rows[0].admin_email.includes('@')) {
            adminEmail = audRes.rows[0].admin_email.trim();
            adminName = audRes.rows[0].admin_name;
          }
        }

        if (!adminEmail) {
          const activeAdminRes = await pool.query("SELECT id, full_name, email FROM users WHERE role = 'ADMIN' ORDER BY id DESC LIMIT 1");
          if (activeAdminRes.rows.length > 0 && activeAdminRes.rows[0].email) {
            adminEmail = activeAdminRes.rows[0].email.trim();
            if (!adminName) adminName = activeAdminRes.rows[0].full_name;
          }
        }

        if (adminEmail) {
          console.log(`📌 [Dean Approval] Auditorium "${fullDetails.auditorium_name}" (ID: ${fullDetails.auditorium_id}) -> Hall Admin: ${adminName || 'Admin'} <${adminEmail}>`);
          if (adminName) fullDetails.admin_name = adminName;
        }

        // 2. Principal email
        let principalEmail = fullDetails.principal_email;
        if (!principalEmail) {
          const activePrincipalRes = await pool.query("SELECT email FROM users WHERE role = 'PRINCIPAL' ORDER BY id DESC LIMIT 1");
          if (activePrincipalRes.rows.length > 0) principalEmail = activePrincipalRes.rows[0].email;
        }

        // 3. HOD email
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

        await notifyAdminDeanApproved(fullDetails, adminEmail, hodEmail, principalEmail);
      } else {
        console.error(`❌ [Dean Approval] Booking not found for ID: ${bookingId}`);
      }
    }).catch(e => console.error('❌ [Dean Approval] Notification error:', e.message));

    return res.status(200).json({
      success: true,
      message: 'Booking request approved by Dean successfully. Notifications sent to Hall Admin, HOD, and Principal.',
      status: 'APPROVED_BY_DEAN',
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('approveBookingByDean error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error approving booking request by Dean.',
    });
  } finally {
    client.release();
  }
};

const rejectBookingByDean = async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { rejection_reason } = req.body;
    const deanId = req.user.userId;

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

    if (!['APPROVED_BY_PRINCIPAL', 'PENDING_DEAN'].includes(booking.status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid action. Booking is in '${booking.status}' status, not 'APPROVED_BY_PRINCIPAL'.`,
      });
    }

    await client.query('BEGIN');

    await client.query(
      `UPDATE bookings 
       SET status = 'REJECTED_BY_DEAN', rejection_reason = $1, dean_id = $2, dean_action_at = NOW(), updated_at = NOW()
       WHERE id = $3`,
      [rejection_reason.trim(), deanId, bookingId]
    );

    const historyId = await logHistory(client, {
      booking_id: bookingId,
      action_by: deanId,
      action_role: req.user.role,
      action_name: 'REJECTED_BY_DEAN',
      previous_status: booking.status,
      new_status: 'REJECTED_BY_DEAN',
      comments_or_reason: rejection_reason.trim(),
    });

    const outboxIds = await emitBookingWorkflowNotificationsInTx(client, {
      booking: { ...booking, status: 'REJECTED_BY_DEAN', dean_id: deanId },
      eventType: 'REJECTED_BY_DEAN',
      historyId,
      reason: rejection_reason.trim(),
    });

    await client.query('COMMIT');
    flushOutboxAfterCommit(outboxIds);

    // Email notification to HOD and Principal asynchronously
    try {
      const fullDetails = await getBookingDetailsWithHistory(bookingId);
      if (fullDetails) {
        let principalEmail = fullDetails.principal_email;
        if (!principalEmail) {
          const activePrincipal = await getActiveUserByRole('PRINCIPAL');
          principalEmail = activePrincipal?.email || (await getEmailsByRole('PRINCIPAL'))[0];
        }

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

        await notifyHodAndPrincipalDeanRejected(fullDetails, hodEmail, principalEmail, rejection_reason.trim());
      }
    } catch (emailErr) {
      console.warn('⚠️ Dean rejection email notification warning:', emailErr.message);
    }

    return res.status(200).json({
      success: true,
      message: 'Booking request rejected by Dean. Notifications sent to HOD and Principal.',
      status: 'REJECTED_BY_DEAN',
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('rejectBookingByDean error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error rejecting booking request by Dean.',
    });
  } finally {
    client.release();
  }
};

module.exports = {
  getPendingDeanBookings,
  getDeanBookingHistory,
  approveBookingByDean,
  rejectBookingByDean,
};

