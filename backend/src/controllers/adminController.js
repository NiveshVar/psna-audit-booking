const pool = require('../config/db');
const { checkAvailability } = require('../services/availabilityService');
const {
  logHistory,
  getBookingDetailsWithHistory,
  sanitizeBookingForAdmin,
  sanitizeBookingsForAdmin,
  sanitizePublicSchedules,
} = require('../services/bookingService');
const { notifyTechnicianAssignment, notifyBookingCancelled } = require('../services/emailService');
const { emitBookingWorkflowNotificationsInTx } = require('../services/notificationService');
const { flushOutboxAfterCommit } = require('../services/pushService');

/**
 * Get bookings pending Admin review/confirmation
 */
const getPendingAdminBookings = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT 
        b.*, 
        a.name as auditorium_name, a.location as auditorium_location, a.capacity as auditorium_capacity,
        a.admin_name as auditorium_admin_name,
        u_hod.full_name as hod_name, u_hod.email as hod_email, u_hod.phone_number as hod_phone,
        u_dean.full_name as dean_name,
        u_prin.full_name as principal_name
       FROM bookings b
       JOIN auditoriums a ON b.auditorium_id = a.id
       LEFT JOIN users u_hod ON b.hod_id = u_hod.id
       LEFT JOIN users u_dean ON b.dean_id = u_dean.id
       LEFT JOIN users u_prin ON b.principal_id = u_prin.id
       WHERE b.status IN ('APPROVED_BY_DEAN', 'PENDING_ADMIN', 'ADMIN_CHECKING', 'ARRANGEMENTS_CHECKED')
          OR (b.status = 'CONFIRMED'
              AND b.event_date >= CURRENT_DATE
              AND COALESCE(jsonb_array_length(b.allocated_technicians), 0) = 0)
       ORDER BY b.event_date ASC, b.start_time ASC`
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      bookings: sanitizeBookingsForAdmin(result.rows),
    });
  } catch (error) {
    console.error('getPendingAdminBookings error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error fetching Admin pending requests.',
    });
  }
};

/**
 * Get detailed booking information by ID for Admin
 */
const getAdminBookingById = async (req, res) => {
  try {
    const { id } = req.params;
    const booking = await getBookingDetailsWithHistory(id);

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: 'Booking not found.',
      });
    }

    return res.status(200).json({
      success: true,
      booking: sanitizeBookingForAdmin(booking),
    });
  } catch (error) {
    console.error('getAdminBookingById error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error fetching booking details.',
    });
  }
};

/**
 * Perform clash re-check against current DB state
 */
const verifyClashCheck = async (req, res) => {
  try {
    const { id } = req.params;

    const bookingRes = await pool.query('SELECT * FROM bookings WHERE id = $1', [id]);
    if (bookingRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    const booking = bookingRes.rows[0];

    const result = await checkAvailability({
      auditorium_id: booking.auditorium_id,
      event_date: booking.event_date,
      start_time: booking.start_time,
      end_time: booking.end_time,
      exclude_booking_id: booking.id,
      includeContact: true,
    });

    return res.status(200).json({
      success: true,
      booking_id: booking.id,
      booking_ref: booking.booking_ref,
      clash_analysis: result,
    });
  } catch (error) {
    console.error('verifyClashCheck error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error performing clash check.',
    });
  }
};

/**
 * Admin Check API: Record arrangement & availability checks
 */
const updateArrangementCheck = async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { arrangements, admin_remarks } = req.body; 
    const adminId = req.user.userId;

    const bookingRes = await client.query('SELECT * FROM bookings WHERE id = $1', [id]);
    if (bookingRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    const booking = bookingRes.rows[0];

    if (!['APPROVED_BY_DEAN', 'PENDING_ADMIN', 'ADMIN_CHECKING', 'ARRANGEMENTS_CHECKED'].includes(booking.status)) {
      return res.status(400).json({
        success: false,
        message: `Admin check cannot be updated when booking is in '${booking.status}' status.`,
      });
    }

    await client.query('BEGIN');

    if (Array.isArray(arrangements)) {
      for (const item of arrangements) {
        if (item.id) {
          await client.query(
            `UPDATE booking_arrangements 
             SET is_checked = $1, admin_remarks = $2, checked_by = $3, checked_at = NOW()
             WHERE id = $4 AND booking_id = $5`,
            [!!item.is_checked, item.remarks || null, adminId, item.id, id]
          );
        }
      }
    }

    const newStatus = 'ARRANGEMENTS_CHECKED';

    await client.query(
      `UPDATE bookings 
       SET status = $1, admin_remarks = $2, admin_id = $3, updated_at = NOW()
       WHERE id = $4`,
      [newStatus, admin_remarks || booking.admin_remarks || 'Arrangements & availability checked by Admin.', adminId, id]
    );

    const historyId = await logHistory(client, {
      booking_id: id,
      action_by: adminId,
      action_role: req.user.role,
      action_name: 'ARRANGEMENTS_CHECKED',
      previous_status: booking.status,
      new_status: newStatus,
      comments_or_reason: admin_remarks || 'Arrangements & availability verified and recorded.',
    });

    const outboxIds = await emitBookingWorkflowNotificationsInTx(client, {
      booking: { ...booking, status: newStatus, admin_id: adminId },
      eventType: 'ARRANGEMENTS_CHECKED',
      historyId,
    });

    await client.query('COMMIT');
    flushOutboxAfterCommit(outboxIds);

    const updatedBooking = await getBookingDetailsWithHistory(id);

    return res.status(200).json({
      success: true,
      message: 'Arrangements status and admin remarks recorded successfully.',
      booking: sanitizeBookingForAdmin(updatedBooking),
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('updateArrangementCheck error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error recording Admin check.',
    });
  } finally {
    client.release();
  }
};

/**
 * Admin Final Confirmation API with Row Locking & Double Booking Prevention
 */
// Bookings the Hall Admin can (re)assign technicians to. Dean approval now confirms a booking;
// older records may still sit in the retired intermediate statuses.
const ASSIGNABLE_STATUSES = ['CONFIRMED', 'APPROVED_BY_DEAN', 'PENDING_ADMIN', 'ADMIN_CHECKING', 'ARRANGEMENTS_CHECKED'];

/**
 * Assign enrolled technicians to a confirmed booking (route name kept as /confirm for compatibility)
 */
const confirmBookingByAdmin = async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const adminId = req.user.userId;

    const isNum = /^\d+$/.test(String(id).trim());
    const bookingRes = isNum
      ? await client.query('SELECT * FROM bookings WHERE id = $1', [parseInt(id, 10)])
      : await client.query('SELECT * FROM bookings WHERE booking_ref = $1', [String(id).trim()]);
    if (bookingRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }
    const booking = bookingRes.rows[0];

    if (!ASSIGNABLE_STATUSES.includes(booking.status)) {
      return res.status(400).json({
        success: false,
        message: 'Technicians can only be assigned to bookings the Dean has confirmed.',
      });
    }

    // Resolve the selection against enrolled technician accounts (by id, then email)
    const requested = Array.isArray(req.body.technicians)
      ? req.body.technicians
      : (Array.isArray(req.body.allocated_technicians) ? req.body.allocated_technicians : []);
    const techRes = await client.query(
      "SELECT id, full_name, email, phone_number, department FROM users WHERE role = 'TECHNICIAN'"
    );
    const resolved = [];
    for (const t of requested) {
      const match = techRes.rows.find(
        (d) =>
          (t?.id && Number(t.id) === Number(d.id)) ||
          (t?.email && String(t.email).trim().toLowerCase() === String(d.email).toLowerCase())
      );
      if (match && !resolved.some((r) => r.id === match.id)) {
        resolved.push({
          id: match.id,
          name: match.full_name,
          phone: match.phone_number || '',
          email: match.email,
          role: t?.role || match.department || 'Technician',
        });
      }
    }
    if (resolved.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Select at least one enrolled technician.',
      });
    }

    const workerName = resolved.map((t) => t.name).filter(Boolean).join(', ');
    const workerPhone = resolved.map((t) => t.phone).filter(Boolean).join(', ');
    const remarks = (req.body.admin_remarks || '').trim() || booking.admin_remarks || null;

    await client.query('BEGIN');
    await client.query(
      `UPDATE bookings
       SET status = 'CONFIRMED',
           admin_remarks = $1,
           admin_id = $2,
           allocated_technicians = $3::jsonb,
           allocated_worker_name = $4,
           allocated_worker_phone = $5,
           admin_action_at = NOW(),
           updated_at = NOW()
       WHERE id = $6`,
      [remarks, adminId, JSON.stringify(resolved), workerName, workerPhone, booking.id]
    );

    const historyId = await logHistory(client, {
      booking_id: booking.id,
      action_by: adminId,
      action_role: req.user.role,
      action_name: 'TECHNICIANS_ASSIGNED',
      previous_status: booking.status,
      new_status: 'CONFIRMED',
      comments_or_reason: `Technicians assigned: ${workerName}`,
    });

    const outboxIds = await emitBookingWorkflowNotificationsInTx(client, {
      booking: { ...booking, status: 'CONFIRMED', allocated_technicians: resolved },
      eventType: 'TECHNICIANS_ASSIGNED',
      historyId,
    });

    await client.query('COMMIT');
    flushOutboxAfterCommit(outboxIds);

    // Email each assigned technician (non-blocking)
    getBookingDetailsWithHistory(booking.id)
      .then(async (fullDetails) => {
        if (!fullDetails) return;
        for (const tech of resolved) {
          if (tech.email) await notifyTechnicianAssignment(fullDetails, tech);
        }
      })
      .catch((e) => console.warn('⚠️ Technician assignment email warning:', e.message));

    const updated = await getBookingDetailsWithHistory(booking.id);
    return res.status(200).json({
      success: true,
      message: 'Technicians assigned.',
      status: 'CONFIRMED',
      booking: sanitizeBookingForAdmin(updated),
    });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('assignTechnicians error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error assigning technicians.' });
  } finally {
    client.release();
  }
};

/**
 * Admin Cancellation API
 */
const cancelBookingByAdmin = async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { cancellation_reason } = req.body;
    const adminId = req.user.userId;

    const bookingRes = await client.query('SELECT * FROM bookings WHERE id = $1', [id]);
    if (bookingRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    const booking = bookingRes.rows[0];

    if (booking.status === 'CANCELLED') {
      return res.status(400).json({
        success: false,
        message: 'Booking is already cancelled.',
      });
    }

    const reason = cancellation_reason || req.body.reason || 'Cancelled by Administrator.';

    await client.query('BEGIN');

    await client.query(
      `UPDATE bookings 
       SET status = 'CANCELLED', admin_remarks = $1, admin_id = $2, updated_at = NOW()
       WHERE id = $3`,
      [reason, adminId, id]
    );

    const historyId = await logHistory(client, {
      booking_id: id,
      action_by: adminId,
      action_role: req.user.role,
      action_name: 'CANCELLED_BY_ADMIN',
      previous_status: booking.status,
      new_status: 'CANCELLED',
      comments_or_reason: reason,
    });

    const outboxIds = await emitBookingWorkflowNotificationsInTx(client, {
      booking: { ...booking, status: 'CANCELLED', admin_id: adminId },
      eventType: 'BOOKING_CANCELLED_BY_ADMIN',
      historyId,
      reason,
    });

    await client.query('COMMIT');
    flushOutboxAfterCommit(outboxIds);

    // Asynchronously dispatch cancellation notification to stakeholders
    getBookingDetailsWithHistory(id).then(async (fullDetails) => {
      if (fullDetails) {
        await notifyBookingCancelled(
          fullDetails,
          `Hall Administrator (${req.user.full_name || req.user.email})`,
          reason,
          fullDetails.hod_email,
          fullDetails.dean_email,
          fullDetails.principal_email
        );
      }
    }).catch(e => console.error('❌ [Admin Cancellation Email] Notification error:', e.message));

    return res.status(200).json({
      success: true,
      message: 'Booking cancelled by Admin successfully.',
      status: 'CANCELLED',
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('cancelBookingByAdmin error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error cancelling booking by Admin.',
    });
  } finally {
    client.release();
  }
};

/**
 * Get confirmed schedule calendar
 */
const getScheduleCalendar = async (req, res) => {
  try {
    const { start_date, end_date, auditorium_id } = req.query;

    let query = `
      SELECT 
        b.id, b.booking_ref, b.auditorium_id, b.event_name, b.department,
        b.event_date, b.event_date AS end_date, b.start_time, b.end_time, b.duration_hours,
        b.period_slot, b.status,
        a.name as auditorium_name, a.location as auditorium_location, a.capacity as auditorium_capacity
      FROM bookings b
      JOIN auditoriums a ON b.auditorium_id = a.id
      WHERE b.status = 'CONFIRMED'
    `;

    const params = [];

    if (auditorium_id) {
      params.push(auditorium_id);
      query += ` AND b.auditorium_id = $${params.length}`;
    }

    if (start_date) {
      params.push(start_date);
      query += ` AND b.event_date >= $${params.length}`;
    }

    if (end_date) {
      params.push(end_date);
      query += ` AND b.event_date <= $${params.length}`;
    }

    query += ` ORDER BY b.event_date ASC, b.start_time ASC`;

    const result = await pool.query(query, params);

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      schedule: sanitizePublicSchedules(result.rows),
    });
  } catch (error) {
    console.error('getScheduleCalendar error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error fetching schedule calendar.',
    });
  }
};

/**
 * Hall Admin Event History API
 * Returns all past and current booking records with optional filtering (dept, status, date range, search)
 */
const getEventHistory = async (req, res) => {
  try {
    const { department, status, search, startDate, endDate } = req.query;
    let query = `
      SELECT 
        b.*, 
        a.name as auditorium_name, a.location as auditorium_location, a.capacity as auditorium_capacity,
        a.admin_name as auditorium_admin_name,
        u_hod.full_name as hod_name, u_hod.email as hod_email, u_hod.phone_number as hod_phone,
        u_dean.full_name as dean_name,
        u_prin.full_name as principal_name
       FROM bookings b
       JOIN auditoriums a ON b.auditorium_id = a.id
       LEFT JOIN users u_hod ON b.hod_id = u_hod.id
       LEFT JOIN users u_dean ON b.dean_id = u_dean.id
       LEFT JOIN users u_prin ON b.principal_id = u_prin.id
       WHERE b.status IS NOT NULL
    `;
    const params = [];

    if (department && department !== 'ALL') {
      params.push(department);
      query += ` AND LOWER(b.department) = LOWER($${params.length})`;
    }

    if (status && status !== 'ALL') {
      params.push(status);
      query += ` AND (LOWER(b.status) = LOWER($${params.length}) OR LOWER(b.status) LIKE LOWER('%' || $${params.length} || '%'))`;
    }

    if (startDate) {
      params.push(startDate);
      query += ` AND b.event_date >= $${params.length}`;
    }

    if (endDate) {
      params.push(endDate);
      query += ` AND b.event_date <= $${params.length}`;
    }

    if (search && search.trim()) {
      params.push(`%${search.trim().toLowerCase()}%`);
      const searchIdx = params.length;
      query += ` AND (
        LOWER(b.event_name) LIKE $${searchIdx} OR
        LOWER(b.department) LIKE $${searchIdx} OR
        LOWER(u_hod.full_name) LIKE $${searchIdx} OR
        LOWER(b.booking_staff_name) LIKE $${searchIdx} OR
        LOWER(a.name) LIKE $${searchIdx} OR
        LOWER(b.booking_ref) LIKE $${searchIdx} OR
        CAST(b.id AS TEXT) LIKE $${searchIdx}
      )`;
    }

    query += ` ORDER BY b.event_date DESC, b.created_at DESC`;

    const result = await pool.query(query, params);

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      events: sanitizeBookingsForAdmin(result.rows),
    });
  } catch (error) {
    console.error('getEventHistory error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error fetching event history.',
    });
  }
};

module.exports = {
  getPendingAdminBookings,
  getAdminBookingById,
  verifyClashCheck,
  updateArrangementCheck,
  confirmBookingByAdmin,
  cancelBookingByAdmin,
  getScheduleCalendar,
  getEventHistory,
};
