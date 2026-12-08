const pool = require('../config/db');
const { logHistory, getBookingDetailsWithHistory, sanitizeBookingsForDean } = require('../services/bookingService');
const { notifyBookingConfirmedByDean, notifyHodAndPrincipalDeanRejected } = require('../services/emailService');

// Requests waiting for the Dean (older records may still carry the retired Principal statuses)
const DEAN_ACTIONABLE = ['PENDING_DEAN', 'PENDING_PRINCIPAL', 'APPROVED_BY_PRINCIPAL'];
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
       WHERE b.status::text = ANY($1::text[])
       ORDER BY b.created_at DESC`,
      [DEAN_ACTIONABLE]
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

    if (!DEAN_ACTIONABLE.includes(booking.status)) {
      return res.status(400).json({
        success: false,
        message: 'This request is no longer awaiting Dean approval.',
      });
    }

    await client.query('BEGIN');

    // Lock the hall and make sure nothing confirmed overlaps before fixing the date
    await client.query('SELECT id FROM auditoriums WHERE id = $1 FOR UPDATE', [booking.auditorium_id]);
    const clashRes = await client.query(
      `SELECT booking_ref, event_name, department FROM bookings
       WHERE auditorium_id = $1 AND event_date = $2 AND status = 'CONFIRMED' AND id != $3
         AND (start_time < $5::time AND end_time > $4::time)
       LIMIT 1`,
      [booking.auditorium_id, booking.event_date, booking.id, booking.start_time, booking.end_time]
    );
    if (clashRes.rows.length > 0) {
      await client.query('ROLLBACK');
      const c = clashRes.rows[0];
      return res.status(409).json({
        success: false,
        message: `This slot is already confirmed for ${c.department} ("${c.event_name}", ${c.booking_ref}).`,
      });
    }

    // Dean approval is final: the booking becomes CONFIRMED
    await client.query(
      `UPDATE bookings 
       SET status = 'CONFIRMED', dean_id = $1, dean_action_at = NOW(), updated_at = NOW()
       WHERE id = $2`,
      [deanId, bookingId]
    );

    const historyId = await logHistory(client, {
      booking_id: bookingId,
      action_by: deanId,
      action_role: req.user.role,
      action_name: 'APPROVED_BY_DEAN',
      previous_status: booking.status,
      new_status: 'CONFIRMED',
      comments_or_reason: comments || 'Approved by Dean.',
    });

    const outboxIds = await emitBookingWorkflowNotificationsInTx(client, {
      booking: { ...booking, status: 'CONFIRMED', dean_id: deanId },
      eventType: 'BOOKING_CONFIRMED_BY_DEAN',
      historyId,
    });

    await client.query('COMMIT');
    flushOutboxAfterCommit(outboxIds);

    // Email the requester and the Hall Admin (non-blocking)
    getBookingDetailsWithHistory(bookingId)
      .then(async (fullDetails) => {
        if (!fullDetails) return;
        const ownerRes = await pool.query('SELECT email FROM users WHERE id = $1', [fullDetails.hod_id]);
        const adminRes = await pool.query("SELECT email FROM users WHERE role = 'ADMIN' ORDER BY id ASC LIMIT 1");
        await notifyBookingConfirmedByDean(fullDetails, {
          ownerEmail: ownerRes.rows[0]?.email || null,
          adminEmail: adminRes.rows[0]?.email || null,
        });
      })
      .catch((e) => console.error('❌ [Dean Approval] Notification error:', e.message));

    return res.status(200).json({
      success: true,
      message: 'Booking approved and confirmed. The requester and Hall Admin have been notified.',
      status: 'CONFIRMED',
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

    if (!DEAN_ACTIONABLE.includes(booking.status)) {
      return res.status(400).json({
        success: false,
        message: 'This request is no longer awaiting Dean approval.',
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

    // Email the requester (non-blocking)
    getBookingDetailsWithHistory(bookingId)
      .then(async (fullDetails) => {
        if (!fullDetails) return;
        const ownerRes = await pool.query('SELECT email FROM users WHERE id = $1', [fullDetails.hod_id]);
        await notifyHodAndPrincipalDeanRejected(fullDetails, ownerRes.rows[0]?.email || null, null, rejection_reason.trim());
      })
      .catch((e) => console.warn('⚠️ Dean rejection email notification warning:', e.message));

    return res.status(200).json({
      success: true,
      message: 'Booking request rejected. The requester has been notified.',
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

