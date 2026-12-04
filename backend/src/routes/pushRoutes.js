const express = require('express');
const router = express.Router();
const {
  getVapidKey,
  subscribePush,
  unsubscribePush,
} = require('../controllers/notificationController');
const { verifyToken } = require('../middleware/authMiddleware');

router.use(verifyToken);

router.get('/vapid-public-key', getVapidKey);
router.post('/subscribe', subscribePush);
router.delete('/unsubscribe', unsubscribePush);
router.post('/unsubscribe', unsubscribePush);

module.exports = router;
