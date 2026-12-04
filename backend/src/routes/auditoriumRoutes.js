const express = require('express');
const router = express.Router();
const {
  getAllAuditoriums,
  getAuditoriumById,
  createAuditorium,
  updateAuditorium,
  updateAuditoriumImage,
} = require('../controllers/auditoriumController');
const { uploadAuditoriumImage } = require('../middleware/uploadMiddleware');
const { verifyToken } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

router.get('/', getAllAuditoriums);
router.get('/:id', getAuditoriumById);
router.post('/:id/image', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), uploadAuditoriumImage.single('image'), updateAuditoriumImage);
router.put('/:id/image', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), uploadAuditoriumImage.single('image'), updateAuditoriumImage);
router.post('/', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), createAuditorium);
router.put('/:id', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), updateAuditorium);

module.exports = router;

