// Full database backup and restore.
//
// A backup is a gzip-compressed JSON Lines file holding every row of every table, taken from one
// consistent snapshot. It is always a complete copy from the start up to the moment it is taken,
// so any single backup file is enough to restore everything.
//
// Values are kept in PostgreSQL's own text form (dates, enums, JSON, and files as \x… hex), so a
// restore puts back exactly what was there, whatever the time zone of the machine doing it.
//
// File layout, one JSON value per line:
//   {"format":"psna-auditorium-backup","version":1,"created_at":…,"tables":[…]}
//   {"table":"users","columns":["id","full_name",…]}
//   [row values…]                       (one line per row)
//   {"end":true,"counts":{"users":12,…}} (a file without this line is incomplete and is refused)

const FORMAT = 'psna-auditorium-backup';
const VERSION = 1;
const RAW_TEXT = { getTypeParser: () => (value) => value };

// Tables in an order where every table comes after the tables it refers to
async function listTablesInOrder(client) {
  const tables = (await client.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`
  )).rows.map((r) => r.table_name);
  const deps = new Map(tables.map((t) => [t, new Set()]));
  const fks = await client.query(
    `SELECT tc.table_name AS child, ccu.table_name AS parent
     FROM information_schema.table_constraints tc
     JOIN information_schema.constraint_column_usage ccu
       ON tc.constraint_name = ccu.constraint_name AND tc.table_schema = ccu.table_schema
     WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'`
  );
  for (const { child, parent } of fks.rows) {
    if (child !== parent && deps.has(child) && deps.has(parent)) deps.get(child).add(parent);
  }
  const ordered = [];
  const state = new Map();
  const visit = (t) => {
    if (state.get(t) === 'done') return;
    if (state.get(t) === 'visiting') return; // cycle: keep going, FK order is best effort
    state.set(t, 'visiting');
    for (const p of deps.get(t)) visit(p);
    state.set(t, 'done');
    ordered.push(t);
  };
  tables.forEach(visit);
  return ordered;
}

async function listColumns(client, table) {
  return (await client.query(
    `SELECT column_name, data_type FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
    [table]
  )).rows;
}

// Allowed values of the app's enum types (roles, booking statuses), so older values restore too
async function listEnums(client) {
  const res = await client.query(
    `SELECT t.typname, e.enumlabel FROM pg_type t
     JOIN pg_enum e ON e.enumtypid = t.oid
     JOIN pg_namespace n ON n.oid = t.typnamespace
     WHERE n.nspname = 'public' ORDER BY t.typname, e.enumsortorder`
  );
  const enums = {};
  for (const { typname, enumlabel } of res.rows) (enums[typname] = enums[typname] || []).push(enumlabel);
  return enums;
}

const quoteIdent = (name) => `"${String(name).replace(/"/g, '""')}"`;

function writeLine(out, value) {
  const ok = out.write(`${JSON.stringify(value)}\n`);
  return ok ? null : new Promise((resolve) => out.once('drain', resolve));
}

/**
 * Write a full backup of the database to `out` (a writable stream, usually a gzip stream).
 * Uses one read-only snapshot so the copy is consistent even while people use the app.
 * Files are read a few rows at a time so memory stays small on a free server.
 * Returns the row count of each table.
 */
async function writeBackup(pool, out, meta = {}) {
  const client = await pool.connect();
  const counts = {};
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const tables = await listTablesInOrder(client);
    let wait = writeLine(out, {
      format: FORMAT,
      version: VERSION,
      created_at: new Date().toISOString(),
      created_by: meta.createdBy || null,
      source: meta.source || null,
      tables,
      enums: await listEnums(client),
    });
    if (wait) await wait;

    for (const table of tables) {
      const columns = await listColumns(client, table);
      const names = columns.map((c) => c.column_name);
      const hasFiles = columns.some((c) => c.data_type === 'bytea');
      const hasId = names.includes('id');
      const batch = hasFiles ? 4 : 500;
      wait = writeLine(out, { table, columns: names });
      if (wait) await wait;

      const select = `SELECT ${names.map(quoteIdent).join(', ')} FROM ${quoteIdent(table)}`;
      let count = 0;
      if (hasId) {
        let lastId = null;
        for (;;) {
          const res = await client.query({
            text: `${select}${lastId === null ? '' : ' WHERE id > $2'} ORDER BY id LIMIT $1`,
            values: lastId === null ? [batch] : [batch, lastId],
            rowMode: 'array',
            types: RAW_TEXT,
          });
          for (const row of res.rows) {
            wait = writeLine(out, row);
            if (wait) await wait;
          }
          count += res.rows.length;
          if (res.rows.length < batch) break;
          lastId = res.rows[res.rows.length - 1][names.indexOf('id')];
        }
      } else {
        const res = await client.query({ text: select, rowMode: 'array', types: RAW_TEXT });
        for (const row of res.rows) {
          wait = writeLine(out, row);
          if (wait) await wait;
        }
        count = res.rows.length;
      }
      counts[table] = count;
    }

    wait = writeLine(out, { end: true, counts });
    if (wait) await wait;
    await client.query('COMMIT');
    return counts;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Replace ALL data in the database with the contents of a backup.
 * `lines` is an async iterable of text lines from the (already decompressed) file.
 * Runs in one transaction: if anything is wrong, including an incomplete file, nothing changes.
 * The tables must already exist (run autoMigrate first). Returns { counts, skippedColumns }.
 */
async function restoreBackup(pool, lines) {
  // Attach to the line stream before anything is awaited, or the first lines can be missed
  const iterator = lines[Symbol.asyncIterator]();
  const client = await pool.connect();
  const restored = {};
  const skippedColumns = [];
  let header = null;
  let endCounts = null;
  try {
    // Header first: check the file, and add any enum values the backup uses that this database
    // lacks (they must be committed before rows can use them, so this happens outside the transaction)
    let first;
    do {
      first = await iterator.next();
    } while (!first.done && !String(first.value).trim());
    try {
      header = first.done ? null : JSON.parse(String(first.value).trim());
    } catch {
      header = null;
    }
    if (!header || header.format !== FORMAT) throw new Error('This file is not a PSNA auditorium backup.');
    if (header.version > VERSION) throw new Error('This backup was made by a newer version of the app. Update the app first.');
    const have = await listEnums(client);
    for (const [type, labels] of Object.entries(header.enums || {})) {
      if (!have[type]) continue;
      for (const label of labels) {
        if (!have[type].includes(label)) {
          await client.query(`ALTER TYPE ${quoteIdent(type)} ADD VALUE IF NOT EXISTS '${String(label).replace(/'/g, "''")}'`);
        }
      }
    }

    await client.query('BEGIN');
    const tables = await listTablesInOrder(client);
    await client.query(`TRUNCATE ${tables.map(quoteIdent).join(', ')} RESTART IDENTITY CASCADE`);

    let current = null; // { table, insertCols, pick, rows: [] }
    const flush = async () => {
      if (!current || current.rows.length === 0) return;
      const cols = current.insertCols;
      const values = [];
      const tuples = current.rows.map((row) => {
        const ph = current.pick.map((i) => {
          values.push(row[i]);
          return `$${values.length}`;
        });
        return `(${ph.join(', ')})`;
      });
      await client.query(
        `INSERT INTO ${quoteIdent(current.table)} (${cols.map(quoteIdent).join(', ')}) VALUES ${tuples.join(', ')}`,
        values
      );
      restored[current.table] = (restored[current.table] || 0) + current.rows.length;
      current.rows = [];
      current.bytes = 0;
    };

    for await (const rawLine of { [Symbol.asyncIterator]: () => iterator }) {
      const line = rawLine.trim();
      if (!line) continue;
      const value = JSON.parse(line);
      if (Array.isArray(value)) {
        if (!current) throw new Error('The backup file is damaged (row outside a table).');
        if (!current.insertCols.length) continue;
        current.rows.push(value);
        current.bytes += line.length;
        const maxRows = Math.floor(60000 / Math.max(1, current.insertCols.length));
        if (current.rows.length >= maxRows || current.bytes > 8 * 1024 * 1024) await flush();
        continue;
      }
      if (value.table) {
        await flush();
        const existing = tables.includes(value.table) ? (await listColumns(client, value.table)).map((c) => c.column_name) : [];
        if (!existing.length) skippedColumns.push(`${value.table} (whole table: not in this app version)`);
        const pick = [];
        const insertCols = [];
        value.columns.forEach((col, i) => {
          if (existing.includes(col)) {
            pick.push(i);
            insertCols.push(col);
          } else if (existing.length) {
            skippedColumns.push(`${value.table}.${col}`);
          }
        });
        current = { table: value.table, insertCols, pick, rows: [], bytes: 0 };
        restored[value.table] = restored[value.table] || 0;
        continue;
      }
      if (value.end) {
        await flush();
        endCounts = value.counts || {};
        continue;
      }
    }

    if (!endCounts) throw new Error('The backup file is incomplete (the download may have been cut off). Nothing was changed.');
    for (const [table, n] of Object.entries(endCounts)) {
      if (tables.includes(table) && (restored[table] || 0) !== n) {
        throw new Error(`Row count mismatch for ${table}: expected ${n}, restored ${restored[table] || 0}. Nothing was changed.`);
      }
    }

    // Continue numbering after the restored rows
    for (const table of tables) {
      const seqCols = await client.query(
        `SELECT column_name, pg_get_serial_sequence($1, column_name) AS seq
         FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $2`,
        [`public.${quoteIdent(table)}`, table]
      );
      for (const { column_name: col, seq } of seqCols.rows) {
        if (!seq) continue;
        await client.query(
          `SELECT setval($1, COALESCE((SELECT MAX(${quoteIdent(col)}) FROM ${quoteIdent(table)}), 0) + 1, false)`,
          [seq]
        );
      }
    }

    await client.query('COMMIT');
    return { header, counts: restored, skippedColumns };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Record that a backup was taken (used for the "time for a backup" reminder)
async function recordBackup(pool, { userId = null, name = null, role = null, source = 'app', sizeBytes = null, counts = null }) {
  await pool.query(
    `INSERT INTO backup_log (taken_by, taken_by_name, taken_by_role, source, size_bytes, row_counts)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [userId, name, role, source, sizeBytes, counts ? JSON.stringify(counts) : null]
  );
}

const REMINDER_DAYS = 15;

// File name time in Indian time, e.g. 2026-12-10_23-43 (servers usually run on UTC)
function fileStamp(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(date).map((p) => [p.type, p.value])
  );
  return `${parts.year}-${parts.month}-${parts.day}_${parts.hour}-${parts.minute}`;
}

async function getBackupStatus(pool) {
  const res = await pool.query(
    `SELECT created_at, taken_by_name, taken_by_role, source FROM backup_log ORDER BY created_at DESC LIMIT 1`
  );
  const last = res.rows[0] || null;
  const daysSince = last ? Math.floor((Date.now() - new Date(last.created_at).getTime()) / 86400000) : null;
  return {
    reminderDays: REMINDER_DAYS,
    lastBackupAt: last ? last.created_at : null,
    lastBackupBy: last ? last.taken_by_name : null,
    lastBackupRole: last ? last.taken_by_role : null,
    lastBackupSource: last ? last.source : null,
    daysSince,
    due: !last || daysSince >= REMINDER_DAYS,
  };
}

module.exports = { writeBackup, restoreBackup, recordBackup, getBackupStatus, listTablesInOrder, fileStamp, REMINDER_DAYS, FORMAT };
