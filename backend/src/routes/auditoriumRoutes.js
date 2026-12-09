const express = require('express');
const router = express.Router();
const {
  getAllAuditoriums,
  getAuditoriumById,
  createAuditorium,
  updateAuditorium,
  updateAuditoriumImage,
  getAuditoriumImage,
} = require('../controllers/auditoriumController');
const { uploadAuditoriumImage } = require('../middleware/uploadMiddleware');
const { verifyToken } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

router.get('/', getAllAuditoriums);
// Upload errors (wrong type / too large) come back as a clear 400 instead of a server error
const imageUpload = (req, res, next) =>
  uploadAuditoriumImage.single('image')(req, res, (err) => {
    if (!err) return next();
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'The image must be 5 MB or smaller.' : err.message;
    return res.status(400).json({ success: false, message });
  });

router.get('/:id/image', getAuditoriumImage);
router.get('/:id', getAuditoriumById);
router.post('/:id/image', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), imageUpload, updateAuditoriumImage);
router.put('/:id/image', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), imageUpload, updateAuditoriumImage);
router.post('/', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), createAuditorium);
router.put('/:id', verifyToken, requireRole('ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN'), updateAuditorium);

module.exports = router;

