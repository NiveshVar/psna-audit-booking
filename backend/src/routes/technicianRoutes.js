const express = require('express');
const router = express.Router();
const { getTechnicianAssignments } = require('../controllers/reportController');
const { verifyToken } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

router.get('/assignments', verifyToken, requireRole('TECHNICIAN'), getTechnicianAssignments);

module.exports = router;
