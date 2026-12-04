const express = require('express');
const router = express.Router();
const {
  listNotifications,
  readNotification,
  readAllNotifications,
} = require('../controllers/notificationController');
const { verifyToken } = require('../middleware/authMiddleware');

router.use(verifyToken);

router.get('/', listNotifications);
router.patch('/read-all', readAllNotifications);
router.patch('/:id/read', readNotification);

module.exports = router;
