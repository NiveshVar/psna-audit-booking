const express = require('express');
const router = express.Router();
const {
  getPendingPrincipalBookings,
  getPrincipalBookingHistory,
  approveBookingByPrincipal,
  rejectBookingByPrincipal,
} = require('../controllers/principalController');
const { verifyToken } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

router.use(verifyToken);
router.use(requireRole('PRINCIPAL'));

router.get('/pending', getPendingPrincipalBookings);
router.get('/history', getPrincipalBookingHistory);
router.post('/bookings/:id/approve', approveBookingByPrincipal);
router.patch('/bookings/:id/approve', approveBookingByPrincipal);
router.post('/bookings/:id/reject', rejectBookingByPrincipal);
router.patch('/bookings/:id/reject', rejectBookingByPrincipal);

module.exports = router;
