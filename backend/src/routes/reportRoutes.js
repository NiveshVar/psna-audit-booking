const express = require('express');
const router = express.Router();
const { createNoShowReport, listReports, forwardReport, cancelReport } = require('../controllers/reportController');
const { verifyToken } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

router.use(verifyToken);

// Departments never see reports; who sees what is filtered inside listReports
router.get('/', requireRole('DEAN', 'ADMIN', 'TECHNICIAN', 'PRINCIPAL', 'MANAGEMENT'), listReports);
router.post('/', requireRole('ADMIN', 'TECHNICIAN'), createNoShowReport);
router.post('/:id/forward', requireRole('DEAN'), forwardReport);
router.post('/:id/cancel', requireRole('DEAN'), cancelReport);

module.exports = router;
