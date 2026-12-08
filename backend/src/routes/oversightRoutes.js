const express = require('express');
const router = express.Router();
const { getAllBookingsOverview } = require('../controllers/reportController');
const { verifyToken } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

// Campus-wide booking register with full details (Principal, Management, Dean, Hall Admin)
router.get('/bookings', verifyToken, requireRole('PRINCIPAL', 'MANAGEMENT', 'DEAN', 'ADMIN'), getAllBookingsOverview);

module.exports = router;
