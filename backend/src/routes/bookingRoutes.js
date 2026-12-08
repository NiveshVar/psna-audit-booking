const express = require('express');
const router = express.Router();
const {
  checkAvailabilityEndpoint,
  createBookingRequest,
  getMyBookings,
  getOverallBookings,
  getBookingById,
  cancelBooking,
  getBookingPoster,
  getBookingLetter,
} = require('../controllers/bookingController');
const { verifyToken } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { handleBookingUploads } = require('../middleware/uploadMiddleware');

const { getScheduleCalendar } = require('../controllers/adminController');

// Accounts that can raise booking requests: departments, Principal and Management
const REQUESTER_ROLES = ['HOD', 'PRINCIPAL', 'MANAGEMENT'];
// Accounts that can see the campus-wide booking calendar
const CALENDAR_ROLES = ['HOD', 'PRINCIPAL', 'MANAGEMENT', 'DEAN', 'ADMIN', 'AUDITORIUM HEAD'];

// Public availability check, schedule, and poster image endpoints
router.post('/check-availability', checkAvailabilityEndpoint);
router.get('/schedule', getScheduleCalendar);
router.get('/:id/poster', getBookingPoster);
router.get('/ref/:id/poster', getBookingPoster);

// Signed letters are private (checked per booking inside the controller)
router.get('/:id/letter', verifyToken, getBookingLetter);

router.post('/', verifyToken, requireRole(...REQUESTER_ROLES), handleBookingUploads, createBookingRequest);
router.get('/my-requests', verifyToken, requireRole(...REQUESTER_ROLES), getMyBookings);
router.get('/overall-bookings', verifyToken, requireRole(...CALENDAR_ROLES), getOverallBookings);
router.get('/:id', verifyToken, getBookingById);

router.delete('/:id/cancel', verifyToken, requireRole(...REQUESTER_ROLES), cancelBooking);
router.post('/:id/cancel', verifyToken, requireRole(...REQUESTER_ROLES), cancelBooking);

module.exports = router;
