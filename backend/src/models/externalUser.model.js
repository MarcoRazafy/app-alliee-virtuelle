const db = require('../config/database');

// Colonnes vues par l'admin (page de gestion et liste « Ajouter / transférer à… »).
const ADMIN_COLUMNS = `e.id, e.full_name, e.company, e.email, e.phone, e.note, e.is_active, e.created_at, e.updated_at`;

// Les tâches « encore ouvertes » d'un externe : utile pour savoir s'il est encore sollicité.
const OPEN_TASKS_COUNT = `(
  SELECT count(*)::int
    FROM task_external_assignees tea
    JOIN tasks t ON t.id = tea.task_id
   WHERE tea.external_user_id = e.id AND t.status NOT IN ('TERMINEE', 'CONFIRMEE')
) AS open_tasks`;

async function list({ includeArchived = false } = {}) {
  const { rows } = await db.query(
    `SELECT ${ADMIN_COLUMNS}, ${OPEN_TASKS_COUNT}
       FROM external_users e
      WHERE ($1::boolean OR e.is_active)
      ORDER BY e.is_active DESC, lower(e.full_name) ASC`,
    [includeArchived]
  );
  return rows;
}

async function findById(id) {
  const { rows } = await db.query(
    `SELECT ${ADMIN_COLUMNS}, ${OPEN_TASKS_COUNT} FROM external_users e WHERE e.id = $1`,
    [id]
  );
  return rows[0] || null;
}

async function create({ fullName, company, email, phone, note, createdBy }) {
  const { rows } = await db.query(
    `INSERT INTO external_users (full_name, company, email, phone, note, created_by)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`,
    [fullName, company, email, phone, note, createdBy]
  );
  return findById(rows[0].id);
}

// fields : uniquement les clés envoyées (full_name, company, email, phone, note, is_active).
async function update(id, fields) {
  const allowed = ['full_name', 'company', 'email', 'phone', 'note', 'is_active'];
  const keys = allowed.filter((key) => Object.prototype.hasOwnProperty.call(fields, key));
  if (keys.length === 0) return findById(id);
  const sets = keys.map((key, index) => `${key} = $${index + 2}`);
  const { rowCount } = await db.query(
    `UPDATE external_users SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`,
    [id, ...keys.map((key) => fields[key])]
  );
  return rowCount ? findById(id) : null;
}

// Ce que tout le monde voit sur une tâche : le nom et la société, jamais le contact.
async function listForTask(taskId) {
  const { rows } = await db.query(
    `SELECT e.id, e.full_name, e.company, e.is_active
       FROM task_external_assignees tea
       JOIN external_users e ON e.id = tea.external_user_id
      WHERE tea.task_id = $1
      ORDER BY lower(e.full_name) ASC`,
    [taskId]
  );
  return rows;
}

async function addToTask(taskId, externalUserId, addedBy) {
  const { rowCount } = await db.query(
    `INSERT INTO task_external_assignees (task_id, external_user_id, added_by)
     VALUES ($1, $2, $3)
     ON CONFLICT DO NOTHING`,
    [taskId, externalUserId, addedBy]
  );
  return rowCount > 0;
}

async function removeFromTask(taskId, externalUserId) {
  const { rowCount } = await db.query(
    `DELETE FROM task_external_assignees WHERE task_id = $1 AND external_user_id = $2`,
    [taskId, externalUserId]
  );
  return rowCount > 0;
}

module.exports = { list, findById, create, update, listForTask, addToTask, removeFromTask };
