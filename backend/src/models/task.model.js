const db = require('../config/database');
const { planSelection } = require('../utils/myDay');

const { sqlBusinessDay: DAY, sqlToday } = require('../utils/businessDay');
const { sqlIsLate, FINISHED_STATUSES } = require('../utils/lateTasks');
const TODAY = sqlToday();
const sessionModel = require('./session.model');
const realtime = require('../realtime/io');
const { computeCompletionRate } = require('../utils/kpi');

const TASK_STATUS = {
  DECLARED: 'DECLAREE',
  VALIDATED: 'VALIDEE',
  IN_PROGRESS: 'EN_COURS',
  // Renvoyée par l'admin avec un motif : l'employé doit la corriger.
  TO_REDO: 'A_REPRENDRE',
  DONE: 'TERMINEE',
  CONFIRMED: 'CONFIRMEE',
};

// Ce qu'il faut corriger : { motif, by, at }. Reste visible quand l'employé reprend la tâche (EN_COURS),
// jusqu'à ce qu'elle soit rendue ou réassignée.
const SQL_REDO = `CASE WHEN t.status IN ('A_REPRENDRE', 'EN_COURS') THEN (
              SELECT CASE WHEN h.new_value LIKE 'A_REPRENDRE%' THEN
                       json_build_object('motif', substring(h.new_value from '^A_REPRENDRE \\(motif: (.*)\\)$'),
                                         'by', hu.full_name, 'at', h.changed_at) END
              FROM task_history h LEFT JOIN users hu ON hu.id = h.changed_by
              WHERE h.task_id = t.id AND h.field_changed = 'status' AND h.new_value NOT LIKE 'EN_COURS%'
              ORDER BY h.changed_at DESC LIMIT 1) END AS redo`;

async function findAssignedTasks(userId, { status, priority, deadline, listId } = {}) {
  const conditions = [
    'EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ta.user_id = $1)',
  ];
  const params = [userId];

  if (status) {
    params.push(status);
    conditions.push(`status = $${params.length}`);
  }
  if (priority) {
    params.push(priority);
    conditions.push(`priority = $${params.length}`);
  }
  if (deadline) {
    params.push(deadline);
    conditions.push(`deadline = $${params.length}`);
  }
  if (listId) {
    params.push(listId);
    conditions.push(`list_id = $${params.length}`);
  }

  const result = await db.query(
    `SELECT t.id, t.title, t.description, t.priority, t.status, t.deadline, t.list_id, t.parent_task_id,
            t.created_by, t.created_at, t.client_name, t.client_email, tl.name AS list_name,
            tf.name AS folder_name, ts.name AS space_name,
            EXISTS (SELECT 1 FROM timelog tlog WHERE tlog.task_id = t.id AND tlog.end_time IS NULL)
              AS has_active_session,
            ${SQL_REDO}
     FROM tasks t
     LEFT JOIN task_lists tl ON tl.id = t.list_id
     LEFT JOIN task_folders tf ON tf.id = tl.folder_id
     LEFT JOIN task_spaces ts ON ts.id = tf.space_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY t.deadline ASC`,
    params
  );
  return result.rows;
}

async function findAllTasks({ status, priority, deadline, listId, activeOnly = false } = {}) {
  const conditions = [];
  const params = [];

  if (status) {
    params.push(status);
    conditions.push(`t.status = $${params.length}`);
  }
  if (priority) {
    params.push(priority);
    conditions.push(`t.priority = $${params.length}`);
  }
  if (deadline) {
    params.push(deadline);
    conditions.push(`t.deadline = $${params.length}`);
  }
  if (listId) {
    params.push(listId);
    conditions.push(`t.list_id = $${params.length}`);
  }
  if (activeOnly) {
    conditions.push(`(t.status != 'CONFIRMEE' OR t.updated_at > now() - INTERVAL '5 days')`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const result = await db.query(
    `SELECT t.id, t.title, t.description, t.priority, t.status, t.deadline, t.assigned_to, t.list_id,
            t.parent_task_id, t.client_name, t.client_email, t.updated_at,
            CASE WHEN t.status = 'CONFIRMEE' THEN t.updated_at + INTERVAL '5 days' END AS auto_hide_at,
            u.full_name AS assigned_to_name,
            tl.name AS list_name, tf.id AS folder_id, tf.name AS folder_name, ts.id AS space_id, ts.name AS space_name,
            COALESCE((SELECT json_agg(json_build_object('id', au.id, 'full_name', au.full_name,
                        'has_avatar', EXISTS (SELECT 1 FROM user_avatars uav WHERE uav.user_id = au.id)) ORDER BY au.full_name)
                      FROM task_assignees ta JOIN users au ON au.id = ta.user_id WHERE ta.task_id = t.id), '[]') AS assignees,
            -- Chrono en cours : exposé ici pour que l'admin et l'employé lisent la MÊME source.
            EXISTS (SELECT 1 FROM timelog tlog WHERE tlog.task_id = t.id AND tlog.end_time IS NULL)
              AS has_active_session
     FROM tasks t
     JOIN users u ON u.id = t.assigned_to
     LEFT JOIN task_lists tl ON tl.id = t.list_id
     LEFT JOIN task_folders tf ON tf.id = tl.folder_id
     LEFT JOIN task_spaces ts ON ts.id = tf.space_id
     ${where}
     ORDER BY t.deadline ASC`,
    params
  );
  return result.rows;
}

async function findById(taskId) {
  const result = await db.query(
    `SELECT t.id, t.title, t.description, t.assigned_to, t.created_by, t.priority, t.status,
            t.start_date, t.deadline, t.list_id, t.parent_task_id, t.client_name, t.client_email,
            ${SQL_REDO},
            u.full_name AS assignee_name,
            c.full_name AS creator_name, c.role AS creator_role,
            EXISTS (SELECT 1 FROM user_avatars cav WHERE cav.user_id = c.id) AS creator_has_avatar,
            COALESCE((SELECT json_agg(json_build_object('id', au.id, 'full_name', au.full_name,
                        'has_avatar', EXISTS (SELECT 1 FROM user_avatars uav WHERE uav.user_id = au.id)) ORDER BY au.full_name)
                      FROM task_assignees ta JOIN users au ON au.id = ta.user_id WHERE ta.task_id = t.id), '[]') AS assignees
     FROM tasks t
     LEFT JOIN users u ON u.id = t.assigned_to
     LEFT JOIN users c ON c.id = t.created_by
     WHERE t.id = $1`,
    [taskId]
  );
  return result.rows[0] || null;
}

async function create({
  title,
  description,
  assignedTo,
  assigneeIds,
  createdBy,
  priority,
  deadline,
  startDate,
  listId,
  parentTaskId,
  clientName,
  clientEmail,
  status,
}) {
  const assignees = [...new Set((assigneeIds && assigneeIds.length ? assigneeIds : [assignedTo]).filter(Boolean))];
  const primary = assignees[0] || assignedTo;
  return db.withTransaction(async (client) => {
    const result = await client.query(
      `INSERT INTO tasks (
         title, description, assigned_to, created_by, priority, deadline, start_date, status,
         list_id, parent_task_id, client_name, client_email
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING id, status`,
      [
        title,
        description,
        primary,
        createdBy,
        priority,
        deadline,
        startDate || null,
        status || TASK_STATUS.DECLARED,
        listId || null,
        parentTaskId || null,
        clientName || null,
        clientEmail || null,
      ]
    );
    const task = result.rows[0];
    for (const uid of assignees) {
      await client.query(
        `INSERT INTO task_assignees (task_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [task.id, uid]
      );
    }
    return task;
  });
}

async function getAssignees(taskId) {
  const result = await db.query(
    `SELECT u.id, u.full_name
       FROM task_assignees ta JOIN users u ON u.id = ta.user_id
      WHERE ta.task_id = $1
      ORDER BY u.full_name`,
    [taskId]
  );
  return result.rows;
}

async function isAssignee(taskId, userId) {
  const result = await db.query(
    `SELECT 1 FROM task_assignees WHERE task_id = $1 AND user_id = $2`,
    [taskId, userId]
  );
  return result.rowCount > 0;
}

async function addAssignee(taskId, userId, client = db) {
  await client.query(
    `INSERT INTO task_assignees (task_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
    [taskId, userId]
  );
}

async function removeAssignee(taskId, userId, client = db) {
  await client.query(`DELETE FROM task_assignees WHERE task_id = $1 AND user_id = $2`, [taskId, userId]);
}

async function setAssignees(taskId, userIds, client = db) {
  await client.query(`DELETE FROM task_assignees WHERE task_id = $1`, [taskId]);
  for (const uid of [...new Set(userIds.filter(Boolean))]) {
    await client.query(
      `INSERT INTO task_assignees (task_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [taskId, uid]
    );
  }
}

async function findSubtasks(parentTaskId) {
  const result = await db.query(
    `SELECT id, title, priority, status, deadline
     FROM tasks WHERE parent_task_id = $1 ORDER BY created_at ASC`,
    [parentTaskId]
  );
  return result.rows;
}

async function getTaskDetail(taskId) {
  const taskResult = await db.query(
    `SELECT t.id, t.title, t.description, t.assigned_to, t.created_by, t.priority, t.status,
            t.start_date, t.deadline, t.list_id, t.parent_task_id, t.client_name, t.client_email,
            u.full_name AS assigned_to_name,
            tl.id AS list_id_ref, tl.name AS list_name,
            tf.id AS folder_id, tf.name AS folder_name,
            ts.id AS space_id, ts.name AS space_name
     FROM tasks t
     JOIN users u ON u.id = t.assigned_to
     LEFT JOIN task_lists tl ON tl.id = t.list_id
     LEFT JOIN task_folders tf ON tf.id = tl.folder_id
     LEFT JOIN task_spaces ts ON ts.id = tf.space_id
     WHERE t.id = $1`,
    [taskId]
  );

  const task = taskResult.rows[0];
  if (!task) return null;

  const [subtasks, timeResult] = await Promise.all([
    findSubtasks(taskId),
    db.query('SELECT COALESCE(SUM(duration_seconds), 0)::BIGINT AS total_seconds FROM timelog WHERE task_id = $1', [
      taskId,
    ]),
  ]);

  return {
    id: task.id,
    title: task.title,
    description: task.description,
    assigned_to: task.assigned_to,
    assigned_to_name: task.assigned_to_name,
    priority: task.priority,
    status: task.status,
    start_date: task.start_date,
    deadline: task.deadline,
    client_name: task.client_name,
    client_email: task.client_email,
    breadcrumb: task.space_id
      ? { space: { id: task.space_id, name: task.space_name }, folder: { id: task.folder_id, name: task.folder_name }, list: { id: task.list_id_ref, name: task.list_name } }
      : null,
    subtasks,
    total_duration_seconds: Number(timeResult.rows[0].total_seconds),
  };
}

async function updateStatus(taskId, status, client = db) {
  const result = await client.query(
    `UPDATE tasks SET status = $1, updated_at = now() WHERE id = $2 RETURNING id, status`,
    [status, taskId]
  );
  return result.rows[0];
}

async function updateTask(taskId, { title, description, priority, deadline, startDate }, client = db) {
  const result = await client.query(
    `UPDATE tasks
       SET title = $2, description = $3, priority = $4, deadline = $5,
           start_date = COALESCE($6, start_date), updated_at = now()
     WHERE id = $1
     RETURNING id, title, status`,
    [taskId, title, description ?? null, priority, deadline, startDate ?? null]
  );
  return result.rows[0] || null;
}

async function updateDeadline(taskId, deadline, client = db) {
  const result = await client.query(
    `UPDATE tasks SET deadline = $2, updated_at = now()
     WHERE id = $1
     RETURNING id, deadline::text AS deadline, status`,
    [taskId, deadline]
  );
  return result.rows[0] || null;
}

async function updateDescription(taskId, description, client = db) {
  const result = await client.query(
    `UPDATE tasks SET description = $2, updated_at = now()
     WHERE id = $1
     RETURNING id, description`,
    [taskId, description ?? null]
  );
  return result.rows[0] || null;
}

async function updateAssignee(taskId, assigneeId, client = db) {
  const result = await client.query(
    `UPDATE tasks SET assigned_to = $2, updated_at = now() WHERE id = $1
     RETURNING id, assigned_to, status`,
    [taskId, assigneeId]
  );
  return result.rows[0] || null;
}

async function recordHistory({ taskId, fieldChanged, oldValue, newValue, changedBy }, client = db) {
  await client.query(
    `INSERT INTO task_history (task_id, field_changed, old_value, new_value, changed_by)
     VALUES ($1, $2, $3, $4, $5)`,
    [taskId, fieldChanged, oldValue, newValue, changedBy]
  );
}

async function moveTasks(taskIds, listId, client = db) {
  const { rows } = await client.query(
    `WITH RECURSIVE family AS (
       SELECT id FROM tasks WHERE id = ANY($1::uuid[])
       UNION
       SELECT t.id FROM tasks t JOIN family f ON t.parent_task_id = f.id
     )
     UPDATE tasks SET list_id = $2, updated_at = now()
     WHERE id IN (SELECT id FROM family) AND list_id IS DISTINCT FROM $2
     RETURNING id`,
    [taskIds, listId]
  );
  return rows.map((row) => row.id);
}

async function recordAudit({ userId, action, entityType, entityId, details }, client = db) {
  await client.query(
    `INSERT INTO audit_log (user_id, action, entity_type, entity_id, details)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, action, entityType, entityId, details ? JSON.stringify(details) : null]
  );
  realtime.broadcast('notification:new', { actorId: userId, action, entityType });
}

async function findActiveSessionForEmployee(employeeId) {
  const result = await db.query(
    `SELECT id, task_id, start_time FROM timelog WHERE employee_id = $1 AND end_time IS NULL`,
    [employeeId]
  );
  return result.rows[0] || null;
}

async function findActiveTaskForEmployee(employeeId) {
  const result = await db.query(
    `SELECT tl.task_id, tl.start_time, t.title
       FROM timelog tl
       JOIN tasks t ON t.id = tl.task_id
      WHERE tl.employee_id = $1 AND tl.end_time IS NULL
      LIMIT 1`,
    [employeeId]
  );
  return result.rows[0] || null;
}

async function findActiveSessionForTask(taskId, employeeId) {
  const result = await db.query(
    `SELECT id, start_time FROM timelog WHERE task_id = $1 AND employee_id = $2 AND end_time IS NULL`,
    [taskId, employeeId]
  );
  return result.rows[0] || null;
}

async function startSession(taskId, employeeId, client = db) {
  const result = await client.query(
    `INSERT INTO timelog (task_id, employee_id, start_time)
     VALUES ($1, $2, now())
     RETURNING id, task_id, start_time`,
    [taskId, employeeId]
  );
  return result.rows[0];
}

async function stopSession(sessionId, client = db) {
  const result = await client.query(
    `UPDATE timelog
     SET end_time = now(),
         duration_seconds = EXTRACT(EPOCH FROM (now() - start_time))::INTEGER
     WHERE id = $1
     RETURNING id, task_id, start_time, end_time, duration_seconds`,
    [sessionId]
  );
  return result.rows[0];
}

const SESSION_LOCAL = (param) => `(${param}::timestamptz AT TIME ZONE current_setting('TimeZone'))`;

async function addManualTimelog(taskId, employeeId, startTime, endTime, client = db) {
  const result = await client.query(
    `INSERT INTO timelog (task_id, employee_id, start_time, end_time, duration_seconds)
     VALUES ($1, $2, ${SESSION_LOCAL('$3')}, ${SESSION_LOCAL('$4')},
             EXTRACT(EPOCH FROM ($4::timestamptz - $3::timestamptz))::INTEGER)
     RETURNING id, task_id, start_time, end_time, duration_seconds`,
    [taskId, employeeId, startTime, endTime]
  );
  return result.rows[0];
}

async function findTimelogById(entryId) {
  const result = await db.query('SELECT * FROM timelog WHERE id = $1', [entryId]);
  return result.rows[0] || null;
}

async function updateTimelogEntry(entryId, startTime, endTime) {
  const result = await db.query(
    `UPDATE timelog
        SET start_time = ${SESSION_LOCAL('$2')},
            end_time = ${SESSION_LOCAL('$3')},
            duration_seconds = EXTRACT(EPOCH FROM ($3::timestamptz - $2::timestamptz))::int
      WHERE id = $1
      RETURNING id, task_id, employee_id, start_time, end_time, duration_seconds`,
    [entryId, startTime, endTime]
  );
  return result.rows[0] || null;
}

async function deleteTimelogEntry(entryId) {
  const result = await db.query('DELETE FROM timelog WHERE id = $1 RETURNING id', [entryId]);
  return result.rows[0] || null;
}

async function findTimelogHistory(taskId) {
  const result = await db.query(
    `SELECT tl.id, tl.start_time, tl.end_time, tl.duration_seconds, tl.employee_id,
            u.full_name AS employee_name
       FROM timelog tl
       JOIN users u ON u.id = tl.employee_id
      WHERE tl.task_id = $1
      ORDER BY tl.start_time DESC`,
    [taskId]
  );
  return result.rows;
}

async function findDailySelection(userId, date) {
  const result = await db.query(
    `SELECT s.task_id, s.selected_order, s.validated_at,
            t.title, t.description, t.priority, t.status, t.deadline, t.list_id,
            tl.name AS list_name, tf.name AS folder_name, ts.name AS space_name
     FROM user_daily_selection s
     JOIN tasks t ON t.id = s.task_id
     LEFT JOIN task_lists tl ON tl.id = t.list_id
     LEFT JOIN task_folders tf ON tf.id = tl.folder_id
     LEFT JOIN task_spaces ts ON ts.id = tf.space_id
     WHERE s.user_id = $1 AND s.date = $2
     ORDER BY s.selected_order ASC`,
    [userId, date]
  );
  return result.rows;
}

async function validateDailySelection(userId, date, client = db) {
  const result = await client.query(
    `UPDATE user_daily_selection SET validated_at = now()
     WHERE user_id = $1 AND date = $2`,
    [userId, date]
  );
  return result.rowCount;
}

async function replaceDailySelection(userId, date, taskIds, client = null) {
  const run = async (c) => {
    const previous = await c.query(
      'SELECT task_id, validated_at FROM user_daily_selection WHERE user_id = $1 AND date = $2',
      [userId, date]
    );
    const plan = planSelection(previous.rows, taskIds);
    await c.query('DELETE FROM user_daily_selection WHERE user_id = $1 AND date = $2', [userId, date]);

    if (plan.rows.length > 0) {
      const params = [];
      const placeholders = plan.rows.map((row, i) => {
        params.push(userId, row.task_id, row.selected_order, date, row.validated_at, row.validate_now);
        const o = i * 6;
        return `($${o + 1}, $${o + 2}, $${o + 3}, $${o + 4},
                 COALESCE($${o + 5}::timestamp, CASE WHEN $${o + 6}::boolean THEN now()::timestamp END))`;
      });
      await c.query(
        `INSERT INTO user_daily_selection (user_id, task_id, selected_order, date, validated_at)
         VALUES ${placeholders.join(', ')}`,
        params
      );
    }
    return { wasValidated: plan.wasValidated, added: plan.added };
  };
  return client ? run(client) : db.withTransaction(run);
}

function commentReactionsSql(viewerParam, commentExpr = 'c.id') {
  return `COALESCE((
    SELECT json_agg(json_build_object('emoji', e.emoji, 'count', e.count, 'mine', e.mine, 'users', e.users)
                    ORDER BY e.first_at)
    FROM (
      SELECT r.emoji, COUNT(*)::int AS count, bool_or(r.user_id = ${viewerParam}) AS mine,
             json_agg(json_build_object('id', ru.id, 'name', ru.full_name) ORDER BY r.created_at) AS users,
             MIN(r.created_at) AS first_at
      FROM task_comment_reactions r
      JOIN users ru ON ru.id = r.user_id
      WHERE r.comment_id = ${commentExpr}
      GROUP BY r.emoji
    ) e
  ), '[]'::json)`;
}

async function findComments(taskId, { onlyType, viewerId = null } = {}) {
  const conditions = ['c.task_id = $1'];
  const params = [taskId, viewerId];
  if (onlyType) {
    params.push(onlyType);
    conditions.push(`c.type = $${params.length}`);
  }

  const result = await db.query(
    `SELECT c.id, c.content, c.type, c.is_visible_to_employee, c.created_at, c.edited_at, c.author_id, u.full_name AS author_name,
            EXISTS (SELECT 1 FROM user_avatars ua WHERE ua.user_id = c.author_id) AS has_avatar,
            COALESCE((SELECT json_agg(json_build_object('id', a.id, 'file_name', a.file_name,
                        'file_size', a.file_size, 'file_type', a.file_type) ORDER BY a.created_at)
                      FROM task_attachments a WHERE a.comment_id = c.id), '[]') AS attachments,
            ${commentReactionsSql('$2::uuid')} AS reactions
     FROM task_comments c
     JOIN users u ON u.id = c.author_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY c.created_at ASC`,
    params
  );
  return result.rows;
}

async function createComment({ taskId, authorId, content, type, isVisibleToEmployee }) {
  const result = await db.query(
    `INSERT INTO task_comments (task_id, author_id, content, type, is_visible_to_employee)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, content, type, is_visible_to_employee, created_at, author_id`,
    [taskId, authorId, content, type, isVisibleToEmployee]
  );
  return result.rows[0];
}

async function toggleCommentReaction(commentId, userId, emoji) {
  const removed = await db.query(
    `DELETE FROM task_comment_reactions WHERE comment_id = $1 AND user_id = $2 AND emoji = $3 RETURNING id`,
    [commentId, userId, emoji]
  );
  if (removed.rowCount === 0) {
    await db.query(
      `INSERT INTO task_comment_reactions (comment_id, user_id, emoji) VALUES ($1, $2, $3)
       ON CONFLICT (comment_id, user_id, emoji) DO NOTHING`,
      [commentId, userId, emoji]
    );
  }
  const result = await db.query(`SELECT ${commentReactionsSql('$2::uuid', '$1::uuid')} AS reactions`, [
    commentId,
    userId,
  ]);
  return result.rows[0].reactions;
}

async function findAttachments(taskId) {
  const result = await db.query(
    `SELECT a.id, a.file_name, a.file_size, a.file_type, a.created_at, a.uploaded_by, u.full_name AS uploaded_by_name
     FROM task_attachments a
     JOIN users u ON u.id = a.uploaded_by
     WHERE a.task_id = $1
     ORDER BY a.created_at DESC`,
    [taskId]
  );
  return result.rows;
}

async function findAttachmentById(attachmentId) {
  const result = await db.query('SELECT * FROM task_attachments WHERE id = $1', [attachmentId]);
  return result.rows[0] || null;
}

async function findCommentById(commentId) {
  const result = await db.query(
    'SELECT id, task_id, author_id, type FROM task_comments WHERE id = $1',
    [commentId]
  );
  return result.rows[0] || null;
}

async function findAttachmentsByComment(commentId) {
  const result = await db.query(
    'SELECT id, file_path FROM task_attachments WHERE comment_id = $1',
    [commentId]
  );
  return result.rows;
}

async function updateCommentContent(commentId, content) {
  const result = await db.query(
    `UPDATE task_comments
     SET content = $2, edited_at = now(), updated_at = now()
     WHERE id = $1
     RETURNING id, content, edited_at`,
    [commentId, content]
  );
  return result.rows[0] || null;
}

async function deleteComment(commentId) {
  await db.query('DELETE FROM task_attachments WHERE comment_id = $1', [commentId]);
  await db.query('DELETE FROM task_comments WHERE id = $1', [commentId]);
}

async function createAttachment({ taskId, fileName, filePath, fileSize, fileType, uploadedBy, commentId = null }) {
  const result = await db.query(
    `INSERT INTO task_attachments (task_id, file_name, file_path, file_size, file_type, uploaded_by, comment_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, file_name, file_size, file_type, created_at, uploaded_by, comment_id`,
    [taskId, fileName, filePath, fileSize, fileType, uploadedBy, commentId]
  );
  return result.rows[0];
}

async function deleteAttachment(attachmentId) {
  await db.query('DELETE FROM task_attachments WHERE id = $1', [attachmentId]);
}

async function findLinks(taskId) {
  const result = await db.query(
    `SELECT l.id, l.url, l.created_at, l.added_by, u.full_name AS added_by_name
     FROM task_links l
     LEFT JOIN users u ON u.id = l.added_by
     WHERE l.task_id = $1
     ORDER BY l.created_at DESC`,
    [taskId]
  );
  return result.rows;
}

async function findLinkById(linkId) {
  const result = await db.query('SELECT * FROM task_links WHERE id = $1', [linkId]);
  return result.rows[0] || null;
}

async function createLink({ taskId, url, addedBy }) {
  const result = await db.query(
    `INSERT INTO task_links (task_id, url, added_by) VALUES ($1, $2, $3)
     RETURNING id, url, created_at, added_by`,
    [taskId, url, addedBy]
  );
  return result.rows[0];
}

async function deleteLink(linkId) {
  await db.query('DELETE FROM task_links WHERE id = $1', [linkId]);
}

async function findNote(taskId) {
  const result = await db.query(
    `SELECT n.content, n.updated_at, u.full_name AS updated_by_name
     FROM task_notes n
     LEFT JOIN users u ON u.id = n.updated_by
     WHERE n.task_id = $1`,
    [taskId]
  );
  return result.rows[0] || null;
}

async function saveNote(taskId, content, userId) {
  await db.query(
    `INSERT INTO task_notes (task_id, content, updated_by, updated_at) VALUES ($1, $2, $3, now())
     ON CONFLICT (task_id) DO UPDATE SET content = EXCLUDED.content, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [taskId, content, userId]
  );
  return findNote(taskId);
}

async function deleteNote(taskId) {
  await db.query('DELETE FROM task_notes WHERE task_id = $1', [taskId]);
}

async function deleteTask(taskId, client = db) {
  await client.query('DELETE FROM tasks WHERE id = $1', [taskId]);
}

async function findLateTasks() {
  const result = await db.query(
    `SELECT t.id, t.title, t.priority, t.status, t.deadline, t.assigned_to,
            u.full_name AS assigned_to_name, t.start_date::text AS start_date,
            t.list_id, tl.name AS list_name, tf.id AS folder_id, tf.name AS folder_name,
            ts.id AS space_id, ts.name AS space_name,
            EXISTS (SELECT 1 FROM timelog tlog WHERE tlog.task_id = t.id AND tlog.end_time IS NULL)
              AS has_active_session,
            (${TODAY} - t.deadline) AS days_late
     FROM tasks t
     JOIN users u ON u.id = t.assigned_to
     LEFT JOIN task_lists tl ON tl.id = t.list_id
     LEFT JOIN task_folders tf ON tf.id = tl.folder_id
     LEFT JOIN task_spaces ts ON ts.id = tf.space_id
     WHERE ${sqlIsLate('t')}
     ORDER BY t.deadline ASC`
  );
  return result.rows;
}

// Rappel à la connexion : tâches de l'utilisateur à rendre aujourd'hui (days_late = 0)
// ou déjà en retard (days_late > 0), hors tâches terminées ou confirmées.
async function findDeadlineReminder(userId) {
  const result = await db.query(
    `SELECT t.id, t.title, t.priority, t.status, t.deadline::text AS deadline,
            tl.name AS list_name, tf.name AS folder_name, ts.name AS space_name,
            EXISTS (SELECT 1 FROM timelog tlog WHERE tlog.task_id = t.id AND tlog.end_time IS NULL)
              AS has_active_session,
            (${TODAY} - t.deadline) AS days_late
     FROM tasks t
     LEFT JOIN task_lists tl ON tl.id = t.list_id
     LEFT JOIN task_folders tf ON tf.id = tl.folder_id
     LEFT JOIN task_spaces ts ON ts.id = tf.space_id
     WHERE EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ta.user_id = $1)
       AND t.deadline <= ${TODAY}
       AND t.status <> ALL($2::text[])
     ORDER BY t.deadline ASC,
              CASE t.priority WHEN 'URGENT' THEN 0 WHEN 'HAUTE' THEN 1 WHEN 'NORMALE' THEN 2 ELSE 3 END,
              t.title ASC`,
    [userId, FINISHED_STATUSES]
  );
  return result.rows;
}

async function findTasksForEmployee(userId) {
  const result = await db.query(
    `SELECT t.id, t.title, t.priority, t.status, t.deadline, t.list_id,
            tl.name AS list_name, tf.id AS folder_id, tf.name AS folder_name, ts.id AS space_id, ts.name AS space_name,
            EXISTS (SELECT 1 FROM timelog tlog WHERE tlog.task_id = t.id AND tlog.end_time IS NULL)
              AS has_active_session,
            (SELECT COALESCE(SUM(spent.duration_seconds), 0)::INTEGER FROM timelog spent WHERE spent.task_id = t.id)
              AS time_spent_seconds,
            done.completed_at
     FROM tasks t
     LEFT JOIN task_lists tl ON tl.id = t.list_id
     LEFT JOIN task_folders tf ON tf.id = tl.folder_id
     LEFT JOIN task_spaces ts ON ts.id = tf.space_id
     LEFT JOIN (
       SELECT entity_id, MAX(timestamp) AS completed_at
       FROM audit_log
       WHERE user_id = $1 AND entity_type = 'task' AND action = 'COMPLETE_TASK'
       GROUP BY entity_id
     ) done ON done.entity_id = t.id
     WHERE t.assigned_to = $1
     ORDER BY t.deadline ASC`,
    [userId]
  );
  return result.rows;
}

async function computeEmployeeStats(userId) {
  const taskResult = await db.query(
    `SELECT
       COUNT(*) FILTER (WHERE status = 'CONFIRMEE')::INTEGER AS tasks_confirmed,
       COUNT(*)::INTEGER AS tasks_assigned,
       COUNT(*) FILTER (WHERE ${sqlIsLate()})::INTEGER AS tasks_late
     FROM tasks WHERE assigned_to = $1`,
    [userId]
  );
  const hoursResult = await db.query(
    `SELECT COALESCE(SUM(duration_seconds), 0)::BIGINT AS hours_worked_seconds
     FROM timelog WHERE employee_id = $1`,
    [userId]
  );

  const row = taskResult.rows[0];

  return {
    tasks_confirmed: row.tasks_confirmed,
    tasks_assigned: row.tasks_assigned,
    completion_rate: computeCompletionRate(row.tasks_confirmed, row.tasks_assigned),
    hours_worked_seconds: Number(hoursResult.rows[0].hours_worked_seconds),
    tasks_late: row.tasks_late,
  };
}

async function findRecentAuditForUser(userId, limit = 10) {
  const result = await db.query(
    `SELECT a.action, a.entity_type, a.entity_id, a.timestamp, t.title AS task_title
     FROM audit_log a
     LEFT JOIN tasks t ON a.entity_type = 'task' AND t.id = a.entity_id
     WHERE a.user_id = $1
     ORDER BY a.timestamp DESC
     LIMIT $2`,
    [userId, limit]
  );
  return result.rows;
}

async function computeRealtimeDashboard() {
  const employeesResult = await db.query(
    `SELECT u.id, u.full_name, u.position,
            EXISTS (SELECT 1 FROM user_avatars ua WHERE ua.user_id = u.id) AS has_avatar
     FROM users u WHERE u.role IN ('EMPLOYEE', 'ADMIN') AND u.status = 'ACTIF' ORDER BY u.full_name ASC`
  );

  const statsResult = await db.query(`
    SELECT
      (SELECT COUNT(*) FROM tasks t WHERE t.status = 'EN_COURS'
       AND EXISTS (SELECT 1 FROM timelog tl WHERE tl.task_id = t.id AND tl.end_time IS NULL))::INTEGER AS tasks_in_progress,
      (SELECT COUNT(*) FROM tasks WHERE ${sqlIsLate()})::INTEGER AS tasks_late
  `);

  const employeeIds = employeesResult.rows.map((employee) => employee.id);

  const [todoResult, inProgressResult, doneResult, connectedUserIds] = await Promise.all([
    db.query(
      `SELECT id, assigned_to, title, priority FROM tasks
       WHERE assigned_to = ANY($1::uuid[]) AND status = 'VALIDEE'
         AND EXISTS (SELECT 1 FROM user_daily_selection uds
                     WHERE uds.task_id = tasks.id AND uds.user_id = tasks.assigned_to AND uds.date = ${TODAY})
       ORDER BY deadline ASC`,
      [employeeIds]
    ),
    db.query(
      `SELECT t.id, t.assigned_to, t.title, t.priority, tl.start_time AS session_start_time
       FROM tasks t
       LEFT JOIN timelog tl ON tl.task_id = t.id AND tl.end_time IS NULL
       WHERE t.assigned_to = ANY($1::uuid[]) AND t.status = 'EN_COURS'
         AND EXISTS (SELECT 1 FROM user_daily_selection uds
                     WHERE uds.task_id = t.id AND uds.user_id = t.assigned_to AND uds.date = ${TODAY})`,
      [employeeIds]
    ),
    db.query(
      `SELECT t.id, t.assigned_to, t.title,
              COALESCE((SELECT SUM(duration_seconds) FROM timelog WHERE task_id = t.id), 0)::BIGINT AS total_duration_seconds
       FROM tasks t
       WHERE t.assigned_to = ANY($1::uuid[]) AND t.status IN ('TERMINEE', 'CONFIRMEE')
         AND EXISTS (SELECT 1 FROM user_daily_selection uds
                     WHERE uds.task_id = t.id AND uds.user_id = t.assigned_to AND uds.date = ${TODAY})`,
      [employeeIds]
    ),
    sessionModel.findLiveUserIds(employeeIds),
  ]);

  const connectedIds = new Set(connectedUserIds);

  function groupByAssignee(rows) {
    const map = new Map();
    rows.forEach((row) => {
      if (!map.has(row.assigned_to)) map.set(row.assigned_to, []);
      map.get(row.assigned_to).push(row);
    });
    return map;
  }

  const todoByEmployee = groupByAssignee(todoResult.rows);
  const inProgressByEmployee = groupByAssignee(inProgressResult.rows);
  const doneByEmployee = groupByAssignee(doneResult.rows);

  const employees = employeesResult.rows.map((employee) => ({
    id: employee.id,
    full_name: employee.full_name,
    has_avatar: employee.has_avatar,
    position: employee.position,
    is_connected: connectedIds.has(employee.id),
    todo: (todoByEmployee.get(employee.id) || []).map((row) => ({
      id: row.id,
      title: row.title,
      priority: row.priority,
    })),
    in_progress: (inProgressByEmployee.get(employee.id) || []).map((row) => ({
      id: row.id,
      title: row.title,
      priority: row.priority,
      session_start_time: row.session_start_time,
    })),
    done: (doneByEmployee.get(employee.id) || []).map((row) => ({
      id: row.id,
      title: row.title,
      total_duration_seconds: Number(row.total_duration_seconds),
    })),
  }));

  const stats = statsResult.rows[0];

  return {
    stats: {
      active_employees: connectedIds.size,
      tasks_in_progress: stats.tasks_in_progress,
      tasks_late: stats.tasks_late,
    },
    employees,
  };
}

async function findAuditLog({ entityType, userId, limit = 50 } = {}) {
  const conditions = [];
  const params = [];

  if (entityType) {
    params.push(entityType);
    conditions.push(`a.entity_type = $${params.length}`);
  }
  if (userId) {
    params.push(userId);
    conditions.push(`a.user_id = $${params.length}`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  params.push(limit);

  const result = await db.query(
    `SELECT a.id, a.user_id, u.full_name AS user_name, a.action, a.entity_type, a.entity_id, a.details, a.timestamp
     FROM audit_log a
     LEFT JOIN users u ON u.id = a.user_id
     ${where}
     ORDER BY a.timestamp DESC
     LIMIT $${params.length}`,
    params
  );
  return result.rows;
}

module.exports = {
  TASK_STATUS,
  findAssignedTasks,
  findAllTasks,
  findById,
  create,
  findSubtasks,
  getTaskDetail,
  updateStatus,
  updateTask,
  moveTasks,
  updateDescription,
  updateDeadline,
  updateAssignee,
  getAssignees,
  isAssignee,
  addAssignee,
  removeAssignee,
  setAssignees,
  recordHistory,
  recordAudit,
  findActiveSessionForEmployee,
  findActiveTaskForEmployee,
  findActiveSessionForTask,
  startSession,
  stopSession,
  findTimelogById,
  updateTimelogEntry,
  deleteTimelogEntry,
  findTimelogHistory,
  findDailySelection,
  validateDailySelection,
  replaceDailySelection,
  findComments,
  toggleCommentReaction,
  createComment,
  findCommentById,
  findAttachmentsByComment,
  updateCommentContent,
  deleteComment,
  findAttachments,
  findAttachmentById,
  createAttachment,
  deleteAttachment,
  findLinks,
  findLinkById,
  createLink,
  deleteLink,
  findNote,
  saveNote,
  deleteNote,
  deleteTask,
  addManualTimelog,
  findLateTasks,
  findDeadlineReminder,
  findTasksForEmployee,
  computeEmployeeStats,
  findRecentAuditForUser,
  computeRealtimeDashboard,
  findAuditLog,
};
