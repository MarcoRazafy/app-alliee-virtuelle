const externalUserModel = require('../models/externalUser.model');
const taskModel = require('../models/task.model');
const { isValidEmail } = require('../utils/validators');
const { isUuid } = require('../utils/documentMedia');

const LIMITS = { full_name: 120, company: 120, email: 160, phone: 40, note: 1000 };
const LABELS = { full_name: 'Le nom', company: 'La société', email: 'L’e-mail', phone: 'Le téléphone', note: 'La note' };

function cleanText(value) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const text = String(value).trim();
  return text === '' ? null : text;
}

/**
 * Vérifie ce que l'admin envoie pour un externe.
 * partial = true pour une modification : seules les clés présentes sont prises.
 * Retourne { values, errors } ; values utilise les noms de colonnes.
 */
function parseExternalUserInput(body = {}, { partial = false } = {}) {
  const values = {};
  const errors = [];
  for (const key of ['full_name', 'company', 'email', 'phone', 'note']) {
    if (partial && !Object.prototype.hasOwnProperty.call(body, key)) continue;
    const text = cleanText(body[key]);
    if (text && text.length > LIMITS[key]) errors.push(`${LABELS[key]} dépasse ${LIMITS[key]} caractères`);
    values[key] = text ?? null;
  }
  if ((!partial || 'full_name' in values) && !values.full_name) errors.push('Le nom est obligatoire');
  if (values.email && !isValidEmail(values.email)) errors.push('Adresse e-mail invalide');
  if (Object.prototype.hasOwnProperty.call(body, 'is_active')) {
    if (typeof body.is_active !== 'boolean') errors.push('« is_active » doit valoir true ou false');
    else values.is_active = body.is_active;
  }
  return { values, errors };
}

async function listExternalUsers(req, res, next) {
  try {
    const includeArchived = req.query.archived === '1' || req.query.archived === 'true';
    res.status(200).json(await externalUserModel.list({ includeArchived }));
  } catch (err) {
    next(err);
  }
}

async function createExternalUser(req, res, next) {
  try {
    const { values, errors } = parseExternalUserInput(req.body);
    if (errors.length) return res.status(400).json({ error: errors.join(' · ') });
    const created = await externalUserModel.create({
      fullName: values.full_name,
      company: values.company,
      email: values.email,
      phone: values.phone,
      note: values.note,
      createdBy: req.user.id,
    });
    await taskModel.recordAudit({
      userId: req.user.id,
      action: 'CREATE_EXTERNAL_USER',
      entityType: 'external_user',
      entityId: created.id,
      details: { full_name: created.full_name },
    });
    return res.status(201).json(created);
  } catch (err) {
    return next(err);
  }
}

async function updateExternalUser(req, res, next) {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(404).json({ error: 'Externe introuvable' });
    const { values, errors } = parseExternalUserInput(req.body, { partial: true });
    if (errors.length) return res.status(400).json({ error: errors.join(' · ') });
    const updated = await externalUserModel.update(id, values);
    if (!updated) return res.status(404).json({ error: 'Externe introuvable' });
    await taskModel.recordAudit({
      userId: req.user.id,
      action: 'UPDATE_EXTERNAL_USER',
      entityType: 'external_user',
      entityId: id,
      details: { full_name: updated.full_name, fields: Object.keys(values) },
    });
    return res.status(200).json(updated);
  } catch (err) {
    return next(err);
  }
}

async function addExternalToTask(req, res, next) {
  try {
    const task = isUuid(req.params.id) ? await taskModel.findById(req.params.id) : null;
    if (!task) return res.status(404).json({ error: 'Tâche introuvable' });
    const externalId = req.body?.external_user_id;
    const external = isUuid(externalId) ? await externalUserModel.findById(externalId) : null;
    if (!external) return res.status(400).json({ error: 'Externe introuvable' });
    if (!external.is_active) return res.status(400).json({ error: 'Cet externe est archivé : réactivez-le avant de l’assigner' });

    const added = await externalUserModel.addToTask(task.id, external.id, req.user.id);
    if (!added) return res.status(400).json({ error: 'Cet externe est déjà sur la tâche' });
    await taskModel.recordAudit({
      userId: req.user.id,
      action: 'ADD_EXTERNAL_ASSIGNEE',
      entityType: 'task',
      entityId: task.id,
      details: { title: task.title, external_user_id: external.id, full_name: external.full_name },
    });
    return res.status(200).json({ id: task.id, external_assignees: await externalUserModel.listForTask(task.id) });
  } catch (err) {
    return next(err);
  }
}

async function removeExternalFromTask(req, res, next) {
  try {
    const task = isUuid(req.params.id) ? await taskModel.findById(req.params.id) : null;
    if (!task) return res.status(404).json({ error: 'Tâche introuvable' });
    const externalId = req.params.externalId;
    const removed = isUuid(externalId) ? await externalUserModel.removeFromTask(task.id, externalId) : false;
    if (!removed) return res.status(400).json({ error: "Cet externe n'est pas sur la tâche" });
    await taskModel.recordAudit({
      userId: req.user.id,
      action: 'REMOVE_EXTERNAL_ASSIGNEE',
      entityType: 'task',
      entityId: task.id,
      details: { title: task.title, external_user_id: externalId },
    });
    return res.status(200).json({ id: task.id, external_assignees: await externalUserModel.listForTask(task.id) });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  parseExternalUserInput,
  listExternalUsers,
  createExternalUser,
  updateExternalUser,
  addExternalToTask,
  removeExternalFromTask,
};
