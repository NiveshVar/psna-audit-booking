const express = require('express');
const router = express.Router();
const staffController = require('../controllers/staffController');
const { verifyToken } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

// Get staff & campus governance directory (authenticated; full account details restricted to the Hall Admin)
router.get('/', verifyToken, requireRole('SUPER_HEAD', 'SUPER_ADMIN', 'ADMIN', 'AUDITORIUM HEAD', 'DEAN', 'PRINCIPAL', 'MANAGEMENT', 'HOD'), staffController.getAllStaff);

// Save / Update HOD in PostgreSQL
router.post('/hod', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), staffController.saveHod);

// Create NEW Dean in PostgreSQL
router.post('/dean/add', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), staffController.addDean);

// Save / Update Dean in PostgreSQL
router.post('/dean', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), staffController.saveDean);

// Create NEW Principal in PostgreSQL
router.post('/principal/add', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), staffController.addPrincipal);

// Save / Update Principal in PostgreSQL
router.post('/principal', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), staffController.savePrincipal);

// Create NEW Hall Admin in PostgreSQL
router.post('/hall-admin/add', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), staffController.addHallAdmin);

// Save / Update Hall Admin in PostgreSQL
router.post('/hall-admin', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), staffController.saveHallAdmin);

// Management accounts (can book and view everything; created by the Hall Admin)
router.post('/management/add', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), staffController.addManagement);
router.post('/management', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), staffController.saveManagement);

// Technician Management Endpoints (Restricted to Hall Admin & Super Head)
router.get('/technicians', verifyToken, requireRole('ADMIN', 'AUDITORIUM HEAD', 'SUPER_HEAD', 'SUPER_ADMIN'), staffController.getTechnicians);
router.post('/technicians/add', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), staffController.addTechnician);
router.post('/technicians', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), (req, res, next) => {
  if (req.body.id) {
    return staffController.saveTechnician(req, res, next);
  }
  return staffController.addTechnician(req, res, next);
});
router.put('/technicians/:id', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), staffController.saveTechnician);

module.exports = router;

