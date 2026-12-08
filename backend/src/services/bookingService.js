const pool = require('../config/db');
const { formatDepartmentHodLabel } = require('../utils/hodLabel');

/**
 * Log action in booking history
 */
async function logHistory(executor, { booking_id, action_by, action_role, action_name, previous_status, new_status, comments_or_reason }) {
  const res = await executor.query(
    `INSERT INTO booking_history (booking_id, action_by, action_role, action_name, previous_status, new_status, comments_or_reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [booking_id, action_by, action_role, action_name, previous_status, new_status, comments_or_reason]
  );
  return res.rows[0]?.id || null;
}

/**
 * Fetch complete booking details including history and arrangement checklist
 */
async function getBookingDetailsWithHistory(bookingId) {
  const isNum = /^\d+$/.test(String(bookingId).trim());
  const selectQuery = `SELECT 
      b.*,
      a.name as auditorium_name, a.location as auditorium_location, a.capacity as auditorium_capacity,
      a.admin_name as auditorium_admin_name, a.admin_email as auditorium_admin_email,
      u_hod.full_name as hod_name, u_hod.email as hod_email, u_hod.phone_number as hod_phone,
      u_dean.full_name as dean_name, u_dean.email as dean_email,
      u_prin.full_name as principal_name, u_prin.email as principal_email,
      u_adm.full_name as confirmed_admin_name, u_adm.email as confirmed_admin_email
     FROM bookings b
     JOIN auditoriums a ON b.auditorium_id = a.id
     LEFT JOIN users u_hod ON b.hod_id = u_hod.id
     LEFT JOIN users u_dean ON b.dean_id = u_dean.id
     LEFT JOIN users u_prin ON b.principal_id = u_prin.id
     LEFT JOIN users u_adm ON b.admin_id = u_adm.id
     WHERE ${isNum ? 'b.id = $1' : 'b.booking_ref = $1'}`;

  const bookingRes = await pool.query(selectQuery, [isNum ? parseInt(bookingId, 10) : String(bookingId).trim()]);

  if (bookingRes.rows.length === 0) {
    return null;
  }

  const booking = bookingRes.rows[0];
  const realNumericId = booking.id;

  if (booking.poster_data) {
    if (!booking.poster_url || !booking.poster_url.startsWith('/api/bookings')) {
      booking.poster_url = `/api/bookings/${realNumericId}/poster`;
    }
    delete booking.poster_data;
  }

  booking.admin_name = booking.confirmed_admin_name || booking.auditorium_admin_name || 'Hall Administrator';
  booking.admin_email = booking.confirmed_admin_email || booking.auditorium_admin_email || null;

  // Fallback: If hod_email is missing or empty, lookup from departments table
  if (!booking.hod_email && booking.department) {
    try {
      const deptRes = await pool.query(
        'SELECT hod_name, hod_email FROM departments WHERE LOWER(name) = LOWER($1) OR LOWER(code) = LOWER($1) LIMIT 1',
        [booking.department]
      );
      if (deptRes.rows.length > 0 && deptRes.rows[0].hod_email) {
        booking.hod_email = deptRes.rows[0].hod_email;
        if (!booking.hod_name && deptRes.rows[0].hod_name) {
          booking.hod_name = deptRes.rows[0].hod_name;
        }
      }
    } catch (e) {
      // Ignore fallback query error
    }
  }

  // Fetch History
  const historyRes = await pool.query(
    `SELECT 
      bh.*, u.full_name as actor_name, u.email as actor_email
     FROM booking_history bh
     JOIN users u ON bh.action_by = u.id
     WHERE bh.booking_id = $1
     ORDER BY bh.created_at ASC`,
    [realNumericId]
  );

  // Fetch Arrangements
  const arrRes = await pool.query(
    `SELECT * FROM booking_arrangements WHERE booking_id = $1 ORDER BY id ASC`,
    [realNumericId]
  );

  booking.booking_history = historyRes.rows;
  booking.arrangements_checklist = arrRes.rows;

  return booking;
}

/**
 * Get email list for users by role (ordered by newest active user first)
 */
async function getEmailsByRole(role) {
  const res = await pool.query(`SELECT email FROM users WHERE role = $1 ORDER BY id DESC`, [role]);
  return res.rows.map(r => r.email);
}

/**
 * Get the currently active user profile by role
 */
async function getActiveUserByRole(role) {
  const res = await pool.query(
    `SELECT id, full_name, email, phone_number, department FROM users WHERE role = $1 ORDER BY id DESC LIMIT 1`,
    [role]
  );
  return res.rows.length > 0 ? res.rows[0] : null;
}

function sanitizeBooking(b) {
  if (!b) return b;
  const clone = { ...b };
  if (clone.department) {
    clone.hod_name = formatDepartmentHodLabel(clone.department);
  } else if (clone.hod_name) {
    clone.hod_name = formatDepartmentHodLabel(clone.hod_name);
  }
  if (clone.poster_data) {
    if (!clone.poster_url || !clone.poster_url.startsWith('/api/bookings')) {
      clone.poster_url = `/api/bookings/${clone.id}/poster`;
    }
  }
  // Signed letters are private: never ship the file bytes in list/detail payloads, only a flag + URL
  clone.has_letter = Boolean(clone.has_letter || clone.letter_mimetype || (clone.letter_data && clone.letter_data.length));
  delete clone.poster_data;
  delete clone.poster_mimetype;
  delete clone.letter_data;
  return clone;
}

function sanitizeBookings(list) {
  if (!Array.isArray(list)) return [];
  return list.map(sanitizeBooking);
}

function parseJsonArray(val) {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function sanitizeTechniciansList(val, includeContact = false) {
  const arr = parseJsonArray(val);
  return arr.map((t) => {
    if (!t || typeof t !== 'object') return t;
    const item = {
      id: t.id,
      name: t.name,
    };
    if (t.role) item.role = t.role;
    if (t.department) item.department = t.department;
    if (includeContact && t.phone) item.phone = t.phone;
    return item;
  });
}

function sanitizeBookingHistory(historyList) {
  if (!Array.isArray(historyList)) return [];
  return historyList.map((entry) => {
    if (!entry || typeof entry !== 'object') return entry;
    const { actor_email, ...safeEntry } = entry;
    return safeEntry;
  });
}

function buildSafeBaseBooking(raw) {
  const b = sanitizeBooking(raw);
  if (!b) return b;
  return {
    id: b.id,
    booking_ref: b.booking_ref,
    auditorium_id: b.auditorium_id,
    auditorium_name: b.auditorium_name,
    auditorium_location: b.auditorium_location,
    auditorium_capacity: b.auditorium_capacity,
    event_name: b.event_name,
    event_purpose: b.event_purpose,
    event_description: b.event_description,
    department: b.department,
    event_date: b.event_date,
    end_date: b.end_date,
    start_time: b.start_time,
    end_time: b.end_time,
    duration_hours: b.duration_hours,
    period_slot: b.period_slot,
    participant_count: b.participant_count,
    status: b.status,
    hod_id: b.hod_id,
    hod_name: b.hod_name,
    booking_staff_name: b.booking_staff_name,
    principal_id: b.principal_id,
    principal_name: b.principal_name,
    principal_action_at: b.principal_action_at,
    dean_id: b.dean_id,
    dean_name: b.dean_name,
    dean_action_at: b.dean_action_at,
    admin_id: b.admin_id,
    admin_name: b.admin_name,
    admin_action_at: b.admin_action_at,
    arrangements_checked: b.arrangements_checked,
    arrangements_checked_at: b.arrangements_checked_at,
    poster_url: b.poster_url || null,
    has_poster: Boolean(b.poster_url),
    has_letter: Boolean(b.has_letter),
    letter_filename: b.has_letter ? (b.letter_filename || null) : null,
    letter_url: b.has_letter ? `/api/bookings/${b.id}/letter` : null,
    created_at: b.created_at,
    updated_at: b.updated_at,
  };
}

/**
 * Minimal public confirmed schedule projection (no PII, no emails, no phones, no posters, no internal remarks)
 */
function sanitizePublicSchedule(b) {
  if (!b) return b;
  return {
    id: b.id,
    booking_ref: b.booking_ref,
    auditorium_id: b.auditorium_id,
    auditorium_name: b.auditorium_name,
    auditorium_location: b.auditorium_location,
    auditorium_capacity: b.auditorium_capacity,
    event_name: b.event_name,
    department: b.department,
    event_date: b.event_date,
    end_date: b.end_date,
    start_time: b.start_time,
    end_time: b.end_time,
    duration_hours: b.duration_hours,
    period_slot: b.period_slot,
    status: b.status,
  };
}

function sanitizePublicSchedules(list) {
  if (!Array.isArray(list)) return [];
  return list.map(sanitizePublicSchedule);
}

/**
 * Principal projection: review/sanction details without private phones/emails or technician contact info
 */
function sanitizeBookingForPrincipal(b) {
  const base = buildSafeBaseBooking(b);
  if (!base) return base;
  return {
    ...base,
    booking_staff_phone: b.booking_staff_phone || null,
    rejection_reason: b.rejection_reason || null,
    principal_remarks: b.principal_remarks || null,
    dean_remarks: b.dean_remarks || null,
    admin_remarks: b.admin_remarks || null,
    required_arrangements: b.required_arrangements,
    arrangements: b.arrangements,
    additional_requirements: b.additional_requirements || '',
    ...(Array.isArray(b.booking_history) ? { booking_history: sanitizeBookingHistory(b.booking_history) } : {}),
  };
}

function sanitizeBookingsForPrincipal(list) {
  if (!Array.isArray(list)) return [];
  return list.map(sanitizeBookingForPrincipal);
}

/**
 * Dean projection: academic/schedule verification without private phones/emails or technician contact info
 */
function sanitizeBookingForDean(b) {
  return sanitizeBookingForPrincipal(b);
}

function sanitizeBookingsForDean(list) {
  if (!Array.isArray(list)) return [];
  return list.map(sanitizeBookingForDean);
}

/**
 * Hall Admin projection: operational readiness, staff/HOD operational contact & technician allocation,
 * while stripping unrelated authority personal emails (principal_email, dean_email, admin_email) and poster_data.
 */
function sanitizeBookingForAdmin(b) {
  const base = buildSafeBaseBooking(b);
  if (!base) return base;
  return {
    ...base,
    hod_email: b.hod_email || null,
    hod_phone: b.hod_phone || null,
    booking_staff_phone: b.booking_staff_phone || null,
    rejection_reason: b.rejection_reason || null,
    principal_remarks: b.principal_remarks || null,
    dean_remarks: b.dean_remarks || null,
    admin_remarks: b.admin_remarks || null,
    required_arrangements: b.required_arrangements,
    arrangements: b.arrangements,
    additional_requirements: b.additional_requirements || '',
    allocated_technicians: sanitizeTechniciansList(b.allocated_technicians, true),
    allocated_worker_name: b.allocated_worker_name || null,
    allocated_worker_phone: b.allocated_worker_phone || null,
    ...(Array.isArray(b.booking_history) ? { booking_history: sanitizeBookingHistory(b.booking_history) } : {}),
    ...(Array.isArray(b.arrangements_checklist) ? { arrangements_checklist: b.arrangements_checklist } : {}),
  };
}

function sanitizeBookingsForAdmin(list) {
  if (!Array.isArray(list)) return [];
  return list.map(sanitizeBookingForAdmin);
}

/**
 * HOD own booking projection: own department details, approval timeline, remarks & confirmed tech duty info;
 * strips unrelated approver personal emails and poster_data.
 */
function sanitizeBookingForHod(b) {
  const base = buildSafeBaseBooking(b);
  if (!base) return base;
  const isConfirmed = String(b.status || '').toUpperCase() === 'CONFIRMED';
  return {
    ...base,
    hod_email: b.hod_email || null,
    hod_phone: b.hod_phone || null,
    booking_staff_phone: b.booking_staff_phone || null,
    rejection_reason: b.rejection_reason || null,
    principal_remarks: b.principal_remarks || null,
    dean_remarks: b.dean_remarks || null,
    admin_remarks: b.admin_remarks || null,
    required_arrangements: b.required_arrangements,
    arrangements: b.arrangements,
    additional_requirements: b.additional_requirements || '',
    allocated_technicians: isConfirmed ? sanitizeTechniciansList(b.allocated_technicians, true) : [],
    allocated_worker_name: isConfirmed ? (b.allocated_worker_name || null) : null,
    allocated_worker_phone: isConfirmed ? (b.allocated_worker_phone || null) : null,
    ...(Array.isArray(b.booking_history) ? { booking_history: sanitizeBookingHistory(b.booking_history) } : {}),
    ...(Array.isArray(b.arrangements_checklist) ? { arrangements_checklist: b.arrangements_checklist } : {}),
  };
}

function sanitizeBookingsForHod(list) {
  if (!Array.isArray(list)) return [];
  return list.map(sanitizeBookingForHod);
}

/**
 * Overall Booking Registry projection:
 * - ADMIN / AUDITORIUM HEAD: Hall Admin operational view (no authority emails)
 * - HOD (own department/booking): HOD own booking view
 * - HOD (other department): Strictly non-private campus registry view (no emails, no phones, no internal remarks, no tech contacts)
 */
function sanitizeOverallBookingForUser(b, user = {}) {
  const role = String(user?.role || '').toUpperCase();
  if (role === 'ADMIN' || role === 'AUDITORIUM HEAD') {
    return sanitizeBookingForAdmin(b);
  }
  if (role === 'PRINCIPAL' || role === 'MANAGEMENT' || role === 'DEAN') {
    return sanitizeBookingForPrincipal(b);
  }
  const sameUser = b.hod_id && user?.userId && Number(b.hod_id) === Number(user.userId);
  const sameDept =
    b.department &&
    user?.department &&
    String(b.department).toLowerCase().trim() === String(user.department).toLowerCase().trim();

  if (role === 'HOD' && (sameUser || sameDept)) {
    return sanitizeBookingForHod(b);
  }
  return buildSafeBaseBooking(b);
}

function sanitizeOverallBookingsForUser(list, user = {}) {
  if (!Array.isArray(list)) return [];
  return list.map((b) => sanitizeOverallBookingForUser(b, user));
}

module.exports = {
  logHistory,
  getBookingDetailsWithHistory,
  getEmailsByRole,
  getActiveUserByRole,
  sanitizeBooking,
  sanitizeBookings,
  sanitizePublicSchedule,
  sanitizePublicSchedules,
  sanitizeBookingForPrincipal,
  sanitizeBookingsForPrincipal,
  sanitizeBookingForDean,
  sanitizeBookingsForDean,
  sanitizeBookingForAdmin,
  sanitizeBookingsForAdmin,
  sanitizeBookingForHod,
  sanitizeBookingsForHod,
  sanitizeOverallBookingForUser,
  sanitizeOverallBookingsForUser,
};
