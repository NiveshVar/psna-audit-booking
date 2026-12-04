const {
  getUserNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
} = require('../services/notificationService');
const {
  getPublicVapidStatus,
  upsertPushSubscription,
  deactivatePushSubscription,
} = require('../services/pushService');

const listNotifications = async (req, res) => {
  try {
    const userId = req.user.userId;
    const { limit, offset, unreadOnly } = req.query;
    const data = await getUserNotifications({
      userId,
      limit,
      offset,
      unreadOnly: unreadOnly === 'true' || unreadOnly === '1',
    });
    return res.status(200).json({
      success: true,
      ...data,
    });
  } catch (error) {
    console.error('listNotifications error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error fetching notifications.',
    });
  }
};

const readNotification = async (req, res) => {
  try {
    const notifId = parseInt(req.params.id, 10);
    if (!Number.isInteger(notifId) || notifId <= 0) {
      return res.status(404).json({
        success: false,
        message: 'Notification not found.',
      });
    }

    const result = await markNotificationAsRead({
      notificationId: notifId,
      userId: req.user.userId,
    });

    if (!result) {
      return res.status(404).json({
        success: false,
        message: 'Notification not found.',
      });
    }

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error('readNotification error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error marking notification as read.',
    });
  }
};

const readAllNotifications = async (req, res) => {
  try {
    const result = await markAllNotificationsAsRead({ userId: req.user.userId });
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error('readAllNotifications error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error marking notifications as read.',
    });
  }
};

const getVapidKey = (req, res) => {
  return res.status(200).json({
    success: true,
    ...getPublicVapidStatus(),
  });
};

const subscribePush = async (req, res) => {
  try {
    const { subscription } = req.body;
    const subPayload = subscription || req.body;
    const saved = await upsertPushSubscription({
      userId: req.user.userId,
      subscription: subPayload,
      userAgent: req.headers['user-agent'] || null,
    });
    return res.status(200).json({
      success: true,
      subscription: {
        id: saved.id,
        endpoint: saved.endpoint,
        is_active: saved.is_active,
      },
    });
  } catch (error) {
    if (error.message && error.message.startsWith('Invalid push subscription')) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }
    if (error.message && error.message.includes('HTTPS')) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }
    console.error('subscribePush error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error saving push subscription.',
    });
  }
};

const unsubscribePush = async (req, res) => {
  try {
    const endpoint = req.body?.endpoint || req.query?.endpoint;
    if (!endpoint) {
      return res.status(400).json({
        success: false,
        message: 'Subscription endpoint is required.',
      });
    }
    const deactivated = await deactivatePushSubscription({
      userId: req.user.userId,
      endpoint,
    });
    return res.status(200).json({
      success: true,
      deactivated,
    });
  } catch (error) {
    console.error('unsubscribePush error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error unsubscribing push endpoint.',
    });
  }
};

module.exports = {
  listNotifications,
  readNotification,
  readAllNotifications,
  getVapidKey,
  subscribePush,
  unsubscribePush,
};
