const db = require('../config/database');

async function findClientFolder(folderId) {
  const { rows } = await db.query(
    `SELECT f.id, f.name, f.report_logo, f.report_brand, f.report_accent, f.report_footer, f.report_texts, f.report_logo_size, f.report_layout,
            s.id AS space_id, s.name AS space_name, s.is_client_space
       FROM task_folders f
       JOIN task_spaces s ON s.id = f.space_id AND s.deleted_at IS NULL
      WHERE f.id = $1 AND f.deleted_at IS NULL`,
    [folderId]
  );
  return rows[0] || null;
}

async function findProjectsOfClient(folderId) {
  const { rows } = await db.query(
    `SELECT id, name, objective, indicators, action_plan, project_id
       FROM task_lists
      WHERE folder_id = $1 AND deleted_at IS NULL
      ORDER BY name ASC`,
    [folderId]
  );
  return rows;
}

// Tâches principales des projets du client. Les terminées/confirmées anciennes sortent du rapport
// au bout de 31 jours pour qu'il reste un point d'avancement et non un historique complet.
async function findTasksOfClient(folderId) {
  const { rows } = await db.query(
    `SELECT t.id, t.title, t.status, t.priority, t.deadline::text AS deadline, t.waiting_client, t.list_id,
            u.full_name AS assigned_to_name,
            n.content AS note,
            COALESCE((SELECT json_agg(tl.url ORDER BY tl.created_at)
                        FROM task_links tl WHERE tl.task_id = t.id), '[]'::json) AS links,
            (SELECT string_agg(e.full_name, ', ' ORDER BY lower(e.full_name))
               FROM task_external_assignees tea JOIN external_users e ON e.id = tea.external_user_id
              WHERE tea.task_id = t.id) AS external_names
       FROM tasks t
       JOIN task_lists l ON l.id = t.list_id AND l.deleted_at IS NULL
       LEFT JOIN users u ON u.id = t.assigned_to
       LEFT JOIN task_notes n ON n.task_id = t.id
      WHERE l.folder_id = $1
        AND t.parent_task_id IS NULL
        AND (t.status NOT IN ('TERMINEE', 'CONFIRMEE') OR t.updated_at > now() - INTERVAL '31 days')
      ORDER BY t.deadline ASC, t.title ASC`,
    [folderId]
  );
  return rows;
}

async function findClientProjects(folderId) {
  const { rows } = await db.query(
    `SELECT id, name, objective, indicators, action_plan FROM task_projects
      WHERE folder_id = $1 AND deleted_at IS NULL
      ORDER BY name ASC`,
    [folderId]
  );
  return rows;
}

/** Tableau « Indicateurs » d'un projet (kind 'project') ou d'une liste sans projet (kind 'list'). */
async function updateIndicators(kind, id, indicators) {
  const table = kind === 'project' ? 'task_projects' : 'task_lists';
  const { rows } = await db.query(
    `UPDATE ${table} SET indicators = $2::jsonb
      WHERE id = $1 AND deleted_at IS NULL
      RETURNING id, name, indicators`,
    [id, JSON.stringify(indicators)]
  );
  return rows[0] || null;
}

/** « Plan d'action proposé » d'un projet (kind 'project') ou d'une liste sans projet (kind 'list'). */
async function updateActionPlan(kind, id, actionPlan) {
  const table = kind === 'project' ? 'task_projects' : 'task_lists';
  const { rows } = await db.query(
    `UPDATE ${table} SET action_plan = $2
      WHERE id = $1 AND deleted_at IS NULL
      RETURNING id, name, action_plan`,
    [id, actionPlan]
  );
  return rows[0] || null;
}

async function updateProjectObjective(projectId, objective) {
  const { rows } = await db.query(
    `UPDATE task_projects SET objective = $2
      WHERE id = $1 AND deleted_at IS NULL
      RETURNING id, name, objective`,
    [projectId, objective]
  );
  return rows[0] || null;
}

async function updateBranding(folderId, { logo, brand, accent, footer, texts, logo_size: logoSize, layout }) {
  const { rows } = await db.query(
    `UPDATE task_folders
        SET report_logo = $2, report_brand = $3, report_accent = $4, report_footer = $5, report_texts = $6, report_logo_size = $7,
            report_layout = COALESCE($8::jsonb, report_layout)
      WHERE id = $1 AND deleted_at IS NULL
      RETURNING id, report_logo, report_brand, report_accent, report_footer, report_texts, report_logo_size, report_layout`,
    [folderId, logo, brand, accent, footer, JSON.stringify(texts || {}), logoSize ?? null, layout ? JSON.stringify(layout) : null]
  );
  return rows[0] || null;
}

// Code court qui change quand l'image change : l'arborescence s'en sert pour ne retélécharger la photo qu'au besoin.
const LOGO_VERSION_SQL = `CASE WHEN report_logo IS NULL THEN NULL ELSE left(md5(report_logo), 12) END`;

/** Photo du client seule (arborescence) : les couleurs et textes du rapport ne bougent pas. */
async function updateLogo(folderId, logo) {
  const { rows } = await db.query(
    `UPDATE task_folders SET report_logo = $2
      WHERE id = $1 AND deleted_at IS NULL
      RETURNING id, ${LOGO_VERSION_SQL} AS logo_version`,
    [folderId, logo]
  );
  return rows[0] || null;
}

async function findLogo(folderId) {
  const { rows } = await db.query(
    `SELECT report_logo FROM task_folders WHERE id = $1 AND deleted_at IS NULL`,
    [folderId]
  );
  return rows[0]?.report_logo || null;
}

/** Map id du dossier → version de sa photo, pour les seuls dossiers qui en ont une. */
async function findLogoVersions() {
  const { rows } = await db.query(
    `SELECT id, ${LOGO_VERSION_SQL} AS logo_version
       FROM task_folders
      WHERE report_logo IS NOT NULL AND deleted_at IS NULL`
  );
  return new Map(rows.map((r) => [r.id, r.logo_version]));
}

async function setClientSpace(spaceId, enabled) {
  const { rows } = await db.query(
    `UPDATE task_spaces SET is_client_space = $2
      WHERE id = $1 AND deleted_at IS NULL
      RETURNING id, name, is_client_space`,
    [spaceId, enabled]
  );
  return rows[0] || null;
}

async function updateObjective(listId, objective) {
  const { rows } = await db.query(
    `UPDATE task_lists SET objective = $2
      WHERE id = $1 AND deleted_at IS NULL
      RETURNING id, name, objective`,
    [listId, objective]
  );
  return rows[0] || null;
}

// updated_at n'est pas touché : marquer « en attente » ne doit pas relancer le délai de masquage.
async function setWaitingClient(taskId, waiting) {
  const { rows } = await db.query(
    `UPDATE tasks SET waiting_client = $2
      WHERE id = $1
      RETURNING id, title, waiting_client`,
    [taskId, waiting]
  );
  return rows[0] || null;
}

module.exports = {
  findClientFolder,
  findProjectsOfClient,
  findClientProjects,
  updateProjectObjective,
  updateActionPlan,
  updateIndicators,
  findTasksOfClient,
  updateBranding,
  updateLogo,
  findLogo,
  findLogoVersions,
  setClientSpace,
  updateObjective,
  setWaitingClient,
};
