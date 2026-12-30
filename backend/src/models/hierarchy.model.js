const db = require('../config/database');
const { sqlIsLate } = require('../utils/lateTasks');
const clientReportModel = require('./clientReport.model');

async function findAllSpaces() {
  const result = await db.query(
    `SELECT id, name, description, created_by, created_at
     FROM task_spaces
     WHERE deleted_at IS NULL
     ORDER BY name ASC`
  );
  return result.rows;
}

async function findSpaceById(id) {
  const result = await db.query(
    `SELECT id, name, description, created_by, created_at, deleted_at, deleted_by
     FROM task_spaces
     WHERE id = $1`,
    [id]
  );
  return result.rows[0] || null;
}

async function createSpace({ name, description, createdBy }) {
  const result = await db.query(
    `INSERT INTO task_spaces (name, description, created_by) VALUES ($1, $2, $3)
     RETURNING id, name, description, created_by, created_at`,
    [name, description || null, createdBy]
  );
  return result.rows[0];
}

async function updateSpace(id, { name, description }) {
  const result = await db.query(
    `UPDATE task_spaces
     SET name = $1, description = $2
     WHERE id = $3 AND deleted_at IS NULL
     RETURNING id, name, description, created_by, created_at`,
    [name, description || null, id]
  );
  return result.rows[0] || null;
}

async function deleteSpace(id, deletedBy) {
  const result = await db.query(
    `UPDATE task_spaces
     SET deleted_at = now(), deleted_by = $2
     WHERE id = $1 AND deleted_at IS NULL
     RETURNING id, name, description, deleted_at`,
    [id, deletedBy]
  );
  return result.rows[0] || null;
}

async function findFoldersBySpace(spaceId) {
  const result = await db.query(
    `SELECT id, space_id, name, created_at
     FROM task_folders
     WHERE space_id = $1 AND deleted_at IS NULL
     ORDER BY name ASC`,
    [spaceId]
  );
  return result.rows;
}

async function findFolderById(id) {
  const result = await db.query(
    `SELECT id, space_id, name, created_at, deleted_at, deleted_by
     FROM task_folders
     WHERE id = $1`,
    [id]
  );
  return result.rows[0] || null;
}

async function createFolder({ spaceId, name }) {
  const result = await db.query(
    `INSERT INTO task_folders (space_id, name) VALUES ($1, $2)
     RETURNING id, space_id, name, created_at`,
    [spaceId, name]
  );
  return result.rows[0];
}

async function updateFolder(id, name) {
  const result = await db.query(
    `UPDATE task_folders
     SET name = $1
     WHERE id = $2 AND deleted_at IS NULL
     RETURNING id, space_id, name, created_at`,
    [name, id]
  );
  return result.rows[0] || null;
}

async function deleteFolder(id, deletedBy) {
  const result = await db.query(
    `UPDATE task_folders
     SET deleted_at = now(), deleted_by = $2
     WHERE id = $1 AND deleted_at IS NULL
     RETURNING id, space_id, name, created_at, deleted_at`,
    [id, deletedBy]
  );
  return result.rows[0] || null;
}

async function findListsByFolder(folderId) {
  const result = await db.query(
    `SELECT id, folder_id, name, objective, created_at
     FROM task_lists
     WHERE folder_id = $1 AND deleted_at IS NULL
     ORDER BY name ASC`,
    [folderId]
  );
  return result.rows;
}

async function findListById(id) {
  const result = await db.query(
    'SELECT id, folder_id, name, created_at, deleted_at, deleted_by FROM task_lists WHERE id = $1',
    [id]
  );
  return result.rows[0] || null;
}

async function createList({ folderId, name, projectId = null }) {
  const result = await db.query(
    `INSERT INTO task_lists (folder_id, name, project_id) VALUES ($1, $2, $3)
     RETURNING id, folder_id, project_id, name, created_at`,
    [folderId, name, projectId]
  );
  return result.rows[0];
}

async function updateList(id, name) {
  const result = await db.query(
    'UPDATE task_lists SET name = $1 WHERE id = $2 RETURNING id, folder_id, name, created_at',
    [name, id]
  );
  return result.rows[0];
}

async function deleteList(id, deletedBy) {
  const result = await db.query(
    `UPDATE task_lists
     SET deleted_at = now(), deleted_by = $2
     WHERE id = $1 AND deleted_at IS NULL
     RETURNING id, folder_id, name, created_at, deleted_at`,
    [id, deletedBy]
  );
  return result.rows[0] || null;
}

async function findActiveListPath(id) {
  const { rows } = await db.query(
    `SELECT l.id, l.name, f.name AS folder_name, s.name AS space_name
     FROM task_lists l
     JOIN task_folders f ON f.id = l.folder_id AND f.deleted_at IS NULL
     JOIN task_spaces s ON s.id = f.space_id AND s.deleted_at IS NULL
     WHERE l.id = $1 AND l.deleted_at IS NULL`,
    [id]
  );
  return rows[0] || null;
}

async function getTree() {
  const result = await db.query(`
    SELECT
      s.id AS space_id, s.name AS space_name, s.is_client_space,
      f.id AS folder_id, f.name AS folder_name,
      l.id AS list_id, l.name AS list_name, l.project_id,
      COALESCE(c.task_count, 0) AS task_count,
      COALESCE(c.declared, 0) AS declared,
      COALESCE(c.todo, 0) AS todo,
      COALESCE(c.in_progress, 0) AS in_progress,
      COALESCE(c.to_redo, 0) AS to_redo,
      COALESCE(c.done, 0) AS done,
      COALESCE(c.confirmed, 0) AS confirmed,
      COALESCE(c.late, 0) AS late
    FROM task_spaces s
    LEFT JOIN task_folders f ON f.space_id = s.id AND f.deleted_at IS NULL
    LEFT JOIN task_lists l ON l.folder_id = f.id AND l.deleted_at IS NULL
    -- Mêmes tâches que la vue d'une liste : les confirmées disparaissent après 5 jours.
    LEFT JOIN LATERAL (
      SELECT COUNT(*)::INTEGER AS task_count,
             COUNT(*) FILTER (WHERE t.status = 'DECLAREE')::INTEGER AS declared,
             COUNT(*) FILTER (WHERE t.status = 'VALIDEE')::INTEGER AS todo,
             COUNT(*) FILTER (WHERE t.status = 'EN_COURS')::INTEGER AS in_progress,
             COUNT(*) FILTER (WHERE t.status = 'A_REPRENDRE')::INTEGER AS to_redo,
             COUNT(*) FILTER (WHERE t.status = 'TERMINEE')::INTEGER AS done,
             COUNT(*) FILTER (WHERE t.status = 'CONFIRMEE')::INTEGER AS confirmed,
             COUNT(*) FILTER (WHERE ${sqlIsLate('t')})::INTEGER AS late
        FROM tasks t
       WHERE t.list_id = l.id
         AND (t.status != 'CONFIRMEE' OR t.updated_at > now() - INTERVAL '5 days')
    ) c ON l.id IS NOT NULL
    WHERE s.deleted_at IS NULL
    ORDER BY s.name ASC, f.name ASC, l.name ASC
  `);

  const spacesById = new Map();

  for (const row of result.rows) {
    if (!spacesById.has(row.space_id)) {
      spacesById.set(row.space_id, {
        id: row.space_id,
        name: row.space_name,
        is_client_space: Boolean(row.is_client_space),
        folders: [],
      });
    }
    const space = spacesById.get(row.space_id);

    if (!row.folder_id) continue;
    let folder = space.folders.find((f) => f.id === row.folder_id);
    if (!folder) {
      folder = { id: row.folder_id, name: row.folder_name, lists: [], projects: [] };
      space.folders.push(folder);
    }

    if (!row.list_id) continue;
    folder.lists.push({
      id: row.list_id,
      name: row.list_name,
      project_id: row.project_id || null,
      task_count: row.task_count,
      late_count: row.late,
      status_counts: {
        DECLAREE: row.declared,
        VALIDEE: row.todo,
        EN_COURS: row.in_progress,
        A_REPRENDRE: row.to_redo,
        TERMINEE: row.done,
        CONFIRMEE: row.confirmed,
      },
    });
  }

  // Projets des espaces clients (niveau entre le client et ses listes), et photo de chaque client.
  const [{ rows: projects }, logoVersions] = await Promise.all([
    db.query(`SELECT id, folder_id, name FROM task_projects WHERE deleted_at IS NULL ORDER BY name ASC`),
    clientReportModel.findLogoVersions(),
  ]);
  const foldersById = new Map();
  for (const space of spacesById.values()) {
    for (const f of space.folders) {
      foldersById.set(f.id, f);
      f.logo_version = logoVersions.get(f.id) || null;
    }
  }
  for (const p of projects) {
    const folder = foldersById.get(p.folder_id);
    if (folder) folder.projects.push({ id: p.id, name: p.name });
  }
  // Une liste dont le projet a été supprimé redevient une liste directe du client.
  for (const folder of foldersById.values()) {
    const ids = new Set(folder.projects.map((p) => p.id));
    for (const list of folder.lists) if (list.project_id && !ids.has(list.project_id)) list.project_id = null;
  }

  return Array.from(spacesById.values());
}

// ---------- Projets (espace clients) ----------

async function findProjectById(id) {
  const { rows } = await db.query(
    'SELECT id, folder_id, name, objective, deleted_at FROM task_projects WHERE id = $1',
    [id]
  );
  return rows[0] || null;
}

async function createProject({ folderId, name }) {
  const { rows } = await db.query(
    `INSERT INTO task_projects (folder_id, name) VALUES ($1, $2)
     RETURNING id, folder_id, name, objective, created_at`,
    [folderId, name]
  );
  return rows[0];
}

async function updateProject(id, name) {
  const { rows } = await db.query(
    `UPDATE task_projects SET name = $2 WHERE id = $1 AND deleted_at IS NULL
     RETURNING id, folder_id, name, objective`,
    [id, name]
  );
  return rows[0] || null;
}

// Les listes du projet restent (elles repassent directement sous le client) : aucune tâche n'est perdue.
async function deleteProject(id, deletedBy) {
  return db.withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE task_projects SET deleted_at = now(), deleted_by = $2
        WHERE id = $1 AND deleted_at IS NULL
        RETURNING id, folder_id, name`,
      [id, deletedBy]
    );
    if (!rows[0]) return null;
    await client.query('UPDATE task_lists SET project_id = NULL WHERE project_id = $1', [id]);
    return rows[0];
  });
}

// ---------- Déplacements ----------

async function moveFolder(id, spaceId) {
  const { rows } = await db.query(
    `UPDATE task_folders SET space_id = $2 WHERE id = $1 AND deleted_at IS NULL
     RETURNING id, space_id, name`,
    [id, spaceId]
  );
  return rows[0] || null;
}

// Un projet change de client avec toutes ses listes (et donc leurs tâches).
async function moveProject(id, folderId) {
  return db.withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE task_projects SET folder_id = $2 WHERE id = $1 AND deleted_at IS NULL
       RETURNING id, folder_id, name`,
      [id, folderId]
    );
    if (!rows[0]) return null;
    await client.query('UPDATE task_lists SET folder_id = $2 WHERE project_id = $1', [id, folderId]);
    return rows[0];
  });
}

async function moveList(id, { folderId, projectId }) {
  const { rows } = await db.query(
    `UPDATE task_lists SET folder_id = $2, project_id = $3 WHERE id = $1 AND deleted_at IS NULL
     RETURNING id, folder_id, project_id, name`,
    [id, folderId, projectId]
  );
  return rows[0] || null;
}

module.exports = {
  findAllSpaces,
  findSpaceById,
  createSpace,
  updateSpace,
  deleteSpace,
  findFoldersBySpace,
  findFolderById,
  createFolder,
  updateFolder,
  deleteFolder,
  findListsByFolder,
  findListById,
  createList,
  updateList,
  deleteList,
  findActiveListPath,
  getTree,
  findProjectById,
  createProject,
  updateProject,
  deleteProject,
  moveFolder,
  moveProject,
  moveList,
};
