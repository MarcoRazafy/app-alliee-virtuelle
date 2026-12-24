const db = require('../config/database');

async function createConversation({ adminId, sessionId, question, answer, contextData, attachment = null }) {
  const result = await db.query(
    `INSERT INTO ai_conversations (admin_id, session_id, question, answer, context_data, attachment_path, attachment_name, attachment_type)
     VALUES ($1, COALESCE($2, gen_random_uuid()), $3, $4, $5, $6, $7, $8)
     RETURNING id, session_id, question, answer, title, created_at,
               attachment_name, attachment_type, (attachment_path IS NOT NULL) AS has_attachment`,
    [adminId, sessionId || null, question, answer, contextData ? JSON.stringify(contextData) : null,
     attachment?.path || null, attachment?.name || null, attachment?.type || null]
  );
  return result.rows[0];
}

async function findConversations(adminId, limit = 200) {
  const result = await db.query(
    `SELECT id, session_id, question, answer, title, created_at,
            attachment_name, attachment_type, (attachment_path IS NOT NULL) AS has_attachment
     FROM ai_conversations
     WHERE admin_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [adminId, limit]
  );
  return result.rows;
}

async function findSessionHistory(sessionId, adminId, { limit = 8, excludeId = null } = {}) {
  if (!sessionId) return [];
  const params = [sessionId, adminId];
  let where = 'session_id = $1 AND admin_id = $2';
  if (excludeId) {
    params.push(excludeId);
    where += ` AND id <> $${params.length}`;
  }
  params.push(limit);
  const result = await db.query(
    `SELECT question, answer FROM ai_conversations
      WHERE ${where}
      ORDER BY created_at DESC
      LIMIT $${params.length}`,
    params
  );
  return result.rows.reverse();
}

async function findConversationById(id, adminId) {
  const result = await db.query(
    `SELECT * FROM ai_conversations WHERE id = $1 AND admin_id = $2`,
    [id, adminId]
  );
  return result.rows[0] || null;
}

async function deleteConversation(id, adminId) {
  const result = await db.query(
    `DELETE FROM ai_conversations WHERE id = $1 AND admin_id = $2 RETURNING id`,
    [id, adminId]
  );
  return result.rowCount;
}

async function deleteSession(sessionId, adminId) {
  const result = await db.query(
    `DELETE FROM ai_conversations WHERE session_id = $1 AND admin_id = $2 RETURNING id`,
    [sessionId, adminId]
  );
  return result.rowCount;
}

async function updateConversation(id, adminId, { question, answer }) {
  const result = await db.query(
    `UPDATE ai_conversations SET question = $3, answer = $4
     WHERE id = $1 AND admin_id = $2
     RETURNING id, session_id, question, answer, title, created_at,
               attachment_name, attachment_type, (attachment_path IS NOT NULL) AS has_attachment`,
    [id, adminId, question, answer]
  );
  return result.rows[0] || null;
}

async function renameSession(sessionId, adminId, title) {
  const result = await db.query(
    `UPDATE ai_conversations SET title = $3 WHERE session_id = $1 AND admin_id = $2 RETURNING id`,
    [sessionId, adminId, title]
  );
  return result.rowCount;
}

/* Actions proposées par l'assistant (en attente de confirmation) */
const ACTION_COLUMNS = 'id, conversation_id, type, summary, status, result, error, created_at, executed_at';

async function createAction({ userId, conversationId, type, params, summary }) {
  const result = await db.query(
    `INSERT INTO ai_actions (user_id, conversation_id, type, params, summary)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${ACTION_COLUMNS}`,
    [userId, conversationId, type, JSON.stringify(params || {}), summary]
  );
  return result.rows[0];
}

/** L'action avec ses paramètres, seulement si elle appartient à cet utilisateur. */
async function findActionForUser(id, userId) {
  const result = await db.query(`SELECT ${ACTION_COLUMNS}, params FROM ai_actions WHERE id = $1 AND user_id = $2`, [
    id,
    userId,
  ]);
  return result.rows[0] || null;
}

/**
 * Passe une action EN ATTENTE à un nouveau statut. Renvoie null si elle n'était plus en attente
 * (double clic, autre onglet) : on n'exécute jamais deux fois la même action.
 */
async function claimPendingAction(id, userId, status) {
  const result = await db.query(
    `UPDATE ai_actions SET status = $3, executed_at = now()
      WHERE id = $1 AND user_id = $2 AND status = 'PENDING'
      RETURNING ${ACTION_COLUMNS}, params`,
    [id, userId, status]
  );
  return result.rows[0] || null;
}

async function finishAction(id, { status, result = null, error = null }) {
  const res = await db.query(
    `UPDATE ai_actions SET status = $2, result = $3, error = $4, executed_at = now()
      WHERE id = $1 RETURNING ${ACTION_COLUMNS}`,
    [id, status, result ? JSON.stringify(result) : null, error]
  );
  return res.rows[0] || null;
}

/** Une question modifiée : sa proposition d'action en attente n'a plus de sens. */
async function cancelPendingActionsForConversation(conversationId, userId) {
  await db.query(
    `UPDATE ai_actions SET status = 'CANCELLED', executed_at = now()
      WHERE conversation_id = $1 AND user_id = $2 AND status = 'PENDING'`,
    [conversationId, userId]
  );
}

async function findActionsForConversations(conversationIds) {
  if (!conversationIds.length) return [];
  const result = await db.query(
    `SELECT ${ACTION_COLUMNS} FROM ai_actions WHERE conversation_id = ANY($1::uuid[]) ORDER BY created_at ASC`,
    [conversationIds]
  );
  return result.rows;
}

module.exports = {
  createAction,
  findActionForUser,
  claimPendingAction,
  finishAction,
  findActionsForConversations,
  cancelPendingActionsForConversation,
  createConversation,
  findConversations,
  findSessionHistory,
  findConversationById,
  deleteConversation,
  deleteSession,
  updateConversation,
  renameSession,
};
