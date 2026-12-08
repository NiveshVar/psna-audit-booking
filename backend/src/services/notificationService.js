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

// The account that submitted the booking (department, Principal or Management)
async function resolveBookingOwner(executor, booking) {
  if (booking?.hod_id) {
    const owner = await executor.query(
      `SELECT id, full_name, role, department FROM users WHERE id = $1 LIMIT 1`,
      [booking.hod_id]
    );
    if (owner.rows[0]) return owner.rows[0];
  }
  return resolveHodRecipient(executor, booking);
}

async function resolveUsersByRole(executor, role) {
  const res = await executor.query(
    `SELECT id, full_name, role FROM users WHERE role::text = $1 ORDER BY id ASC`,
    [role]
  );
  return res.rows;
}

// Technician accounts referenced in a booking's allocation (matched by id, then by email)
async function resolveTechnicianUsers(executor, booking) {
  let raw = booking?.allocated_technicians;
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch { raw = []; }
  }
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const ids = raw.map((t) => Number(t?.id)).filter((n) => Number.isInteger(n) && n > 0);
  const emails = raw.map((t) => String(t?.email || '').trim().toLowerCase()).filter(Boolean);
  if (ids.length === 0 && emails.length === 0) return [];
  const res = await executor.query(
    `SELECT id, full_name, role FROM users
     WHERE role::text = 'TECHNICIAN' AND (id = ANY($1::int[]) OR LOWER(email) = ANY($2::text[]))`,
    [ids, emails]
  );
  return res.rows;
}

/**
 * No-show report notifications. stage: 'SUBMITTED' -> Dean + Hall Admin (except the reporter);
 * 'FORWARDED' -> Principal + Management.
 */
async function emitReportNotificationsInTx(client, { report, booking, stage, actorId = null }) {
  if (!report?.id || !booking?.id) return [];
  const ref = booking.booking_ref || `REQ-${booking.id}`;
  const dateStr = formatDateOnly(booking.event_date);
  const what = `${booking.department || 'Department'} did not attend "${booking.event_name || 'event'}" (${ref})${dateStr ? ` on ${dateStr}` : ''}`;

  let recipients = [];
  let title = '';
  let urlFor = () => '/';
  if (stage === 'SUBMITTED') {
    const deans = await resolveUsersByRole(client, 'DEAN');
    const admins = await resolveUsersByRole(client, 'ADMIN');
    recipients = [...deans, ...admins].filter((u) => Number(u.id) !== Number(report.reported_by));
    title = 'No-show Report';
    urlFor = (u) => (String(u.role) === 'DEAN' ? '/dean-dashboard?tab=reports' : '/profile?tab=reports');
  } else if (stage === 'FORWARDED') {
    const principals = await resolveUsersByRole(client, 'PRINCIPAL');
    const management = await resolveUsersByRole(client, 'MANAGEMENT');
    recipients = [...principals, ...management];
    title = 'No-show Report Forwarded by Dean';
    urlFor = () => '/overview?tab=reports';
  } else if (stage === 'CANCELLED') {
    // Tell whoever raised it, and the Hall Admin(s), that the Dean dismissed the report
    const reporter = await client.query('SELECT id, full_name, role FROM users WHERE id = $1', [report.reported_by]);
    const admins = await resolveUsersByRole(client, 'ADMIN');
    const seen = new Set();
    recipients = [...reporter.rows, ...admins].filter((u) => {
      if (Number(u.id) === Number(actorId) || seen.has(u.id)) return false;
      seen.add(u.id);
      return true;
    });
    title = 'No-show Report Cancelled by Dean';
    urlFor = (u) => (String(u.role) === 'TECHNICIAN' ? '/technician' : '/profile?tab=reports');
  }

  const outboxIds = [];
  for (const user of recipients) {
    const created = await createNotificationInTx(client, {
      recipientUserId: user.id,
      booking,
      eventType: `NO_SHOW_${stage}`,
      historyId: `report${report.id}`,
      title,
      message: stage === 'CANCELLED'
        ? `The Dean cancelled the report that ${what.charAt(0).toLowerCase()}${what.slice(1)}.${report.remarks ? ` Reason: ${report.remarks}` : ''}`
        : `${what}.${report.remarks ? ` Note: ${report.remarks}` : ''}`,
      actionUrl: urlFor(user),
      pushBody: `${ref} · ${booking.department || 'Department'} did not attend.`,
    });
    if (created?.outboxId) outboxIds.push(created.outboxId);
  }
  return outboxIds;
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
  const ownerLink = (owner) => {
    const role = String(owner?.role || '').toUpperCase();
    if (role === 'PRINCIPAL' || role === 'MANAGEMENT') return `/overview?tab=mine&booking=${encodeURIComponent(ref)}`;
    return `/profile?tab=pending&booking=${encodeURIComponent(ref)}`;
  };

  if (eventType === 'BOOKING_SUBMITTED') {
    const deans = await resolveUsersByRole(client, 'DEAN');
    for (const dean of deans) {
      specs.push({
        recipientUserId: dean.id,
        title: 'New Booking Request',
        message: `${booking.department || 'A department'} requested ${venueAndDate} for "${eventLabel}" (${ref}).`,
        actionUrl: `/dean-dashboard?tab=pending&booking=${encodeURIComponent(ref)}`,
        pushBody: `${ref} · ${booking.department || 'New request'} · ${venueAndDate}`,
      });
    }
  } else if (eventType === 'BOOKING_CONFIRMED_BY_DEAN') {
    const owner = await resolveBookingOwner(client, booking);
    if (owner) {
      specs.push({
        recipientUserId: owner.id,
        title: 'Booking Confirmed',
        message: `The Dean approved "${eventLabel}" (${ref}). ${venueAndDate} is reserved for you.`,
        actionUrl: ownerLink(owner),
        pushBody: `${ref} · Confirmed for ${venueAndDate}.`,
      });
    }
    const admins = await resolveUsersByRole(client, 'ADMIN');
    for (const admin of admins) {
      specs.push({
        recipientUserId: admin.id,
        title: 'Confirmed Booking — Assign Technicians',
        message: `"${eventLabel}" (${ref}) by ${booking.department || 'a department'} is confirmed for ${venueAndDate}. Assign technicians.`,
        actionUrl: `/profile?tab=pending&booking=${encodeURIComponent(ref)}`,
        pushBody: `${ref} · Assign technicians (${venueAndDate}).`,
      });
    }
  } else if (eventType === 'REJECTED_BY_DEAN') {
    const owner = await resolveBookingOwner(client, booking);
    if (owner) {
      const reasonSuffix = reason ? ` Reason: ${String(reason).trim()}` : '';
      specs.push({
        recipientUserId: owner.id,
        title: 'Booking Rejected by Dean',
        message: `Your request "${eventLabel}" (${ref}) for ${venueAndDate} was rejected.${reasonSuffix}`,
        actionUrl: ownerLink(owner),
        pushBody: `${ref} · Rejected by Dean.`,
      });
    }
  } else if (eventType === 'TECHNICIANS_ASSIGNED') {
    const assigned = extractAllocatedTechnicians(booking);
    const techSummary = assigned.map((t) => (t.name && t.phone ? `${t.name} (${t.phone})` : t.name || t.phone)).filter(Boolean).join(', ');
    const owner = await resolveBookingOwner(client, booking);
    if (owner) {
      specs.push({
        recipientUserId: owner.id,
        title: 'Technicians Assigned',
        message: `Technicians for "${eventLabel}" (${ref}) at ${venueAndDate}: ${techSummary || 'assigned'}.`,
        actionUrl: ownerLink(owner),
        pushBody: `${ref} · Technicians: ${techSummary || 'assigned'}`,
      });
    }
    const techUsers = await resolveTechnicianUsers(client, booking);
    for (const tech of techUsers) {
      specs.push({
        recipientUserId: tech.id,
        title: 'New Event Assignment',
        message: `You are assigned to "${eventLabel}" (${ref}) by ${booking.department || 'a department'} at ${venueAndDate}.`,
        actionUrl: `/technician?booking=${encodeURIComponent(ref)}`,
        pushBody: `${ref} · Assigned: ${venueAndDate}`,
      });
    }
  } else if (eventType === 'BOOKING_CANCELLED_BY_HOD') {
    if (['PENDING_DEAN', 'APPROVED_BY_PRINCIPAL', 'PENDING_PRINCIPAL'].includes(previousStatus)) {
      const deans = await resolveUsersByRole(client, 'DEAN');
      for (const dean of deans) {
        specs.push({
          recipientUserId: dean.id,
          title: 'Booking Request Withdrawn',
          message: `"${eventLabel}" (${ref}) for ${venueAndDate} was withdrawn by ${booking.department || 'the requester'}.`,
          actionUrl: `/dean-dashboard?tab=all&booking=${encodeURIComponent(ref)}`,
          pushBody: `${ref} · Request withdrawn.`,
        });
      }
    }
  } else if (eventType === 'BOOKING_CANCELLED_BY_ADMIN') {
    const owner = await resolveBookingOwner(client, booking);
    if (owner) {
      const reasonSuffix = reason ? ` Reason: ${String(reason).trim()}` : '';
      specs.push({
        recipientUserId: owner.id,
        title: 'Booking Cancelled by Hall Admin',
        message: `"${eventLabel}" (${ref}) at ${venueAndDate} was cancelled by Hall Admin.${reasonSuffix}`,
        actionUrl: ownerLink(owner),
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
  emitReportNotificationsInTx,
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
