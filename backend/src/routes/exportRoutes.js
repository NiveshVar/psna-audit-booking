const express = require('express');
const router = express.Router();
const { getBookingHistoryExport } = require('../controllers/exportController');
const { verifyToken } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

// Booking history downloads: every account except technicians (departments are limited to their own)
router.get('/bookings', verifyToken, requireRole('HOD', 'PRINCIPAL', 'MANAGEMENT', 'DEAN', 'ADMIN'), getBookingHistoryExport);

module.exports = router;
