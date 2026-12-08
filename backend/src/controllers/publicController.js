const pool = require('../config/db');

const MAX_RANGE_DAYS = 200;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function toKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * GET /api/public/availability?auditorium_id=1&from=YYYY-MM-DD&to=YYYY-MM-DD
 * No sign-in required. Returns only what the public calendar shows: date, time, department,
 * event name and whether it is booked or awaiting the Dean. Never staff names, phones, letters or posters.
 */
const getPublicAvailability = async (req, res) => {
  try {
    const auditoriumId = parseInt(req.query.auditorium_id, 10);
    if (!Number.isInteger(auditoriumId)) {
      return res.status(400).json({ success: false, message: 'auditorium_id is required.' });
    }

    const today = new Date();
    const defaultTo = new Date(today);
    defaultTo.setDate(defaultTo.getDate() + 120);
    const from = DATE_RE.test(String(req.query.from || '')) ? req.query.from : toKey(today);
    const to = DATE_RE.test(String(req.query.to || '')) ? req.query.to : toKey(defaultTo);

    const spanDays = (new Date(`${to}T00:00:00`) - new Date(`${from}T00:00:00`)) / 86400000;
    if (!(spanDays >= 0) || spanDays > MAX_RANGE_DAYS) {
      return res.status(400).json({ success: false, message: `Choose a date range of up to ${MAX_RANGE_DAYS} days.` });
    }

    const result = await pool.query(
      `SELECT TO_CHAR(b.event_date, 'YYYY-MM-DD') AS date,
              TO_CHAR(b.start_time, 'HH24:MI') AS start_time,
              TO_CHAR(b.end_time, 'HH24:MI') AS end_time,
              b.period_slot, b.department, b.event_name,
              CASE WHEN b.status = 'CONFIRMED' THEN 'BOOKED' ELSE 'PENDING' END AS status
       FROM bookings b
       WHERE b.auditorium_id = $1
         AND b.event_date BETWEEN $2::date AND $3::date
         AND b.status::text IN ('CONFIRMED', 'PENDING_DEAN', 'PENDING_PRINCIPAL', 'APPROVED_BY_PRINCIPAL')
       ORDER BY b.event_date ASC, b.start_time ASC`,
      [auditoriumId, from, to]
    );

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ success: true, from, to, bookings: result.rows });
  } catch (error) {
    console.error('getPublicAvailability error:', error);
    return res.status(500).json({ success: false, message: 'Unable to load availability right now.' });
  }
};

module.exports = { getPublicAvailability };
