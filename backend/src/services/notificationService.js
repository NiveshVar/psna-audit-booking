const pool = require('../config/db');
const { enqueuePushOutbox } = require('./pushService');

function formatDateOnly(val) {
  if (!val) return '';
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

async function resolvePrincipalRecipient(executor) {
  const res = await executor.query(
    `SELECT id, full_name, role FROM users WHERE role::text = 'PRINCIPAL' ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1`
  );
  return res.rows[0] || null;
}

async function resolveDeanRecipient(executor, booking) {
  if (booking?.dean_id) {
    const assigned = await executor.query(
      `SELECT id, full_name, role FROM users WHERE id = $1 AND role::text = 'DEAN' LIMIT 1`,
      [booking.dean_id]
    );
    if (assigned.rows[0]) return assigned.rows[0];
  }
  const res = await executor.query(
    `SELECT id, full_name, role FROM users WHERE role::text = 'DEAN' ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1`
  );
  return res.rows[0] || null;
}

async function resolveHallAdminRecipient(executor, booking) {
  if (booking?.auditorium_id) {
    const audRes = await executor.query(
      `SELECT admin_email FROM auditoriums WHERE id = $1 LIMIT 1`,
      [booking.auditorium_id]
    );
    const audEmail = audRes.rows[0]?.admin_email?.trim();
    if (audEmail) {
      const matched = await executor.query(
        `SELECT id, full_name, role FROM users WHERE LOWER(email) = LOWER($1) AND role::text = 'ADMIN' LIMIT 1`,
        [audEmail]
      );
      if (matched.rows[0]) return matched.rows[0];
    }
  }

  if (booking?.admin_id) {
    const assigned = await executor.query(
      `SELECT id, full_name, role FROM users WHERE id = $1 AND role::text = 'ADMIN' LIMIT 1`,
      [booking.admin_id]
    );
    if (assigned.rows[0]) return assigned.rows[0];
  }

  const res = await executor.query(
    `SELECT id, full_name, role FROM users WHERE role::text = 'ADMIN' ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1`
  );
  return res.rows[0] || null;
}

async function resolveHodRecipient(executor, booking) {
  if (booking?.hod_id) {
    const owner = await executor.query(
      `SELECT id, full_name, role, department FROM users WHERE id = $1 AND role::text = 'HOD' LIMIT 1`,
      [booking.hod_id]
    );
    if (owner.rows[0]) return owner.rows[0];
  }

  if (booking?.department) {
    const deptRes = await executor.query(
      `SELECT hod_email FROM departments WHERE LOWER(name::text) = LOWER($1::text) OR LOWER(code::text) = LOWER($1::text) LIMIT 1`,
      [booking.department]
    );
    const deptHodEmail = deptRes.rows[0]?.hod_email?.trim();
    if (deptHodEmail) {
      const matched = await executor.query(
        `SELECT id, full_name, role, department FROM users WHERE LOWER(email) = LOWER($1) AND role::text = 'HOD' LIMIT 1`,
        [deptHodEmail]
      );
      if (matched.rows[0]) return matched.rows[0];
    }

    const fallback = await executor.query(
      `SELECT id, full_name, role, department FROM users WHERE role::text = 'HOD' AND LOWER(department::text) = LOWER($1::text) ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1`,
      [booking.department]
    );
    if (fallback.rows[0]) return fallback.rows[0];
  }

  return null;
}

function extractAllocatedTechnicians(booking) {
  if (!booking) return [];
  let list = [];
  let raw = booking.allocated_technicians;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = [];
    }
  }
  if (Array.isArray(raw)) {
    list = raw
      .map((t) => ({
        name: t?.name ? String(t.name).trim() : '',
        phone: t?.phone ? String(t.phone).trim() : '',
      }))
      .filter((t) => t.name || t.phone);
  }
  if (list.length === 0 && (booking.allocated_worker_name || booking.allocated_worker_phone)) {
    const names = String(booking.allocated_worker_name || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const phones = String(booking.allocated_worker_phone || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const count = Math.max(names.length, phones.length);
    for (let i = 0; i < count; i += 1) {
      if (names[i] || phones[i]) {
        list.push({ name: names[i] || 'Assigned Technician', phone: phones[i] || '' });
      }
    }
  }
  return list;
}

function buildSafeMetadata(booking, auditoriumName) {
  const isConfirmed = String(booking?.status || '').toUpperCase() === 'CONFIRMED';
  const technicians = isConfirmed ? extractAllocatedTechnicians(booking) : [];
  return {
    booking_ref: booking.booking_ref || `REQ-${booking.id}`,
    event_name: booking.event_name || 'Department Event',
    auditorium_name: auditoriumName || booking.auditorium_name || 'Auditorium',
    event_date: formatDateOnly(booking.event_date),
    period_slot: booking.period_slot || '',
    department: booking.department || '',
    status: booking.status || '',
    ...(technicians.length > 0 ? { technicians } : {}),
  };
}

/**
 * Create in-app notifications AND transactional push_outbox entries inside an existing DB transaction.
 * Guarantees 100% rollback safety and dedupe-key idempotency.
 */
async function createNotificationInTx(client, { recipientUserId, booking, auditoriumName, eventType, historyId, title, message, actionUrl, pushBody }) {
  if (!recipientUserId || !booking?.id) return null;

  const ref = booking.booking_ref || `REQ-${booking.id}`;
  const dedupeKey = `booking:${booking.id}:${eventType}:hist:${historyId || 'na'}:user:${recipientUserId}`;
  const metadata = buildSafeMetadata(booking, auditoriumName);

  const insertRes = await client.query(
    `INSERT INTO notifications (
       user_id, booking_id, booking_ref, event_type, title, message, action_url, metadata, dedupe_key
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
     ON CONFLICT (dedupe_key) DO NOTHING
     RETURNING *`,
    [
      recipientUserId,
      booking.id,
      ref,
      eventType,
      String(title).slice(0, 160),
      String(message),
      actionUrl,
      JSON.stringify(metadata),
      dedupeKey,
    ]
  );

  if (insertRes.rows.length === 0) {
    return null;
  }

  const createdNotification = insertRes.rows[0];
  const unreadRes = await client.query(
    `SELECT COUNT(*)::int AS cnt FROM notifications WHERE user_id = $1 AND is_read = FALSE`,
    [recipientUserId]
  );
  const unreadCount = Number(unreadRes.rows[0]?.cnt || 0);

  const pushPayload = {
    notificationId: createdNotification.id,
    title: createdNotification.title,
    body: pushBody || `${ref} · ${metadata.auditorium_name}${metadata.event_date ? ` (${metadata.event_date})` : ''}`,
    bookingRef: ref,
    actionUrl,
    tag: dedupeKey,
    unreadCount,
  };

  const outboxId = await enqueuePushOutbox(client, {
    notificationId: createdNotification.id,
    userId: recipientUserId,
    payload: pushPayload,
  });

  return { notification: createdNotification, outboxId };
}

/**
 * Resolve responsible role recipients and enqueue booking workflow notifications inside transaction.
 * Returns array of created outbox IDs to flush immediately after client.query('COMMIT').
 */
async function emitBookingWorkflowNotificationsInTx(client, { booking, eventType, historyId, auditoriumName = null, reason = null, previousStatus = null }) {
  if (!booking?.id) return [];

  let resolvedAudName = auditoriumName || booking.auditorium_name;
  if (!resolvedAudName && booking.auditorium_id) {
    const aRes = await client.query('SELECT name FROM auditoriums WHERE id = $1 LIMIT 1', [booking.auditorium_id]);
    resolvedAudName = aRes.rows[0]?.name || 'Auditorium';
  }

  const ref = booking.booking_ref || `REQ-${booking.id}`;
  const dateStr = formatDateOnly(booking.event_date);
  const eventLabel = booking.event_name || 'Department Event';
  const venueAndDate = `${resolvedAudName || 'Auditorium'}${dateStr ? ` on ${dateStr}` : ''}`;

  const specs = [];

  if (eventType === 'BOOKING_SUBMITTED') {
    const principal = await resolvePrincipalRecipient(client);
    if (principal) {
      specs.push({
        recipientUserId: principal.id,
        title: 'New Booking Request Pending Sanction',
        message: `${booking.department || 'Department'} requested ${venueAndDate} for "${eventLabel}" (${ref}).`,
        actionUrl: `/profile?tab=pending&booking=${encodeURIComponent(ref)}`,
        pushBody: `${ref} · ${eventLabel} (${venueAndDate}) awaits your sanction.`,
      });
    }
  } else if (eventType === 'APPROVED_BY_PRINCIPAL') {
    const dean = await resolveDeanRecipient(client, booking);
    if (dean) {
      specs.push({
        recipientUserId: dean.id,
        title: 'Sanctioned Booking Awaiting Dean Review',
        message: `Principal sanctioned "${eventLabel}" (${ref}) at ${venueAndDate}. Academic clearance required.`,
        actionUrl: `/dean-dashboard?tab=pending&booking=${encodeURIComponent(ref)}`,
        pushBody: `${ref} · Principal sanctioned for ${venueAndDate}. Awaiting Dean review.`,
      });
    }
  } else if (eventType === 'REJECTED_BY_PRINCIPAL') {
    const hod = await resolveHodRecipient(client, booking);
    if (hod) {
      const reasonSuffix = reason ? ` Reason: ${String(reason).trim()}` : '';
      specs.push({
        recipientUserId: hod.id,
        title: 'Booking Rejected by Principal',
        message: `Your request "${eventLabel}" (${ref}) for ${venueAndDate} was rejected by Principal.${reasonSuffix}`,
        actionUrl: `/profile?tab=pending&booking=${encodeURIComponent(ref)}`,
        pushBody: `${ref} · Request rejected by Principal.`,
      });
    }
  } else if (eventType === 'APPROVED_BY_DEAN') {
    const hallAdmin = await resolveHallAdminRecipient(client, booking);
    if (hallAdmin) {
      specs.push({
        recipientUserId: hallAdmin.id,
        title: 'Dean Approved — Confirmation Required',
        message: `Dean approved "${eventLabel}" (${ref}) at ${venueAndDate}. Proceed with venue operations & confirmation.`,
        actionUrl: `/profile?tab=pending&booking=${encodeURIComponent(ref)}`,
        pushBody: `${ref} · Ready for Hall Admin confirmation (${venueAndDate}).`,
      });
    }
  } else if (eventType === 'REJECTED_BY_DEAN') {
    const hod = await resolveHodRecipient(client, booking);
    if (hod) {
      const reasonSuffix = reason ? ` Reason: ${String(reason).trim()}` : '';
      specs.push({
        recipientUserId: hod.id,
        title: 'Booking Rejected by Dean',
        message: `Your request "${eventLabel}" (${ref}) for ${venueAndDate} was rejected by Dean.${reasonSuffix}`,
        actionUrl: `/profile?tab=pending&booking=${encodeURIComponent(ref)}`,
        pushBody: `${ref} · Request rejected by Dean.`,
      });
    }
  } else if (eventType === 'ARRANGEMENTS_CHECKED') {
    const hod = await resolveHodRecipient(client, booking);
    if (hod) {
      specs.push({
        recipientUserId: hod.id,
        title: 'Venue Arrangements Verified',
        message: `Hall Admin checked operational readiness for "${eventLabel}" (${ref}) at ${venueAndDate}. Final confirmation pending.`,
        actionUrl: `/profile?tab=pending&booking=${encodeURIComponent(ref)}`,
        pushBody: `${ref} · Hall Admin verified arrangements for ${venueAndDate}.`,
      });
    }
  } else if (eventType === 'BOOKING_CONFIRMED') {
    const hod = await resolveHodRecipient(client, booking);
    if (hod) {
      const assignedTechs = extractAllocatedTechnicians(booking);
      const techSummary = assignedTechs
        .map((t) => {
          if (t.name && t.phone) return `${t.name} (${t.phone})`;
          return t.name || t.phone;
        })
        .filter(Boolean)
        .join(', ');
      specs.push({
        recipientUserId: hod.id,
        title: 'Auditorium Booking Confirmed',
        message: techSummary
          ? `Booking "${eventLabel}" (${ref}) at ${venueAndDate} is officially confirmed. Technician: ${techSummary}.`
          : `Booking "${eventLabel}" (${ref}) at ${venueAndDate} is officially confirmed and venue-locked.`,
        actionUrl: `/profile?tab=pending&booking=${encodeURIComponent(ref)}`,
        pushBody: techSummary
          ? `${ref} · Confirmed (${venueAndDate}). Tech: ${techSummary}`
          : `${ref} · Confirmed for ${venueAndDate}.`,
      });
    }
  } else if (eventType === 'BOOKING_CANCELLED_BY_HOD') {
    if (previousStatus === 'PENDING_PRINCIPAL') {
      const principal = await resolvePrincipalRecipient(client);
      if (principal) {
        specs.push({
          recipientUserId: principal.id,
          title: 'Booking Request Cancelled by HOD',
          message: `"${eventLabel}" (${ref}) for ${venueAndDate} was cancelled before sanction.`,
          actionUrl: `/profile?tab=all&booking=${encodeURIComponent(ref)}`,
          pushBody: `${ref} · Request cancelled by HOD.`,
        });
      }
    } else if (['APPROVED_BY_PRINCIPAL', 'PENDING_DEAN'].includes(previousStatus)) {
      const dean = await resolveDeanRecipient(client, booking);
      if (dean) {
        specs.push({
          recipientUserId: dean.id,
          title: 'Booking Request Cancelled by HOD',
          message: `"${eventLabel}" (${ref}) for ${venueAndDate} was cancelled prior to Dean approval.`,
          actionUrl: `/dean-dashboard?tab=all&booking=${encodeURIComponent(ref)}`,
          pushBody: `${ref} · Request cancelled by HOD.`,
        });
      }
    } else if (['APPROVED_BY_DEAN', 'PENDING_ADMIN', 'ADMIN_CHECKING', 'ARRANGEMENTS_CHECKED'].includes(previousStatus)) {
      const hallAdmin = await resolveHallAdminRecipient(client, booking);
      if (hallAdmin) {
        specs.push({
          recipientUserId: hallAdmin.id,
          title: 'Booking Request Cancelled by HOD',
          message: `"${eventLabel}" (${ref}) for ${venueAndDate} was cancelled prior to Hall Admin confirmation.`,
          actionUrl: `/profile?tab=all&booking=${encodeURIComponent(ref)}`,
          pushBody: `${ref} · Request cancelled by HOD.`,
        });
      }
    }
  } else if (eventType === 'BOOKING_CANCELLED_BY_ADMIN') {
    const hod = await resolveHodRecipient(client, booking);
    if (hod) {
      const reasonSuffix = reason ? ` Reason: ${String(reason).trim()}` : '';
      specs.push({
        recipientUserId: hod.id,
        title: 'Booking Cancelled by Hall Admin',
        message: `"${eventLabel}" (${ref}) at ${venueAndDate} was cancelled by Hall Admin.${reasonSuffix}`,
        actionUrl: `/profile?tab=pending&booking=${encodeURIComponent(ref)}`,
        pushBody: `${ref} · Cancelled by Hall Admin.`,
      });
    }
  }

  const outboxIds = [];
  for (const spec of specs) {
    const created = await createNotificationInTx(client, {
      recipientUserId: spec.recipientUserId,
      booking,
      auditoriumName: resolvedAudName,
      eventType,
      historyId,
      title: spec.title,
      message: spec.message,
      actionUrl: spec.actionUrl,
      pushBody: spec.pushBody,
    });
    if (created?.outboxId) {
      outboxIds.push(created.outboxId);
    }
  }

  return outboxIds;
}

async function getUserNotifications({ userId, limit = 30, offset = 0, unreadOnly = false }) {
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 30, 1), 100);
  const safeOffset = Math.max(parseInt(offset, 10) || 0, 0);

  let query = `
    SELECT id, booking_id, booking_ref, event_type, title, message, action_url, metadata, is_read, read_at, created_at
    FROM notifications
    WHERE user_id = $1
  `;
  const params = [userId];
  if (unreadOnly) {
    query += ` AND is_read = FALSE`;
  }
  query += ` ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`;
  params.push(safeLimit, safeOffset);

  const [listRes, countRes] = await Promise.all([
    pool.query(query, params),
    pool.query(
      `SELECT
         COUNT(*)::int AS total_count,
         COUNT(*) FILTER (WHERE is_read = FALSE)::int AS unread_count
       FROM notifications
       WHERE user_id = $1`,
      [userId]
    ),
  ]);

  return {
    notifications: listRes.rows,
    totalCount: countRes.rows[0]?.total_count ?? 0,
    unreadCount: countRes.rows[0]?.unread_count ?? 0,
  };
}

async function markNotificationAsRead({ notificationId, userId }) {
  const updated = await pool.query(
    `UPDATE notifications
     SET is_read = TRUE, read_at = COALESCE(read_at, NOW())
     WHERE id = $1 AND user_id = $2
     RETURNING id, booking_id, booking_ref, event_type, title, message, action_url, metadata, is_read, read_at, created_at`,
    [notificationId, userId]
  );

  if (updated.rows.length === 0) {
    return null;
  }

  const unreadRes = await pool.query(
    `SELECT COUNT(*)::int AS unread_count FROM notifications WHERE user_id = $1 AND is_read = FALSE`,
    [userId]
  );

  return {
    notification: updated.rows[0],
    unreadCount: unreadRes.rows[0]?.unread_count ?? 0,
  };
}

async function markAllNotificationsAsRead({ userId }) {
  const res = await pool.query(
    `UPDATE notifications
     SET is_read = TRUE, read_at = NOW()
     WHERE user_id = $1 AND is_read = FALSE`,
    [userId]
  );
  return {
    updatedCount: res.rowCount,
    unreadCount: 0,
  };
}

module.exports = {
  resolvePrincipalRecipient,
  resolveDeanRecipient,
  resolveHallAdminRecipient,
  resolveHodRecipient,
  createNotificationInTx,
  emitBookingWorkflowNotificationsInTx,
  getUserNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
};
