const pool = require('../config/db');
const { normalizeTime } = require('../utils/timeUtils');

/**
 * Service to check auditorium availability and time overlaps
 */
async function checkAvailability({ auditorium_id, auditorium_name, event_date, start_time, end_time, exclude_booking_id = null, dbExecutor = null, includeContact = false }) {
  const executor = dbExecutor || pool;
  const normStartTime = normalizeTime(start_time);
  const normEndTime = normalizeTime(end_time);

  // Determine auditorium ID
  let targetAuditoriumId = auditorium_id;
  let targetAuditoriumName = auditorium_name;

  if (!targetAuditoriumId && targetAuditoriumName) {
    const audRes = await executor.query(
      `SELECT id, name, capacity FROM auditoriums 
       WHERE (LOWER(name) = LOWER($1) 
          OR name ILIKE $2 
          OR name ILIKE $3) 
         AND is_active = TRUE
       ORDER BY (LOWER(name) = LOWER($1)) DESC, id ASC
       LIMIT 1`,
      [targetAuditoriumName.trim(), `%${targetAuditoriumName.trim()}%`, `${targetAuditoriumName.trim().split(' ')[0]}%`]
    );
    if (audRes.rows.length === 0) {
      return {
        available: false,
        message: `Auditorium '${targetAuditoriumName}' not found or inactive.`,
        auditorium: null,
      };
    }
    targetAuditoriumId = audRes.rows[0].id;
    targetAuditoriumName = audRes.rows[0].name;
  } else if (targetAuditoriumId) {
    const audRes = await executor.query(
      'SELECT id, name, capacity FROM auditoriums WHERE id = $1 AND is_active = TRUE',
      [targetAuditoriumId]
    );
    if (audRes.rows.length === 0) {
      return {
        available: false,
        message: 'Selected auditorium does not exist or is inactive.',
        auditorium: null,
      };
    }
    targetAuditoriumName = audRes.rows[0].name;
  }

  // Time overlap logic:
  // A clash exists if: (existing.start_time < new_end_time AND existing.end_time > new_start_time)
  // Active statuses: Block if status is CONFIRMED (🔴 Red) or any PENDING state (🟡 Yellow)
  let query = `
    SELECT 
      b.id, b.booking_ref, b.event_name, b.department, b.event_date,
      b.start_time, b.end_time, b.period_slot, b.booking_staff_name, b.booking_staff_phone,
      b.status, u.full_name as hod_name, a.name as auditorium_name
    FROM bookings b
    LEFT JOIN users u ON b.hod_id = u.id
    LEFT JOIN auditoriums a ON b.auditorium_id = a.id
    WHERE b.auditorium_id = $1
      AND b.event_date = $2
      AND b.status::text NOT IN ('CANCELLED', 'REJECTED', 'REJECTED_BY_DEAN', 'REJECTED_BY_PRINCIPAL', 'REJECTED_BY_HALL_ADMIN')
      AND (b.start_time < $4::time AND b.end_time > $3::time)
  `;

  const params = [targetAuditoriumId, event_date, normStartTime, normEndTime];

  if (exclude_booking_id) {
    query += ` AND b.id != $5`;
    params.push(exclude_booking_id);
  }

  const result = await executor.query(query, params);

  if (result.rows.length > 0) {
    const conflicts = result.rows.map(row => {
      const isConfirmed = row.status === 'CONFIRMED';
      let statusLabel = 'Confirmed / Booked';
      if (!isConfirmed) {
        if (row.status === 'PENDING_DEAN') statusLabel = 'Pending – Dean Approval';
        else if (row.status === 'PENDING_PRINCIPAL') statusLabel = 'Pending – Principal Approval';
        else if (row.status === 'PENDING_HALL_ADMIN' || row.status === 'PENDING_ADMIN') statusLabel = 'Pending – Hall Admin Approval';
        else statusLabel = 'Under Pending Approval';
      }

      return {
        booking_id: row.id,
        booking_ref: row.booking_ref,
        event_name: row.event_name,
        department: row.department,
        event_date: row.event_date,
        start_time: row.start_time,
        end_time: row.end_time,
        period_slot: row.period_slot,
        status: row.status,
        status_label: statusLabel,
        is_pending: !isConfirmed,
        is_confirmed: isConfirmed,
        ...(includeContact ? {
          hod_name: row.hod_name || 'HOD',
          booking_staff_name: row.booking_staff_name || 'N/A',
          booking_staff_phone: row.booking_staff_phone || 'N/A',
        } : {}),
        auditorium_name: row.auditorium_name || targetAuditoriumName
      };
    });

    const hasConfirmed = conflicts.some(c => c.is_confirmed);
    const mainConflict = conflicts[0];

    return {
      available: false,
      conflict_type: hasConfirmed ? 'CONFIRMED' : 'PENDING',
      message: hasConfirmed
        ? `Auditorium '${targetAuditoriumName}' is already BOOKED for event '${mainConflict.event_name}' on ${event_date} (${normStartTime} - ${normEndTime}).`
        : `Auditorium '${targetAuditoriumName}' has a PENDING APPROVAL request for event '${mainConflict.event_name}' on ${event_date} (${normStartTime} - ${normEndTime}).`,
      auditorium_id: targetAuditoriumId,
      auditorium_name: targetAuditoriumName,
      conflicts,
    };
  }

  return {
    available: true,
    message: `Auditorium '${targetAuditoriumName}' is available for the requested time.`,
    auditorium_id: targetAuditoriumId,
    auditorium_name: targetAuditoriumName,
  };
}

module.exports = {
  checkAvailability,
};
