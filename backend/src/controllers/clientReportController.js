const clientReportModel = require('../models/clientReport.model');
const taskModel = require('../models/task.model');
const {
  buildClientReport,
  reportUnits,
  parseBranding,
  parseLogo,
  decodeLogo,
  parseIndicators,
  parseActionPlan,
} = require('../utils/clientReport');
const { businessDayNow } = require('../utils/businessDay');

const UUID = /^[0-9a-f-]{36}$/i;

function badId(res, id, label) {
  if (UUID.test(String(id || ''))) return false;
  res.status(404).json({ error: `${label} introuvable` });
  return true;
}

async function getReport(req, res, next) {
  try {
    const { id } = req.params;
    if (badId(res, id, 'Client')) return;
    // ?project=<id> : tableau de bord d'un seul projet (ou d'une liste sans projet) de ce client.
    const onlyUnit = req.query.project ? String(req.query.project) : null;
    if (onlyUnit && badId(res, onlyUnit, 'Projet')) return;
    const folder = await clientReportModel.findClientFolder(id);
    if (!folder) return res.status(404).json({ error: 'Client introuvable' });

    const [lists, tasks, clientProjects] = await Promise.all([
      clientReportModel.findProjectsOfClient(id),
      clientReportModel.findTasksOfClient(id),
      clientReportModel.findClientProjects(id),
    ]);
    const today = businessDayNow();
    const report = buildClientReport({ projects: clientProjects, lists, tasks, today, onlyUnit });
    if (onlyUnit && report.projects.length === 0) return res.status(404).json({ error: 'Projet introuvable' });
    const { listUnit } = reportUnits(clientProjects, lists);
    const shownTasks = onlyUnit ? tasks.filter((t) => listUnit.get(t.list_id)?.id === onlyUnit) : tasks;
    const listName = new Map(lists.map((l) => [l.id, l.name]));

    res.status(200).json({
      client: {
        id: folder.id,
        name: folder.name,
        space_id: folder.space_id,
        space_name: folder.space_name,
        is_client_space: folder.is_client_space,
      },
      branding: {
        logo: folder.report_logo,
        brand: folder.report_brand,
        accent: folder.report_accent,
        footer: folder.report_footer,
        texts: folder.report_texts || {},
        logo_size: folder.report_logo_size,
        layout: folder.report_layout || {},
      },
      generated_on: today,
      ...report,
      tasks: shownTasks.map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        deadline: t.deadline,
        waiting_client: t.waiting_client,
        project_id: listUnit.get(t.list_id)?.id || t.list_id,
        project: listUnit.get(t.list_id)?.name || '',
        list_id: t.list_id,
        list: listName.get(t.list_id) || '',
        assigned_to_name: t.assigned_to_name,
        external_names: t.external_names || null,
      })),
    });
  } catch (err) {
    next(err);
  }
}

async function updateBranding(req, res, next) {
  try {
    const { id } = req.params;
    if (badId(res, id, 'Client')) return;
    const parsed = parseBranding(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const updated = await clientReportModel.updateBranding(id, parsed.value);
    if (!updated) return res.status(404).json({ error: 'Client introuvable' });
    await taskModel.recordAudit({
      userId: req.user.id,
      action: 'UPDATE_CLIENT_REPORT_BRANDING',
      entityType: 'task_folder',
      entityId: id,
      details: { brand: updated.report_brand, accent: updated.report_accent, has_logo: Boolean(updated.report_logo) },
    });
    // Le logo n'est pas renvoyé : l'admin vient de l'envoyer, inutile de le retélécharger (connexions lentes).
    res.status(200).json({
      has_logo: Boolean(updated.report_logo),
      brand: updated.report_brand,
      accent: updated.report_accent,
      footer: updated.report_footer,
      texts: updated.report_texts || {},
      logo_size: updated.report_logo_size,
      layout: updated.report_layout || {},
    });
  } catch (err) {
    next(err);
  }
}

// Photo du client (icône dans l'arborescence) : c'est aussi le logo du rapport PDF.
async function getLogo(req, res, next) {
  try {
    const { id } = req.params;
    if (badId(res, id, 'Client')) return;
    const image = decodeLogo(await clientReportModel.findLogo(id));
    if (!image) return res.status(404).json({ error: 'Aucune photo pour ce client' });
    // L'adresse contient la version de l'image (?v=…) : le navigateur peut la garder longtemps.
    res.set({
      'Content-Type': image.type,
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      // Un SVG ouvert seul ne peut exécuter aucun script.
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    });
    res.status(200).send(image.buffer);
  } catch (err) {
    next(err);
  }
}

async function updateLogo(req, res, next) {
  try {
    const { id } = req.params;
    if (badId(res, id, 'Client')) return;
    const parsed = parseLogo(req.body?.logo);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const updated = await clientReportModel.updateLogo(id, parsed.value);
    if (!updated) return res.status(404).json({ error: 'Client introuvable' });
    await taskModel.recordAudit({
      userId: req.user.id,
      action: 'UPDATE_CLIENT_LOGO',
      entityType: 'task_folder',
      entityId: id,
      details: { has_logo: Boolean(parsed.value) },
    });
    res.status(200).json({ logo_version: updated.logo_version });
  } catch (err) {
    next(err);
  }
}

async function setClientSpace(req, res, next) {
  try {
    const { id } = req.params;
    if (badId(res, id, 'Espace')) return;
    if (typeof req.body?.enabled !== 'boolean') {
      return res.status(400).json({ error: 'Le champ enabled (vrai/faux) est requis' });
    }
    const updated = await clientReportModel.setClientSpace(id, req.body.enabled);
    if (!updated) return res.status(404).json({ error: 'Espace introuvable' });
    await taskModel.recordAudit({
      userId: req.user.id,
      action: 'SET_CLIENT_SPACE',
      entityType: 'task_space',
      entityId: id,
      details: { enabled: updated.is_client_space },
    });
    res.status(200).json(updated);
  } catch (err) {
    next(err);
  }
}

async function updateObjective(req, res, next) {
  try {
    const { id } = req.params;
    const isProject = req.params.kind === 'projects';
    if (badId(res, id, 'Projet')) return;
    const raw = req.body?.objective;
    if (raw !== null && typeof raw !== 'string') {
      return res.status(400).json({ error: 'Objectif invalide' });
    }
    const objective = (raw || '').trim();
    if (objective.length > 500) return res.status(400).json({ error: 'Objectif trop long (500 caractères maximum)' });
    const updated = isProject
      ? await clientReportModel.updateProjectObjective(id, objective || null)
      : await clientReportModel.updateObjective(id, objective || null);
    if (!updated) return res.status(404).json({ error: 'Projet introuvable' });
    res.status(200).json(updated);
  } catch (err) {
    next(err);
  }
}

// Tableau « Indicateurs » sous l'objectif : lignes saisies à la main par l'admin.
async function updateIndicators(req, res, next) {
  try {
    const { id } = req.params;
    if (badId(res, id, 'Projet')) return;
    const parsed = parseIndicators(req.body?.indicators);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const kind = req.params.kind === 'projects' ? 'project' : 'list';
    const updated = await clientReportModel.updateIndicators(kind, id, parsed.value);
    if (!updated) return res.status(404).json({ error: 'Projet introuvable' });
    res.status(200).json(updated);
  } catch (err) {
    next(err);
  }
}

// « Plan d'action proposé » en bas du détail d'un projet : texte libre écrit par l'admin.
async function updateActionPlan(req, res, next) {
  try {
    const { id } = req.params;
    if (badId(res, id, 'Projet')) return;
    const parsed = parseActionPlan(req.body?.action_plan);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const kind = req.params.kind === 'projects' ? 'project' : 'list';
    const updated = await clientReportModel.updateActionPlan(kind, id, parsed.value);
    if (!updated) return res.status(404).json({ error: 'Projet introuvable' });
    res.status(200).json(updated);
  } catch (err) {
    next(err);
  }
}

async function setWaiting(req, res, next) {
  try {
    const { id } = req.params;
    if (badId(res, id, 'Tâche')) return;
    if (typeof req.body?.waiting !== 'boolean') {
      return res.status(400).json({ error: 'Le champ waiting (vrai/faux) est requis' });
    }
    const updated = await clientReportModel.setWaitingClient(id, req.body.waiting);
    if (!updated) return res.status(404).json({ error: 'Tâche introuvable' });
    res.status(200).json(updated);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getReport,
  updateBranding,
  getLogo,
  updateLogo,
  setClientSpace,
  updateObjective,
  updateIndicators,
  updateActionPlan,
  setWaiting,
};
