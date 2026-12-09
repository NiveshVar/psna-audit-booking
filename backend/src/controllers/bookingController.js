const path = require('path');
const fs = require('fs');
const pool = require('../config/db');
const { checkAvailability } = require('../services/availabilityService');
const {
  logHistory,
  getBookingDetailsWithHistory,
  getEmailsByRole,
  getActiveUserByRole,
  sanitizeBookingForHod,
  sanitizeBookingsForHod,
  sanitizeBookingForPrincipal,
  sanitizeBookingForDean,
  sanitizeBookingForAdmin,
  sanitizeOverallBookingsForUser,
} = require('../services/bookingService');
const { notifyDeanNewBookingRequest, notifyBookingCancelled } = require('../services/emailService');
const { emitBookingWorkflowNotificationsInTx } = require('../services/notificationService');
const { flushOutboxAfterCommit } = require('../services/pushService');
const { normalizeTime, calculateDurationHours, generateBookingRef } = require('../utils/timeUtils');
const { formatDepartmentHodLabel } = require('../utils/hodLabel');
const { validateBookingSubmission } = require('../utils/validators');

/**
 * Label used as the "department" of a booking: the department for department accounts,
 * otherwise the office making the booking.
 */
function resolveRequesterDepartment(user) {
  const role = String(user?.role || '').toUpperCase();
  if (role === 'PRINCIPAL') return 'Principal';
  if (role === 'MANAGEMENT') return 'Management';
  return user?.department || 'General';
}

const isDepartmentMatch = (a, b) =>
  Boolean(a && b && String(a).toLowerCase().trim() === String(b).toLowerCase().trim());

/**
 * Endpoint to check auditorium availability
 */
const checkAvailabilityEndpoint = async (req, res) => {
  try {
    const { auditorium_id, auditorium_name, event_date, start_time, end_time } = req.body;

    if (!event_date || !start_time || !end_time || (!auditorium_id && !auditorium_name)) {
      return res.status(400).json({
        available: false,
        message: 'Missing required parameters: auditorium_id/name, event_date, start_time, end_time.',
      });
    }

    const result = await checkAvailability({
      auditorium_id,
      auditorium_name,
      event_date,
      start_time,
      end_time,
    });

    return res.status(200).json(result);
  } catch (error) {
    console.error('checkAvailabilityEndpoint error:', error);
    return res.status(500).json({
      available: false,
      message: 'Internal server error checking availability.',
    });
  }
};

/**
 * HOD Submits new booking request
 */
const createBookingRequest = async (req, res) => {
  const client = await pool.connect();
  try {
    const bodyData = req.body;
    const requesterRole = String(req.user.role || '').toUpperCase();
    const posterFile = req.files?.poster?.[0] || req.file || null;
    const letterFile = req.files?.letter?.[0] || null;

    // Departments must attach the Principal-signed letter; Principal and Management may skip it.
    if (requesterRole === 'HOD' && !(letterFile && letterFile.buffer && letterFile.buffer.length > 0)) {
      return res.status(400).json({
        success: false,
        message: 'The signed permission letter is required. Upload it as a PDF, JPG or PNG (max 5 MB).',
      });
    }

    // The organising department always comes from the signed-in account, never from the form.
    bodyData.department = resolveRequesterDepartment(req.user);

    // Validate inputs
    const validation = validateBookingSubmission(bodyData, { requireStaff: requesterRole === 'HOD' });
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed.',
        errors: validation.errors,
      });
    }

    const {
      auditorium_id,
      auditorium_name,
      event_name,
      event_purpose,
      event_description,
      department,
      event_date,
      start_time,
      end_time,
      period_slot,
      participant_count,
      required_arrangements,
      additional_requirements,
    } = bodyData;

    // Normalize times
    const normStartTime = normalizeTime(start_time);
    const normEndTime = normalizeTime(end_time);
    const duration_hours = calculateDurationHours(normStartTime, normEndTime);

    if (duration_hours <= 0) {
      return res.status(400).json({
        success: false,
        message: 'End time must be after start time.',
      });
    }

    // Begin Transaction for atomic concurrency control & double booking prevention
    await client.query('BEGIN');

    // Lock target auditorium row if auditorium_id is provided
    if (auditorium_id) {
      const lockAud = await client.query('SELECT id FROM auditoriums WHERE id = $1 FOR UPDATE', [auditorium_id]);
      if (lockAud.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Selected auditorium does not exist.' });
      }
    }

    // Availability & Collision Check inside transaction
    const availabilityResult = await checkAvailability({
      auditorium_id,
      auditorium_name,
      event_date,
      start_time: normStartTime,
      end_time: normEndTime,
      dbExecutor: client,
    });

    if (!availabilityResult.available) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        message: availabilityResult.message,
        conflicts: availabilityResult.conflicts || [],
      });
    }

    const targetAuditoriumId = availabilityResult.auditorium_id;

    // Lock row by ID if resolved by name
    await client.query('SELECT id, name, capacity FROM auditoriums WHERE id = $1 FOR UPDATE', [targetAuditoriumId]);

    // Check Auditorium Capacity
    const audRes = await client.query('SELECT name, capacity FROM auditoriums WHERE id = $1', [targetAuditoriumId]);
    if (audRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Auditorium not found.' });
    }

    const capacity = audRes.rows[0].capacity;
    const resolvedAuditoriumName = audRes.rows[0].name;
    // Participant count is optional (halls are chosen by capacity); checked only when one is given
    const parsedCount = parseInt(participant_count, 10);
    const count = Number.isInteger(parsedCount) && parsedCount > 0 ? parsedCount : null;

    if (count !== null && count > capacity) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: `Participant count (${count}) exceeds auditorium capacity (${capacity}).`,
      });
    }

    // Optional poster (BYTEA)
    let posterData = null;
    let posterMimeType = null;
    if (posterFile && posterFile.buffer && posterFile.buffer.length > 0) {
      posterData = posterFile.buffer;
      posterMimeType = posterFile.mimetype || 'image/jpeg';
    } else if (bodyData.poster_base64) {
      const matches = bodyData.poster_base64.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (matches && matches.length === 3) {
        posterMimeType = matches[1];
        posterData = Buffer.from(matches[2], 'base64');
      }
    }

    // Signed letter (BYTEA), required for departments (checked above)
    const letterData = letterFile && letterFile.buffer && letterFile.buffer.length > 0 ? letterFile.buffer : null;
    const letterMimeType = letterData ? letterFile.mimetype : null;
    const letterFilename = letterData ? String(letterFile.originalname || 'letter').slice(0, 200) : null;

    // Process required arrangements
    let arrangementsArray = [];
    if (typeof required_arrangements === 'string') {
      try {
        arrangementsArray = JSON.parse(required_arrangements);
      } catch (e) {
        arrangementsArray = required_arrangements.split(',').map(s => s.trim());
      }
    } else if (Array.isArray(required_arrangements)) {
      arrangementsArray = required_arrangements;
    }

    const bookingRef = generateBookingRef(event_date);
    const hodId = req.user.userId;
    const booking_staff_name = (bodyData.booking_staff_name || bodyData.staff_name || '').trim() ||
      (requesterRole === 'HOD' ? '' : (req.user.full_name || resolveRequesterDepartment(req.user)));
    const booking_staff_phone = (bodyData.booking_staff_phone || bodyData.staff_phone || '').trim();


    // Insert booking with poster_data (BYTEA) and poster_mimetype using parameterized query
    const insertQuery = `
      INSERT INTO bookings (
        booking_ref, auditorium_id, hod_id, event_name, event_purpose, event_description,
        department, event_date, start_time, end_time, duration_hours, period_slot,
        participant_count, poster_url, poster_data, poster_mimetype, required_arrangements, additional_requirements, status,
        booking_staff_name, booking_staff_phone, letter_data, letter_mimetype, letter_filename
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, 'PENDING_DEAN', $19, $20, $21, $22, $23)
      RETURNING *;
    `;

    const insertParams = [
      bookingRef,
      targetAuditoriumId,
      hodId,
      event_name.trim(),
      event_purpose.trim(),
      event_description || '',
      department,
      event_date,
      normStartTime,
      normEndTime,
      duration_hours,
      period_slot,
      count,
      null,
      posterData,
      posterMimeType,
      JSON.stringify(arrangementsArray),
      additional_requirements || '',
      booking_staff_name,
      booking_staff_phone,
      letterData,
      letterMimeType,
      letterFilename,
    ];

    const bookingRes = await client.query(insertQuery, insertParams);
    const newBooking = bookingRes.rows[0];

    // Point poster_url at the ID-based endpoint only when a poster was uploaded
    if (posterData) {
      const finalPosterUrl = `/api/bookings/${newBooking.id}/poster`;
      await client.query('UPDATE bookings SET poster_url = $1 WHERE id = $2', [finalPosterUrl, newBooking.id]);
      newBooking.poster_url = finalPosterUrl;
    }
    newBooking.has_letter = Boolean(letterData);
    delete newBooking.poster_data;
    delete newBooking.letter_data;

    // Populate default arrangement checklist items
    for (const item of arrangementsArray) {
      await client.query(
        `INSERT INTO booking_arrangements (booking_id, arrangement_item, is_checked) VALUES ($1, $2, FALSE)`,
        [newBooking.id, item]
      );
    }

    // Log in booking history
    const historyId = await logHistory(client, {
      booking_id: newBooking.id,
      action_by: hodId,
      action_role: req.user.role,
      action_name: 'CREATED_REQUEST',
      previous_status: null,
      new_status: 'PENDING_DEAN',
      comments_or_reason: `${department} submitted a booking request.`,
    });

    const outboxIds = await emitBookingWorkflowNotificationsInTx(client, {
      booking: newBooking,
      eventType: 'BOOKING_SUBMITTED',
      historyId,
      auditoriumName: resolvedAuditoriumName,
    });

    await client.query('COMMIT');
    flushOutboxAfterCommit(outboxIds);

    // Email the Dean (non-blocking)
    getActiveUserByRole('DEAN')
      .then((dean) => {
        if (!dean?.email) {
          console.warn('⚠️ [New Booking Email] No Dean account found to notify.');
          return null;
        }
        return notifyDeanNewBookingRequest({ ...newBooking, auditorium_name: resolvedAuditoriumName }, dean.email);
      })
      .catch((e) => console.error('❌ [New Booking Email] Dean notification error:', e.message));

    return res.status(201).json({
      success: true,
      message: 'Booking request submitted to the Dean for approval.',
      booking: sanitizeBookingForHod({ ...newBooking, auditorium_name: resolvedAuditoriumName }),
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('createBookingRequest error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error creating booking request.',
    });
  } finally {
    client.release();
  }
};

/**
 * Get My Requests (HOD)
 */
const getMyBookings = async (req, res) => {
  try {
    const hodId = req.user.userId;
    const userDept = req.user.department;
    const result = await pool.query(
      `SELECT 
        b.*, 
        a.name as auditorium_name, a.location as auditorium_location, a.capacity as auditorium_capacity,
        u_hod.full_name as hod_name, u_hod.email as hod_email, u_hod.phone_number as hod_phone,
        u_dean.full_name as dean_name,
        u_prin.full_name as principal_name,
        u_adm.full_name as admin_name
       FROM bookings b
       JOIN auditoriums a ON b.auditorium_id = a.id
       JOIN users u_hod ON b.hod_id = u_hod.id
       LEFT JOIN users u_dean ON b.dean_id = u_dean.id
       LEFT JOIN users u_prin ON b.principal_id = u_prin.id
       LEFT JOIN users u_adm ON b.admin_id = u_adm.id
       WHERE b.hod_id = $1 OR ($3::boolean AND b.department IS NOT NULL AND LOWER(b.department) = LOWER($2))
       ORDER BY b.created_at DESC`,
      [hodId, userDept || '', String(req.user.role).toUpperCase() === 'HOD']
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      bookings: sanitizeBookingsForHod(result.rows),
    });
  } catch (error) {
    console.error('getMyBookings error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error fetching your bookings.',
    });
  }
};

/**
 * Get single booking details by ID
 */
const getBookingById = async (req, res) => {
  try {
    const { id } = req.params;
    const booking = await getBookingDetailsWithHistory(id);

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: 'Booking not found.',
      });
    }

    const viewerRole = String(req.user.role || '').toUpperCase();
    let projectedBooking = null;

    if (viewerRole === 'HOD') {
      const sameUser = booking.hod_id === req.user.userId;
      const sameDept =
        booking.department &&
        req.user.department &&
        String(booking.department).toLowerCase().trim() === String(req.user.department).toLowerCase().trim();
      if (!sameUser && !sameDept) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden. You can only view your own department booking requests.',
        });
      }
      projectedBooking = sanitizeBookingForHod(booking);
    } else if (viewerRole === 'PRINCIPAL' || viewerRole === 'MANAGEMENT') {
      projectedBooking = sanitizeBookingForPrincipal(booking);
    } else if (viewerRole === 'DEAN') {
      projectedBooking = sanitizeBookingForDean(booking);
    } else if (viewerRole === 'ADMIN' || viewerRole === 'AUDITORIUM HEAD') {
      projectedBooking = sanitizeBookingForAdmin(booking);
    } else {
      return res.status(403).json({
        success: false,
        message: 'Forbidden. Your role does not have permission to view detailed booking records.',
      });
    }

    return res.status(200).json({
      success: true,
      booking: projectedBooking,
    });
  } catch (error) {
    console.error('getBookingById error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error fetching booking details.',
    });
  }
};

/**
 * Cancel booking request (HOD)
 */
const cancelBooking = async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const hodId = req.user.userId;
    const userRole = req.user.role;
    const userDept = req.user.department;

    const isNum = /^\d+$/.test(String(id).trim());
    const bookingRes = isNum
      ? await client.query('SELECT * FROM bookings WHERE id = $1', [parseInt(id, 10)])
      : await client.query('SELECT * FROM bookings WHERE booking_ref = $1', [String(id).trim()]);

    if (bookingRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    const booking = bookingRes.rows[0];

    // Only the requester (or its department) may withdraw, and only while it awaits the Dean.
    const isOwner = booking.hod_id === hodId;
    const isOwnDept = userRole === 'HOD' && isDepartmentMatch(booking.department, userDept);
    if (!isOwner && !isOwnDept) {
      return res.status(403).json({ success: false, message: 'You can only withdraw your own booking requests.' });
    }

    if (!['PENDING_DEAN', 'PENDING_PRINCIPAL', 'APPROVED_BY_PRINCIPAL'].includes(booking.status)) {
      return res.status(400).json({
        success: false,
        message: 'Only requests that are still awaiting the Dean can be withdrawn.',
      });
    }

    await client.query('BEGIN');

    await client.query('UPDATE bookings SET status = $1, updated_at = NOW() WHERE id = $2', ['CANCELLED', booking.id]);

    const historyId = await logHistory(client, {
      booking_id: booking.id,
      action_by: req.user.userId,
      action_role: req.user.role,
      action_name: 'CANCELLED_REQUEST',
      previous_status: booking.status,
      new_status: 'CANCELLED',
      comments_or_reason: req.body.reason || 'Withdrawn by requester.',
    });

    const outboxIds = await emitBookingWorkflowNotificationsInTx(client, {
      booking: { ...booking, status: 'CANCELLED' },
      eventType: 'BOOKING_CANCELLED_BY_HOD',
      historyId,
      previousStatus: booking.status,
      reason: req.body.reason || 'Withdrawn by requester.',
    });

    await client.query('COMMIT');
    flushOutboxAfterCommit(outboxIds);

    return res.status(200).json({
      success: true,
      message: 'Booking request withdrawn.',
      status: 'CANCELLED',
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('cancelBooking error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error cancelling booking.',
    });
  } finally {
    client.release();
  }
};

/**
 * Get Overall Bookings across all departments (Read-Only for HOD)
 */
const getOverallBookings = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT 
        b.*, 
        a.name as auditorium_name, a.location as auditorium_location, a.capacity as auditorium_capacity,
        u_hod.full_name as hod_name, u_hod.email as hod_email, u_hod.phone_number as hod_phone,
        u_dean.full_name as dean_name,
        u_prin.full_name as principal_name,
        u_adm.full_name as admin_name
       FROM bookings b
       JOIN auditoriums a ON b.auditorium_id = a.id
       JOIN users u_hod ON b.hod_id = u_hod.id
       LEFT JOIN users u_dean ON b.dean_id = u_dean.id
       LEFT JOIN users u_prin ON b.principal_id = u_prin.id
       LEFT JOIN users u_adm ON b.admin_id = u_adm.id
       ORDER BY b.event_date ASC, b.start_time ASC`
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      bookings: sanitizeOverallBookingsForUser(result.rows, req.user),
    });
  } catch (error) {
    console.error('getOverallBookings error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error fetching overall bookings.',
    });
  }
};

/**
 * Stream/Serve stored BYTEA poster image from PostgreSQL
 */
const getBookingPoster = async (req, res) => {
  try {
    const { id } = req.params;
    const isNum = /^\d+$/.test(String(id).trim());
    const query = isNum
      ? 'SELECT id, booking_ref, poster_data, poster_mimetype, poster_url FROM bookings WHERE id = $1'
      : 'SELECT id, booking_ref, poster_data, poster_mimetype, poster_url FROM bookings WHERE booking_ref = $1';

    const result = await pool.query(query, [isNum ? parseInt(id, 10) : String(id).trim()]);

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    const booking = result.rows[0];

    if (booking.poster_data && Buffer.isBuffer(booking.poster_data)) {
      res.setHeader('Content-Type', booking.poster_mimetype || 'image/jpeg');
      res.setHeader('Content-Length', booking.poster_data.length);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.end(booking.poster_data);
    }

    // Fallback: If legacy disk file exists
    if (booking.poster_url && booking.poster_url.startsWith('/uploads/')) {
      const diskPath = path.join(__dirname, '../../uploads', path.basename(booking.poster_url));
      if (fs.existsSync(diskPath)) {
        return res.sendFile(diskPath);
      }
    }

    return res.status(404).json({ success: false, message: 'Poster image not found for this booking.' });
  } catch (error) {
    console.error('getBookingPoster error:', error.message);
    return res.status(500).json({ success: false, message: 'Error retrieving poster image.' });
  }
};

/**
 * Serve the signed letter of a booking. Private: Dean, Hall Admin, Principal, Management,
 * and the requester (or its department) only.
 */
const getBookingLetter = async (req, res) => {
  try {
    const { id } = req.params;
    const isNum = /^\d+$/.test(String(id).trim());
    const result = await pool.query(
      `SELECT id, hod_id, department, letter_data, letter_mimetype, letter_filename FROM bookings WHERE ${isNum ? 'id' : 'booking_ref'} = $1`,
      [isNum ? parseInt(id, 10) : String(id).trim()]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }
    const booking = result.rows[0];
    const role = String(req.user.role || '').toUpperCase();
    const privileged = ['DEAN', 'ADMIN', 'PRINCIPAL', 'MANAGEMENT'].includes(role);
    const isOwner = booking.hod_id === req.user.userId ||
      (role === 'HOD' && isDepartmentMatch(booking.department, req.user.department));
    if (!privileged && !isOwner) {
      return res.status(403).json({ success: false, message: 'You do not have access to this letter.' });
    }
    if (!booking.letter_data || !Buffer.isBuffer(booking.letter_data)) {
      return res.status(404).json({ success: false, message: 'No letter was attached to this booking.' });
    }
    const safeName = String(booking.letter_filename || 'letter').replace(/[^\w.\- ]+/g, '_');
    res.setHeader('Content-Type', booking.letter_mimetype || 'application/octet-stream');
    res.setHeader('Content-Length', booking.letter_data.length);
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.end(booking.letter_data);
  } catch (error) {
    console.error('getBookingLetter error:', error.message);
    return res.status(500).json({ success: false, message: 'Error retrieving letter.' });
  }
};

module.exports = {
  getBookingLetter,
  checkAvailabilityEndpoint,
  createBookingRequest,
  getMyBookings,
  getOverallBookings,
  getBookingById,
  cancelBooking,
  getBookingPoster,
};

