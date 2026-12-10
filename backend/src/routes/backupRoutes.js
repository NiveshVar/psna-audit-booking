const express = require('express');
const router = express.Router();
const { getStatus, createTicket, downloadBackup } = require('../controllers/backupController');
const { verifyToken } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { createRateLimiter } = require('../middleware/rateLimitMiddleware');

// Full backups: Dean and Hall Admin only
const ticketLimiter = createRateLimiter({
  prefix: 'backup-ticket',
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => String(req.user?.userId || 'anon'),
  message: 'Too many backup downloads. Please wait a few minutes.',
});

router.get('/status', verifyToken, requireRole('DEAN', 'ADMIN'), getStatus);
router.post('/ticket', verifyToken, requireRole('DEAN', 'ADMIN'), ticketLimiter, createTicket);
// Opened as a plain link; access is checked by the one-time ticket
router.get('/download', downloadBackup);

module.exports = router;
