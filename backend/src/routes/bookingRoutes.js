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
} = require('../controllers/bookingController');
const { verifyToken } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { uploadPoster } = require('../middleware/uploadMiddleware');

const { getScheduleCalendar } = require('../controllers/adminController');

// Public availability check, schedule, and poster image endpoints
router.post('/check-availability', checkAvailabilityEndpoint);
router.get('/schedule', getScheduleCalendar);
router.get('/:id/poster', getBookingPoster);
router.get('/ref/:id/poster', getBookingPoster);

// HOD & Hall Admin Booking operations
router.post('/', verifyToken, requireRole('HOD', 'ADMIN', 'AUDITORIUM HEAD'), uploadPoster.single('poster'), createBookingRequest);
router.get('/my-requests', verifyToken, requireRole('HOD', 'ADMIN', 'AUDITORIUM HEAD'), getMyBookings);
router.get('/overall-bookings', verifyToken, requireRole('HOD', 'ADMIN', 'AUDITORIUM HEAD'), getOverallBookings);
router.get('/:id', verifyToken, getBookingById);

router.delete('/:id/cancel', verifyToken, requireRole('HOD', 'ADMIN', 'AUDITORIUM HEAD'), cancelBooking);
router.post('/:id/cancel', verifyToken, requireRole('HOD', 'ADMIN', 'AUDITORIUM HEAD'), cancelBooking);

module.exports = router;
