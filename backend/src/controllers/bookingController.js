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
const { notifyPrincipalNewBooking, notifyBookingCancelled } = require('../services/emailService');
const { emitBookingWorkflowNotificationsInTx } = require('../services/notificationService');
const { flushOutboxAfterCommit } = require('../services/pushService');
const { normalizeTime, calculateDurationHours, generateBookingRef } = require('../utils/timeUtils');
const { formatDepartmentHodLabel } = require('../utils/hodLabel');
const { validateBookingSubmission } = require('../utils/validators');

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

    // Reject booking request if no poster file/buffer is provided
    const posterProvided = (req.file && req.file.buffer && req.file.buffer.length > 0) ||
      (bodyData.poster_base64 && String(bodyData.poster_base64).trim().length > 0) ||
      (bodyData.poster_url && String(bodyData.poster_url).trim().length > 0);

    if (!posterProvided) {
      return res.status(400).json({
        success: false,
        message: 'Event poster is required. Please upload a valid image (JPG, JPEG, PNG, max 5MB).',
      });
    }

    // Validate inputs
    const validation = validateBookingSubmission(bodyData);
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
    const count = parseInt(participant_count, 10);

    if (count > capacity) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: `Participant count (${count}) exceeds auditorium capacity (${capacity}).`,
      });
    }

    // Process poster binary data (BYTEA)
    let posterData = null;
    let posterMimeType = 'image/jpeg';

    if (req.file && req.file.buffer && req.file.buffer.length > 0) {
      posterData = req.file.buffer;
      posterMimeType = req.file.mimetype || 'image/jpeg';
    } else if (bodyData.poster_base64) {
      const matches = bodyData.poster_base64.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (matches && matches.length === 3) {
        posterMimeType = matches[1];
        posterData = Buffer.from(matches[2], 'base64');
      } else {
        posterData = Buffer.from(bodyData.poster_base64, 'base64');
      }
    } else if (bodyData.poster_url && bodyData.poster_url.startsWith('/uploads/')) {
      const diskPath = path.join(__dirname, '../../uploads', path.basename(bodyData.poster_url));
      if (fs.existsSync(diskPath)) {
        posterData = fs.readFileSync(diskPath);
        const ext = path.extname(diskPath).toLowerCase();
        posterMimeType = ext === '.png' ? 'image/png' : (ext === '.webp' ? 'image/webp' : 'image/jpeg');
      }
    }

    if (!posterData || posterData.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: 'Event poster is required. Please upload a valid image file (JPG, JPEG, PNG, max 5MB).',
      });
    }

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
    const booking_staff_name = (bodyData.booking_staff_name || bodyData.staff_name || '').trim();
    const booking_staff_phone = (bodyData.booking_staff_phone || bodyData.staff_phone || '').trim();

    // Default poster retrieval endpoint
    const initialPosterUrl = `/api/bookings/ref/${bookingRef}/poster`;

    // Insert booking with poster_data (BYTEA) and poster_mimetype using parameterized query
    const insertQuery = `
      INSERT INTO bookings (
        booking_ref, auditorium_id, hod_id, event_name, event_purpose, event_description,
        department, event_date, start_time, end_time, duration_hours, period_slot,
        participant_count, poster_url, poster_data, poster_mimetype, required_arrangements, additional_requirements, status,
        booking_staff_name, booking_staff_phone
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, 'PENDING_PRINCIPAL', $19, $20)
      RETURNING *;
    `;

    const insertParams = [
      bookingRef,
      targetAuditoriumId,
      hodId,
      event_name.trim(),
      event_purpose.trim(),
      event_description || '',
      department || req.user.department || 'General',
      event_date,
      normStartTime,
      normEndTime,
      duration_hours,
      period_slot,
      count,
      initialPosterUrl,
      posterData,
      posterMimeType,
      JSON.stringify(arrangementsArray),
      additional_requirements || '',
      booking_staff_name,
      booking_staff_phone,
    ];

    const bookingRes = await client.query(insertQuery, insertParams);
    const newBooking = bookingRes.rows[0];

    // Ensure poster_url points to ID-based endpoint
    const finalPosterUrl = `/api/bookings/${newBooking.id}/poster`;
    await client.query('UPDATE bookings SET poster_url = $1 WHERE id = $2', [finalPosterUrl, newBooking.id]);
    newBooking.poster_url = finalPosterUrl;
    delete newBooking.poster_data;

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
      new_status: 'PENDING_PRINCIPAL',
      comments_or_reason: 'HOD created booking request.',
    });

    const outboxIds = await emitBookingWorkflowNotificationsInTx(client, {
      booking: newBooking,
      eventType: 'BOOKING_SUBMITTED',
      historyId,
      auditoriumName: resolvedAuditoriumName,
    });

    await client.query('COMMIT');
    flushOutboxAfterCommit(outboxIds);

    // Send Email to Principal asynchronously
    const activePrincipal = await getActiveUserByRole('PRINCIPAL');
    const principalEmail = activePrincipal?.email || (await getEmailsByRole('PRINCIPAL'))[0];
    const notificationPayload = {
      ...newBooking,
      auditorium_name: resolvedAuditoriumName,
      hod_name: formatDepartmentHodLabel(newBooking.department || req.user.department),
    };

    if (principalEmail) {
      notifyPrincipalNewBooking(notificationPayload, principalEmail)
        .then(emailRes => {
          if (emailRes && emailRes.success) {
            console.log(`✅ [New Booking Email] Principal notified at ${principalEmail} (Message ID: ${emailRes.messageId})`);
          } else if (emailRes && !emailRes.success) {
            console.error(`❌ [New Booking Email] Failed to notify Principal at ${principalEmail}: ${emailRes.error}`);
          }
        })
        .catch(e => console.error('❌ [New Booking Email] Principal notification exception:', e.message));
    } else {
      console.warn('⚠️ [New Booking Email] No active Principal email found in database to notify.');
    }

    return res.status(201).json({
      success: true,
      message: 'Booking request created successfully and submitted to Principal for review.',
      booking: sanitizeBookingForHod(newBooking),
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
       WHERE b.hod_id = $1 OR (b.department IS NOT NULL AND LOWER(b.department) = LOWER($2))
       ORDER BY b.created_at DESC`,
      [hodId, userDept || '']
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
    } else if (viewerRole === 'PRINCIPAL') {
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

    // Ownership & Role Enforcement:
    // Only HOD role (who owns the booking/department) or Admin is allowed to cancel.
    if (userRole !== 'HOD' && userRole !== 'ADMIN') {
      return res.status(403).json({ success: false, message: 'Forbidden. Only the HOD who submitted this booking is allowed to cancel it.' });
    }

    if (userRole === 'HOD') {
      const isOwnerUser = booking.hod_id === hodId;
      const isOwnerDept = booking.department && userDept && String(booking.department).toLowerCase().trim() === String(userDept).toLowerCase().trim();
      if (!isOwnerUser && !isOwnerDept) {
        return res.status(403).json({ success: false, message: 'Forbidden. You are not authorized to cancel a booking from another department.' });
      }
    }

    if (['CONFIRMED', 'CANCELLED', 'REJECTED_BY_DEAN', 'REJECTED_BY_PRINCIPAL', 'REJECTED'].includes(booking.status)) {
      return res.status(400).json({
        success: false,
        message: `Booking cannot be cancelled in its current state (${booking.status}).`,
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
      comments_or_reason: req.body.reason || 'Cancelled by HOD.',
    });

    const outboxIds = await emitBookingWorkflowNotificationsInTx(client, {
      booking: { ...booking, status: 'CANCELLED' },
      eventType: 'BOOKING_CANCELLED_BY_HOD',
      historyId,
      previousStatus: booking.status,
      reason: req.body.reason || 'Cancelled by HOD.',
    });

    await client.query('COMMIT');
    flushOutboxAfterCommit(outboxIds);

    // Asynchronously dispatch cancellation notification to stakeholders
    getBookingDetailsWithHistory(booking.id).then(async (fullDetails) => {
      if (fullDetails) {
        let deanEmail = fullDetails.dean_email || (await getActiveUserByRole('DEAN'))?.email;
        let principalEmail = fullDetails.principal_email || (await getActiveUserByRole('PRINCIPAL'))?.email;
        await notifyBookingCancelled(
          fullDetails,
          `HOD (${req.user.full_name || req.user.email})`,
          req.body.reason || 'Cancelled by HOD.',
          fullDetails.hod_email,
          deanEmail,
          principalEmail
        );
      }
    }).catch(e => console.error('❌ [Booking Cancellation Email] Notification error:', e.message));

    return res.status(200).json({
      success: true,
      message: 'Booking request cancelled successfully by HOD.',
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

module.exports = {
  checkAvailabilityEndpoint,
  createBookingRequest,
  getMyBookings,
  getOverallBookings,
  getBookingById,
  cancelBooking,
  getBookingPoster,
};

