const pool = require('../config/db');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STATUS_GROUPS = {
  CONFIRMED: ['CONFIRMED'],
  PENDING: ['PENDING_DEAN', 'PENDING_PRINCIPAL', 'APPROVED_BY_PRINCIPAL', 'APPROVED_BY_DEAN', 'PENDING_ADMIN', 'ADMIN_CHECKING', 'ARRANGEMENTS_CHECKED'],
  REJECTED: ['REJECTED_BY_DEAN', 'REJECTED_BY_PRINCIPAL'],
  CANCELLED: ['CANCELLED'],
};

/**
 * GET /api/exports/bookings — booking history rows for PDF / Excel downloads.
 * Filters: from, to (YYYY-MM-DD), auditorium_id, status (CONFIRMED|PENDING|REJECTED|CANCELLED), department.
 * Department accounts are always limited to their own department, whatever the request says.
 */
const getBookingHistoryExport = async (req, res) => {
  try {
    const role = String(req.user.role || '').toUpperCase();
    const where = [];
    const params = [];
    const add = (sql, value) => {
      params.push(value);
      where.push(sql.replace('?', `$${params.length}`));
    };

    if (role === 'HOD') {
      params.push(req.user.department || '', req.user.userId);
      where.push(`(LOWER(b.department) = LOWER($${params.length - 1}) OR b.hod_id = $${params.length})`);
    } else if (req.query.department && req.query.department !== 'ALL') {
      // "&" and "and" are treated alike so "Computer Science & Engineering" matches "... and Engineering"
      add("LOWER(REPLACE(b.department, '&', 'and')) = LOWER(REPLACE(?, '&', 'and'))", String(req.query.department));
    }

    if (DATE_RE.test(String(req.query.from || ''))) add('b.event_date >= ?::date', req.query.from);
    if (DATE_RE.test(String(req.query.to || ''))) add('b.event_date <= ?::date', req.query.to);
    const audId = parseInt(req.query.auditorium_id, 10);
    if (Number.isInteger(audId)) add('b.auditorium_id = ?', audId);
    const group = STATUS_GROUPS[String(req.query.status || '').toUpperCase()];
    if (group) add('b.status::text = ANY(?::text[])', group);

    const result = await pool.query(
      `SELECT b.booking_ref, TO_CHAR(b.event_date, 'YYYY-MM-DD') AS event_date,
              TO_CHAR(b.start_time, 'HH24:MI') AS start_time, TO_CHAR(b.end_time, 'HH24:MI') AS end_time,
              b.period_slot, b.department, b.event_name, b.event_purpose, b.participant_count,
              b.booking_staff_name, b.booking_staff_phone, b.status, b.rejection_reason,
              b.allocated_worker_name, TO_CHAR(b.created_at, 'YYYY-MM-DD') AS requested_on,
              TO_CHAR(b.dean_action_at, 'YYYY-MM-DD') AS dean_decided_on,
              (b.letter_data IS NOT NULL) AS has_letter,
              a.name AS auditorium_name, u_dean.full_name AS dean_name
       FROM bookings b
       JOIN auditoriums a ON b.auditorium_id = a.id
       LEFT JOIN users u_dean ON b.dean_id = u_dean.id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY b.event_date ASC, b.start_time ASC`,
      params
    );

    return res.status(200).json({
      success: true,
      scope: role === 'HOD' ? req.user.department : 'ALL',
      count: result.rows.length,
      bookings: result.rows,
    });
  } catch (error) {
    console.error('getBookingHistoryExport error:', error);
    return res.status(500).json({ success: false, message: 'Unable to prepare the download.' });
  }
};

module.exports = { getBookingHistoryExport };
