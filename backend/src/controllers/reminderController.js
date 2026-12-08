const db = require('../config/database');

const MAX_REMINDERS = 10;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const COLUMNS = 'id, kind, label, at_time, after_minutes, enabled';

function readReminder(body) {
  const kind = body?.kind;
  const label = typeof body?.label === 'string' ? body.label.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  if (!label) return { error: 'Donnez un nom au rappel.' };
  if (kind === 'time') {
    if (!TIME_RE.test(String(body.at_time || ''))) return { error: 'Heure invalide (format HH:MM).' };
    return { kind, label, at_time: body.at_time, after_minutes: null };
  }
  if (kind === 'worked') {
    const minutes = Number(body.after_minutes);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 24 * 60) return { error: 'Durée invalide (entre 1 min et 24 h).' };
    return { kind, label, at_time: null, after_minutes: minutes };
  }
  return { error: 'Type de rappel inconnu.' };
}

async function list(req, res, next) {
  try {
    const { rows } = await db.query(`SELECT ${COLUMNS} FROM user_reminders WHERE user_id = $1 ORDER BY created_at`, [req.user.id]);
    return res.status(200).json(rows);
  } catch (err) {
    return next(err);
  }
}

async function create(req, res, next) {
  try {
    const reminder = readReminder(req.body);
    if (reminder.error) return res.status(400).json({ error: reminder.error });
    const count = (await db.query('SELECT count(*)::int AS n FROM user_reminders WHERE user_id = $1', [req.user.id])).rows[0].n;
    if (count >= MAX_REMINDERS) return res.status(400).json({ error: `${MAX_REMINDERS} rappels au plus.` });
    const { rows } = await db.query(
      `INSERT INTO user_reminders (user_id, kind, label, at_time, after_minutes) VALUES ($1, $2, $3, $4, $5) RETURNING ${COLUMNS}`,
      [req.user.id, reminder.kind, reminder.label, reminder.at_time, reminder.after_minutes]
    );
    return res.status(201).json(rows[0]);
  } catch (err) {
    return next(err);
  }
}

async function toggle(req, res, next) {
  try {
    if (typeof req.body?.enabled !== 'boolean') return res.status(400).json({ error: 'enabled doit être vrai ou faux.' });
    const { rows } = await db.query(
      `UPDATE user_reminders SET enabled = $3 WHERE id::text = $1 AND user_id = $2 RETURNING ${COLUMNS}`,
      [req.params.id, req.user.id, req.body.enabled]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Rappel introuvable' });
    return res.status(200).json(rows[0]);
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const { rowCount } = await db.query('DELETE FROM user_reminders WHERE id::text = $1 AND user_id = $2', [req.params.id, req.user.id]);
    if (!rowCount) return res.status(404).json({ error: 'Rappel introuvable' });
    return res.status(200).json({ deleted: true });
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, create, toggle, remove };
