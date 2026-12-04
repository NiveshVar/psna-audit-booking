const express = require('express');
const router = express.Router();
const staffController = require('../controllers/staffController');
const { verifyToken } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

// Get staff & campus governance directory (authenticated; detailed authority/technician PII restricted to Super Head)
router.get('/', verifyToken, requireRole('SUPER_HEAD', 'SUPER_ADMIN', 'ADMIN', 'AUDITORIUM HEAD', 'DEAN', 'PRINCIPAL', 'HOD'), staffController.getAllStaff);

// Save / Update HOD in PostgreSQL
router.post('/hod', verifyToken, requireRole('SUPER_HEAD', 'SUPER_ADMIN'), staffController.saveHod);

// Create NEW Dean in PostgreSQL
router.post('/dean/add', verifyToken, requireRole('SUPER_HEAD', 'SUPER_ADMIN'), staffController.addDean);

// Save / Update Dean in PostgreSQL
router.post('/dean', verifyToken, requireRole('SUPER_HEAD', 'SUPER_ADMIN'), staffController.saveDean);

// Create NEW Principal in PostgreSQL
router.post('/principal/add', verifyToken, requireRole('SUPER_HEAD', 'SUPER_ADMIN'), staffController.addPrincipal);

// Save / Update Principal in PostgreSQL
router.post('/principal', verifyToken, requireRole('SUPER_HEAD', 'SUPER_ADMIN'), staffController.savePrincipal);

// Create NEW Hall Admin in PostgreSQL
router.post('/hall-admin/add', verifyToken, requireRole('SUPER_HEAD', 'SUPER_ADMIN'), staffController.addHallAdmin);

// Save / Update Hall Admin in PostgreSQL
router.post('/hall-admin', verifyToken, requireRole('SUPER_HEAD', 'SUPER_ADMIN'), staffController.saveHallAdmin);

// Technician Management Endpoints (Restricted to Hall Admin & Super Head)
router.get('/technicians', verifyToken, requireRole('ADMIN', 'AUDITORIUM HEAD', 'SUPER_HEAD', 'SUPER_ADMIN'), staffController.getTechnicians);
router.post('/technicians/add', verifyToken, requireRole('SUPER_HEAD', 'SUPER_ADMIN'), staffController.addTechnician);
router.post('/technicians', verifyToken, requireRole('SUPER_HEAD', 'SUPER_ADMIN'), (req, res, next) => {
  if (req.body.id) {
    return staffController.saveTechnician(req, res, next);
  }
  return staffController.addTechnician(req, res, next);
});
router.put('/technicians/:id', verifyToken, requireRole('SUPER_HEAD', 'SUPER_ADMIN'), staffController.saveTechnician);

module.exports = router;

