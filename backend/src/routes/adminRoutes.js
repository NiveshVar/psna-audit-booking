const express = require('express');
const router = express.Router();
const {
  getPendingAdminBookings,
  getAdminBookingById,
  verifyClashCheck,
  updateArrangementCheck,
  confirmBookingByAdmin,
  cancelBookingByAdmin,
  getScheduleCalendar,
  getEventHistory,
} = require('../controllers/adminController');
const { verifyToken } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

// 1. Confirmed Schedule Calendar - Accessible to all roles (HOD, Dean, Principal, Admin) and public calendar
router.get('/schedule', getScheduleCalendar);

// 2. Strict Admin-only middleware for administrative and management actions
router.use(verifyToken);
router.use(requireRole('ADMIN'));

router.get('/event-history', getEventHistory);
router.get('/pending', getPendingAdminBookings);
router.get('/bookings/:id', getAdminBookingById);

router.post('/bookings/:id/verify-clash', verifyClashCheck);
router.get('/bookings/:id/verify-clash', verifyClashCheck);

router.post('/bookings/:id/check', updateArrangementCheck);
router.patch('/bookings/:id/check', updateArrangementCheck);
router.post('/bookings/:id/arrangements', updateArrangementCheck);

router.post('/bookings/:id/confirm', confirmBookingByAdmin);
router.patch('/bookings/:id/confirm', confirmBookingByAdmin);

router.post('/bookings/:id/cancel', cancelBookingByAdmin);
router.patch('/bookings/:id/cancel', cancelBookingByAdmin);

module.exports = router;
