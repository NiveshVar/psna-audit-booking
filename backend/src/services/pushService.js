const webpush = require('web-push');
const pool = require('../config/db');
require('dotenv').config();

let customPushSenderForTest = null;
let outboxWorkerTimer = null;

// The retry worker only polls the database while people are using the app, so a
// hosted database (Neon) can sleep at night and stay within its free monthly hours.
// New notifications never wait for the worker: they are sent right after each commit.
const WORKER_IDLE_AFTER_MS = 10 * 60 * 1000;
let lastActivityAt = Date.now();

function noteActivity() {
  lastActivityAt = Date.now();
}

function isAppIdle() {
  return Date.now() - lastActivityAt > WORKER_IDLE_AFTER_MS;
}
let isProcessingBatch = false;

function getVapidConfig() {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:admin@psnacet.edu.in').trim();
  return {
    enabled: Boolean(publicKey && privateKey),
    publicKey: publicKey || null,
    privateKey: privateKey || null,
    subject,
  };
}

function getPublicVapidStatus() {
  const cfg = getVapidConfig();
  return {
    enabled: cfg.enabled,
    publicKey: cfg.enabled ? cfg.publicKey : null,
  };
}

function setPushSenderForTest(senderFn) {
  customPushSenderForTest = typeof senderFn === 'function' ? senderFn : null;
}

async function upsertPushSubscription({ userId, subscription, userAgent = null }) {
  const endpoint = String(subscription?.endpoint || '').trim();
  const p256dh = String(subscription?.keys?.p256dh || '').trim();
  const auth = String(subscription?.keys?.auth || '').trim();

  if (!endpoint || !p256dh || !auth) {
    throw new Error('Invalid push subscription payload: endpoint and keys (p256dh, auth) are required.');
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(endpoint);
  } catch {
    throw new Error('Invalid push subscription endpoint URL.');
  }
  if (parsedUrl.protocol !== 'https:' && parsedUrl.hostname !== 'localhost' && parsedUrl.hostname !== '127.0.0.1') {
    throw new Error('Push subscription endpoint must use HTTPS.');
  }

  const safeUa = userAgent ? String(userAgent).slice(0, 250) : null;

  const result = await pool.query(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, is_active, updated_at)
     VALUES ($1, $2, $3, $4, $5, TRUE, NOW())
     ON CONFLICT (endpoint) DO UPDATE
     SET user_id = EXCLUDED.user_id,
         p256dh = EXCLUDED.p256dh,
         auth = EXCLUDED.auth,
         user_agent = COALESCE(EXCLUDED.user_agent, push_subscriptions.user_agent),
         is_active = TRUE,
         updated_at = NOW()
     RETURNING id, user_id, endpoint, is_active, created_at, updated_at`,
    [userId, endpoint, p256dh, auth, safeUa]
  );

  return result.rows[0];
}

async function deactivatePushSubscription({ userId, endpoint }) {
  if (!endpoint) return 0;
  const result = await pool.query(
    `UPDATE push_subscriptions
     SET is_active = FALSE, updated_at = NOW()
     WHERE endpoint = $1 AND user_id = $2 AND is_active = TRUE`,
    [String(endpoint).trim(), userId]
  );
  return result.rowCount;
}

async function enqueuePushOutbox(client, { notificationId, userId, payload }) {
  const res = await client.query(
    `INSERT INTO push_outbox (notification_id, user_id, payload, status, attempts, next_attempt_at)
     VALUES ($1, $2, $3::jsonb, 'PENDING', 0, NOW())
     ON CONFLICT (notification_id) DO NOTHING
     RETURNING id`,
    [notificationId, userId, JSON.stringify(payload || {})]
  );
  return res.rows[0]?.id || null;
}

async function dispatchSinglePush({ subscription, payload, vapidConfig }) {
  if (customPushSenderForTest) {
    return customPushSenderForTest(subscription, payload);
  }
  return webpush.sendNotification(
    {
      endpoint: subscription.endpoint,
      keys: {
        p256dh: subscription.p256dh,
        auth: subscription.auth,
      },
    },
    JSON.stringify(payload),
    {
      vapidDetails: {
        subject: vapidConfig.subject,
        publicKey: vapidConfig.publicKey,
        privateKey: vapidConfig.privateKey,
      },
      TTL: 86400,
      urgency: 'high',
    }
  );
}

async function claimOutboxRows(limit = 25, outboxIds = null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let selectSql = `
      SELECT id, notification_id, user_id, payload, attempts, max_attempts
      FROM push_outbox
      WHERE (
        status = 'PENDING'
        OR (status = 'FAILED' AND attempts < max_attempts AND next_attempt_at <= NOW())
        OR (status = 'PROCESSING' AND updated_at < NOW() - INTERVAL '2 minutes')
      )
    `;
    const params = [];
    if (Array.isArray(outboxIds) && outboxIds.length > 0) {
      params.push(outboxIds);
      selectSql += ` AND id = ANY($${params.length}::int[])`;
    }
    params.push(limit);
    selectSql += ` ORDER BY next_attempt_at ASC, id ASC LIMIT $${params.length} FOR UPDATE SKIP LOCKED`;

    const res = await client.query(selectSql, params);
    const ids = res.rows.map((r) => r.id);
    if (ids.length > 0) {
      await client.query(
        `UPDATE push_outbox SET status = 'PROCESSING', updated_at = NOW() WHERE id = ANY($1::int[])`,
        [ids]
      );
    }
    await client.query('COMMIT');
    return res.rows;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function processPushOutboxBatch({ limit = 25, outboxIds = null } = {}) {
  if (isProcessingBatch && !outboxIds) {
    return { claimed: 0, sent: 0, failed: 0, skipped: 0, deactivated: 0 };
  }
  isProcessingBatch = true;
  const stats = { claimed: 0, sent: 0, failed: 0, skipped: 0, deactivated: 0 };

  try {
    const rows = await claimOutboxRows(limit, outboxIds);
    stats.claimed = rows.length;
    if (rows.length === 0) return stats;

    const vapidConfig = getVapidConfig();

    for (const row of rows) {
      if (!vapidConfig.enabled && !customPushSenderForTest) {
        await pool.query(
          `UPDATE push_outbox SET status = 'SKIPPED', last_error = $1, updated_at = NOW() WHERE id = $2`,
          ['VAPID keys not configured', row.id]
        );
        stats.skipped += 1;
        continue;
      }

      const subRes = await pool.query(
        `SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1 AND is_active = TRUE`,
        [row.user_id]
      );

      if (subRes.rows.length === 0) {
        await pool.query(
          `UPDATE push_outbox SET status = 'SENT', sent_at = NOW(), last_error = NULL, updated_at = NOW() WHERE id = $1`,
          [row.id]
        );
        stats.sent += 1;
        continue;
      }

      const unreadRes = await pool.query(
        `SELECT COUNT(*)::int AS cnt FROM notifications WHERE user_id = $1 AND is_read = FALSE`,
        [row.user_id]
      );
      const unreadCount = unreadRes.rows[0]?.cnt ?? 1;
      const pushPayload = {
        ...(row.payload || {}),
        unreadCount,
      };

      let hadTransientError = false;
      let lastErrorMsg = null;

      for (const sub of subRes.rows) {
        try {
          await dispatchSinglePush({ subscription: sub, payload: pushPayload, vapidConfig });
          await pool.query(
            `UPDATE push_subscriptions SET last_used_at = NOW(), updated_at = NOW() WHERE id = $1`,
            [sub.id]
          );
        } catch (pushErr) {
          const code = Number(pushErr?.statusCode || 0);
          if (code === 404 || code === 410) {
            await pool.query(
              `UPDATE push_subscriptions SET is_active = FALSE, updated_at = NOW() WHERE id = $1`,
              [sub.id]
            );
            stats.deactivated += 1;
          } else {
            hadTransientError = true;
            lastErrorMsg = String(pushErr?.message || `Push HTTP ${code || 'error'}`).slice(0, 500);
          }
        }
      }

      if (hadTransientError) {
        const nextAttemptSeconds = Math.min(3600, 30 * Math.pow(2, row.attempts || 0));
        await pool.query(
          `UPDATE push_outbox
           SET status = 'FAILED',
               attempts = attempts + 1,
               next_attempt_at = NOW() + make_interval(secs => $1),
               last_error = $2,
               updated_at = NOW()
           WHERE id = $3`,
          [Math.round(nextAttemptSeconds), lastErrorMsg, row.id]
        );
        stats.failed += 1;
      } else {
        await pool.query(
          `UPDATE push_outbox SET status = 'SENT', sent_at = NOW(), last_error = NULL, updated_at = NOW() WHERE id = $1`,
          [row.id]
        );
        stats.sent += 1;
      }
    }

    return stats;
  } finally {
    isProcessingBatch = false;
  }
}

function flushOutboxAfterCommit(outboxIds = []) {
  if (!Array.isArray(outboxIds) || outboxIds.length === 0) return;
  setImmediate(() => {
    processPushOutboxBatch({ limit: outboxIds.length, outboxIds }).catch((err) => {
      console.warn('⚠️ [Push Outbox] Post-commit flush warning:', err.message);
    });
  });
}

function startPushOutboxWorker(intervalMs = 15000) {
  if (outboxWorkerTimer) return;
  setImmediate(() => {
    processPushOutboxBatch({ limit: 25 }).catch(() => {});
  });
  outboxWorkerTimer = setInterval(() => {
    if (isAppIdle()) return; // nobody is using the app: let the database sleep
    processPushOutboxBatch({ limit: 25 }).catch((err) => {
      console.warn('⚠️ [Push Outbox Worker] Retry batch warning:', err.message);
    });
  }, intervalMs);
  if (typeof outboxWorkerTimer.unref === 'function') {
    outboxWorkerTimer.unref();
  }
}

function stopPushOutboxWorker() {
  if (outboxWorkerTimer) {
    clearInterval(outboxWorkerTimer);
    outboxWorkerTimer = null;
  }
}

module.exports = {
  getVapidConfig,
  getPublicVapidStatus,
  setPushSenderForTest,
  upsertPushSubscription,
  deactivatePushSubscription,
  enqueuePushOutbox,
  processPushOutboxBatch,
  flushOutboxAfterCommit,
  startPushOutboxWorker,
  stopPushOutboxWorker,
  noteActivity,
  isAppIdle,
};
