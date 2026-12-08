const pool = require('../config/db');
const { sanitizeBookingsForPrincipal } = require('../services/bookingService');
const { emitReportNotificationsInTx } = require('../services/notificationService');
const { flushOutboxAfterCommit } = require('../services/pushService');

const BOOKING_LIST_SQL = `
  SELECT b.*, a.name AS auditorium_name, a.location AS auditorium_location, a.capacity AS auditorium_capacity,
         u_hod.full_name AS hod_name, u_hod.role AS requester_role,
         u_dean.full_name AS dean_name, u_adm.full_name AS admin_name
  FROM bookings b
  JOIN auditoriums a ON b.auditorium_id = a.id
  LEFT JOIN users u_hod ON b.hod_id = u_hod.id
  LEFT JOIN users u_dean ON b.dean_id = u_dean.id
  LEFT JOIN users u_adm ON b.admin_id = u_adm.id`;

const REPORT_SELECT_SQL = `
  SELECT r.id, r.booking_id, r.reported_by, r.reporter_role, r.remarks, r.status,
         r.dean_remarks, r.forwarded_at, r.created_at, r.cancelled_at, r.cancel_reason,
         can.full_name AS cancelled_by_name,
         rep.full_name AS reporter_name,
         fwd.full_name AS forwarded_by_name,
         b.booking_ref, b.event_name, b.department, b.event_date, b.start_time, b.end_time, b.period_slot,
         b.booking_staff_name, b.booking_staff_phone, b.participant_count,
         a.name AS auditorium_name
  FROM event_reports r
  JOIN bookings b ON r.booking_id = b.id
  JOIN auditoriums a ON b.auditorium_id = a.id
  LEFT JOIN users rep ON r.reported_by = rep.id
  LEFT JOIN users fwd ON r.forwarded_by = fwd.id
  LEFT JOIN users can ON r.cancelled_by = can.id`;

// Technician allocations are stored as JSON [{ id, name, email, ... }]; match the signed-in technician by id or email
function assignedToTechSql(idParam, emailParam) {
  return `(
    b.allocated_technicians @> jsonb_build_array(jsonb_build_object('id', ${idParam}::int))
    OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(b.allocated_technicians, '[]'::jsonb)) t
      WHERE LOWER(t->>'email') = LOWER(${emailParam})
    )
  )`;
}

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function toDateKey(val) {
  if (!val) return '';
  if (val instanceof Date) {
    return `${val.getFullYear()}-${String(val.getMonth() + 1).padStart(2, '0')}-${String(val.getDate()).padStart(2, '0')}`;
  }
  return String(val).slice(0, 10);
}

/**
 * GET /api/oversight/bookings — every booking, for Principal, Management, Dean and Hall Admin overviews
 */
const getAllBookingsOverview = async (req, res) => {
  try {
    const result = await pool.query(`${BOOKING_LIST_SQL} ORDER BY b.event_date DESC, b.start_time ASC`);
    const bookings = sanitizeBookingsForPrincipal(result.rows).map((b, i) => ({
      ...b,
      requester_role: result.rows[i].requester_role,
    }));
    return res.status(200).json({ success: true, count: bookings.length, bookings });
  } catch (error) {
    console.error('getAllBookingsOverview error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error fetching bookings.' });
  }
};

/**
 * GET /api/technician/assignments — confirmed events the signed-in technician is assigned to
 */
const getTechnicianAssignments = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT b.id, b.booking_ref, b.event_name, b.event_purpose, b.department, b.event_date,
              b.start_time, b.end_time, b.period_slot, b.participant_count, b.status,
              b.booking_staff_name, b.booking_staff_phone, b.allocated_technicians, b.admin_remarks,
              a.name AS auditorium_name, a.location AS auditorium_location,
              EXISTS (SELECT 1 FROM event_reports r WHERE r.booking_id = b.id AND r.reported_by = $1) AS reported_by_me
       FROM bookings b
       JOIN auditoriums a ON b.auditorium_id = a.id
       WHERE b.status = 'CONFIRMED' AND ${assignedToTechSql('$1', '$2')}
       ORDER BY b.event_date ASC, b.start_time ASC`,
      [req.user.userId, req.user.email || '']
    );
    return res.status(200).json({ success: true, count: result.rows.length, assignments: result.rows });
  } catch (error) {
    console.error('getTechnicianAssignments error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error fetching assignments.' });
  }
};

/**
 * POST /api/reports — Hall Admin or an assigned technician reports that the department did not turn up
 */
const createNoShowReport = async (req, res) => {
  const client = await pool.connect();
  try {
    const bookingId = parseInt(req.body.booking_id, 10);
    const remarks = String(req.body.remarks || '').trim().slice(0, 1000);
    if (!Number.isInteger(bookingId)) {
      return res.status(400).json({ success: false, message: 'booking_id is required.' });
    }

    const role = String(req.user.role || '').toUpperCase();
    const bookingRes = await client.query(
      `SELECT b.* FROM bookings b WHERE b.id = $1 ${role === 'TECHNICIAN' ? `AND ${assignedToTechSql('$2', '$3')}` : ''}`,
      role === 'TECHNICIAN' ? [bookingId, req.user.userId, req.user.email || ''] : [bookingId]
    );
    if (bookingRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: role === 'TECHNICIAN' ? 'You are not assigned to this event.' : 'Booking not found.',
      });
    }
    const booking = bookingRes.rows[0];

    if (booking.status !== 'CONFIRMED') {
      return res.status(400).json({ success: false, message: 'Only confirmed bookings can be reported.' });
    }
    if (toDateKey(booking.event_date) > todayKey()) {
      return res.status(400).json({ success: false, message: 'You can report a no-show only on or after the event date.' });
    }

    await client.query('BEGIN');
    const insertRes = await client.query(
      `INSERT INTO event_reports (booking_id, reported_by, reporter_role, report_type, remarks)
       VALUES ($1, $2, $3, 'NO_SHOW', $4)
       ON CONFLICT (booking_id, reported_by) DO NOTHING
       RETURNING *`,
      [booking.id, req.user.userId, role, remarks || null]
    );
    if (insertRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ success: false, message: 'You have already reported this event.' });
    }
    const report = insertRes.rows[0];
    const outboxIds = await emitReportNotificationsInTx(client, { report, booking, stage: 'SUBMITTED' });
    await client.query('COMMIT');
    flushOutboxAfterCommit(outboxIds);

    return res.status(201).json({ success: true, message: 'Report sent to the Dean and Hall Admin.', report });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('createNoShowReport error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error creating report.' });
  } finally {
    client.release();
  }
};

/**
 * GET /api/reports — Dean and Hall Admin see all; technicians see their own;
 * Principal and Management see only reports the Dean has forwarded. Departments never see reports.
 */
const listReports = async (req, res) => {
  try {
    const role = String(req.user.role || '').toUpperCase();
    let where = '';
    const params = [];
    if (role === 'TECHNICIAN') {
      params.push(req.user.userId);
      where = 'WHERE r.reported_by = $1';
    } else if (role === 'PRINCIPAL' || role === 'MANAGEMENT') {
      where = "WHERE r.status = 'FORWARDED'";
    } else if (role !== 'DEAN' && role !== 'ADMIN') {
      return res.status(403).json({ success: false, message: 'You do not have access to reports.' });
    }
    const result = await pool.query(`${REPORT_SELECT_SQL} ${where} ORDER BY r.created_at DESC`, params);
    return res.status(200).json({ success: true, count: result.rows.length, reports: result.rows });
  } catch (error) {
    console.error('listReports error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error fetching reports.' });
  }
};

/**
 * POST /api/reports/:id/forward — Dean forwards a verified report to Principal and Management
 */
const forwardReport = async (req, res) => {
  const client = await pool.connect();
  try {
    const reportId = parseInt(req.params.id, 10);
    const deanRemarks = String(req.body.dean_remarks || '').trim().slice(0, 1000);
    const reportRes = await client.query('SELECT * FROM event_reports WHERE id = $1', [reportId]);
    if (reportRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Report not found.' });
    }
    if (reportRes.rows[0].status !== 'SUBMITTED') {
      return res.status(409).json({
        success: false,
        message: reportRes.rows[0].status === 'FORWARDED' ? 'This report has already been forwarded.' : 'This report was cancelled.',
      });
    }

    await client.query('BEGIN');
    const updated = await client.query(
      `UPDATE event_reports
       SET status = 'FORWARDED', forwarded_by = $1, forwarded_at = NOW(), dean_remarks = $2
       WHERE id = $3 RETURNING *`,
      [req.user.userId, deanRemarks || null, reportId]
    );
    const report = updated.rows[0];
    const bookingRes = await client.query('SELECT * FROM bookings WHERE id = $1', [report.booking_id]);
    const outboxIds = await emitReportNotificationsInTx(client, {
      report: { ...report, remarks: deanRemarks || report.remarks },
      booking: bookingRes.rows[0],
      stage: 'FORWARDED',
    });
    await client.query('COMMIT');
    flushOutboxAfterCommit(outboxIds);

    return res.status(200).json({ success: true, message: 'Report forwarded to Principal and Management.', report });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('forwardReport error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error forwarding report.' });
  } finally {
    client.release();
  }
};

/**
 * POST /api/reports/:id/cancel — Dean dismisses a report that should not go further (only before forwarding)
 */
const cancelReport = async (req, res) => {
  const client = await pool.connect();
  try {
    const reportId = parseInt(req.params.id, 10);
    const reason = String(req.body.reason || '').trim().slice(0, 1000);
    const reportRes = await client.query('SELECT * FROM event_reports WHERE id = $1', [reportId]);
    if (reportRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Report not found.' });
    }
    if (reportRes.rows[0].status !== 'SUBMITTED') {
      return res.status(409).json({
        success: false,
        message: reportRes.rows[0].status === 'FORWARDED'
          ? 'A forwarded report cannot be cancelled.'
          : 'This report is already cancelled.',
      });
    }

    await client.query('BEGIN');
    const updated = await client.query(
      `UPDATE event_reports
       SET status = 'CANCELLED', cancelled_by = $1, cancelled_at = NOW(), cancel_reason = $2
       WHERE id = $3 RETURNING *`,
      [req.user.userId, reason || null, reportId]
    );
    const report = updated.rows[0];
    const bookingRes = await client.query('SELECT * FROM bookings WHERE id = $1', [report.booking_id]);
    const outboxIds = await emitReportNotificationsInTx(client, {
      report: { ...report, remarks: reason || null },
      booking: bookingRes.rows[0],
      stage: 'CANCELLED',
      actorId: req.user.userId,
    });
    await client.query('COMMIT');
    flushOutboxAfterCommit(outboxIds);

    return res.status(200).json({ success: true, message: 'Report cancelled.', report });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('cancelReport error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error cancelling report.' });
  } finally {
    client.release();
  }
};

module.exports = {
  cancelReport,
  getAllBookingsOverview,
  getTechnicianAssignments,
  createNoShowReport,
  listReports,
  forwardReport,
};
