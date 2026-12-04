const express = require('express');
const router = express.Router();
const {
  getPendingDeanBookings,
  getDeanBookingHistory,
  approveBookingByDean,
  rejectBookingByDean,
} = require('../controllers/deanController');
const { verifyToken } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

router.use(verifyToken);
router.use(requireRole('DEAN'));

router.get('/pending', getPendingDeanBookings);
router.get('/history', getDeanBookingHistory);
router.post('/bookings/:id/approve', approveBookingByDean);
router.patch('/bookings/:id/approve', approveBookingByDean);
router.post('/bookings/:id/reject', rejectBookingByDean);
router.patch('/bookings/:id/reject', rejectBookingByDean);

module.exports = router;
