const express = require('express');
const router = express.Router();
const staffController = require('../controllers/staffController');
const { verifyToken } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

// Super Head & Hall Admin Technician Management Endpoints
router.get('/technicians', verifyToken, requireRole('ADMIN', 'AUDITORIUM HEAD', 'SUPER_HEAD', 'SUPER_ADMIN'), staffController.getTechnicians);
router.post('/technicians', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), (req, res, next) => {
  if (req.body.id) {
    return staffController.saveTechnician(req, res, next);
  }
  return staffController.addTechnician(req, res, next);
});
router.put('/technicians/:id', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), staffController.saveTechnician);

module.exports = router;
