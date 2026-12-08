const express = require('express');
const router = express.Router();
const { getPublicAvailability } = require('../controllers/publicController');
const { createRateLimiter } = require('../middleware/rateLimitMiddleware');

// Public (no sign-in) hall availability for the "Check availability" page
const publicLimiter = createRateLimiter({ prefix: 'public-availability', windowMs: 60 * 1000, max: 60 });
router.get('/availability', publicLimiter, getPublicAvailability);

module.exports = router;
