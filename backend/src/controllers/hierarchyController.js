const hierarchyModel = require('../models/hierarchy.model');
const taskModel = require('../models/task.model');

function validateName(name) {
  return typeof name === 'string' && name.trim().length > 0 && name.length <= 150;
}

async function listSpaces(req, res, next) {
  try {
    const spaces = await hierarchyModel.findAllSpaces();
    res.status(200).json(spaces);
  } catch (err) {
    next(err);
  }
}

async function getSpacesTree(req, res, next) {
  try {
    const tree = await hierarchyModel.getTree();
    res.status(200).json(tree);
  } catch (err) {
    next(err);
  }
}

async function createSpace(req, res, next) {
  try {
    const { name, description } = req.body;
    if (!validateName(name)) {
      return res.status(400).json({ error: 'Le nom de l’espace est requis (max 150 caractères)' });
    }
    const space = await hierarchyModel.createSpace({ name, description, createdBy: req.user.id });
    await taskModel.recordAudit({
      userId: req.user.id,
      action: 'CREATE_SPACE',
      entityType: 'task_space',
      entityId: space.id,
      details: { name },
    });
    res.status(201).json(space);
  } catch (err) {
    next(err);
  }
}

async function updateSpace(req, res, next) {
  try {
    const { id } = req.params;
    const { name, description } = req.body;
    if (!validateName(name)) {
      return res.status(400).json({ error: 'Le nom de l’espace est requis (max 150 caractères)' });
    }
    const space = await hierarchyModel.findSpaceById(id);
    if (!space || space.deleted_at) {
      return res.status(404).json({ error: 'Espace introuvable' });
    }
    const updated = await hierarchyModel.updateSpace(id, { name, description });
    if (!updated) {
      return res.status(409).json({ error: 'Cet espace a déjà été supprimé' });
    }
    await taskModel.recordAudit({
      userId: req.user.id,
      action: 'UPDATE_SPACE',
      entityType: 'task_space',
      entityId: id,
      details: { name },
    });
    res.status(200).json(updated);
  } catch (err) {
    next(err);
  }
}

async function deleteSpace(req, res, next) {
  try {
    const { id } = req.params;
    const space = await hierarchyModel.findSpaceById(id);
    if (!space || space.deleted_at) {
      return res.status(404).json({ error: 'Espace introuvable' });
    }
    const deleted = await hierarchyModel.deleteSpace(id, req.user.id);
    if (!deleted) {
      return res.status(409).json({ error: 'Cet espace a déjà été supprimé' });
    }
    await taskModel.recordAudit({
      userId: req.user.id,
      action: 'DELETE_SPACE',
      entityType: 'task_space',
      entityId: id,
      details: { name: space.name, hierarchy_preserved: true },
    });
    res.status(200).json({ deleted: true, hierarchy_preserved: true });
  } catch (err) {
    next(err);
  }
}

async function listFolders(req, res, next) {
  try {
    const { space_id: spaceId } = req.query;
    if (!spaceId) {
      return res.status(400).json({ error: 'Le paramètre space_id est requis' });
    }
    const folders = await hierarchyModel.findFoldersBySpace(spaceId);
    res.status(200).json(folders);
  } catch (err) {
    next(err);
  }
}

async function createFolder(req, res, next) {
  try {
    const { name, space_id: spaceId } = req.body;
    if (!validateName(name)) {
      return res.status(400).json({ error: 'Le nom du dossier est requis (max 150 caractères)' });
    }
    if (!spaceId) {
      return res.status(400).json({ error: 'space_id est requis' });
    }
    const space = await hierarchyModel.findSpaceById(spaceId);
    if (!space || space.deleted_at) {
      return res.status(400).json({ error: 'Espace introuvable' });
    }
    const folder = await hierarchyModel.createFolder({ spaceId, name });
    await taskModel.recordAudit({
      userId: req.user.id,
      action: 'CREATE_FOLDER',
      entityType: 'task_folder',
      entityId: folder.id,
      details: { name, space_id: spaceId },
    });
    res.status(201).json(folder);
  } catch (err) {
    next(err);
  }
}

async function updateFolder(req, res, next) {
  try {
    const { id } = req.params;
    const { name } = req.body;
    if (!validateName(name)) {
      return res.status(400).json({ error: 'Le nom du dossier est requis (max 150 caractères)' });
    }
    const folder = await hierarchyModel.findFolderById(id);
    if (!folder || folder.deleted_at) {
      return res.status(404).json({ error: 'Dossier introuvable' });
    }
    const updated = await hierarchyModel.updateFolder(id, name);
    if (!updated) {
      return res.status(409).json({ error: 'Ce dossier a déjà été supprimé' });
    }
    await taskModel.recordAudit({
      userId: req.user.id,
      action: 'UPDATE_FOLDER',
      entityType: 'task_folder',
      entityId: id,
      details: { name },
    });
    res.status(200).json(updated);
  } catch (err) {
    next(err);
  }
}

async function deleteFolder(req, res, next) {
  try {
    const { id } = req.params;
    const folder = await hierarchyModel.findFolderById(id);
    if (!folder || folder.deleted_at) {
      return res.status(404).json({ error: 'Dossier introuvable' });
    }
    const deleted = await hierarchyModel.deleteFolder(id, req.user.id);
    if (!deleted) {
      return res.status(409).json({ error: 'Ce dossier a déjà été supprimé' });
    }
    await taskModel.recordAudit({
      userId: req.user.id,
      action: 'DELETE_FOLDER',
      entityType: 'task_folder',
      entityId: id,
      details: { name: folder.name, projects_preserved: true },
    });
    res.status(200).json({ deleted: true, projects_preserved: true });
  } catch (err) {
    next(err);
  }
}

async function listLists(req, res, next) {
  try {
    const { folder_id: folderId } = req.query;
    if (!folderId) {
      return res.status(400).json({ error: 'Le paramètre folder_id est requis' });
    }
    const lists = await hierarchyModel.findListsByFolder(folderId);
    res.status(200).json(lists);
  } catch (err) {
    next(err);
  }
}

async function createList(req, res, next) {
  try {
    const { name, folder_id: folderId } = req.body;
    if (!validateName(name)) {
      return res.status(400).json({ error: 'Le nom de la liste est requis (max 150 caractères)' });
    }
    if (!folderId) {
      return res.status(400).json({ error: 'folder_id est requis' });
    }
    const folder = await hierarchyModel.findFolderById(folderId);
    if (!folder || folder.deleted_at) {
      return res.status(400).json({ error: 'Dossier introuvable' });
    }
    const projectId = req.body.project_id || null;
    if (projectId) {
      const project = await hierarchyModel.findProjectById(projectId);
      if (!project || project.deleted_at || project.folder_id !== folderId) {
        return res.status(400).json({ error: 'Projet introuvable pour ce client' });
      }
    }
    const list = await hierarchyModel.createList({ folderId, name, projectId });
    await taskModel.recordAudit({
      userId: req.user.id,
      action: 'CREATE_LIST',
      entityType: 'task_list',
      entityId: list.id,
      details: { name, folder_id: folderId },
    });
    res.status(201).json(list);
  } catch (err) {
    next(err);
  }
}

async function updateList(req, res, next) {
  try {
    const { id } = req.params;
    const { name } = req.body;
    if (!validateName(name)) {
      return res.status(400).json({ error: 'Le nom de la liste est requis (max 150 caractères)' });
    }
    const list = await hierarchyModel.findListById(id);
    if (!list) {
      return res.status(404).json({ error: 'Liste introuvable' });
    }
    const updated = await hierarchyModel.updateList(id, name);
    await taskModel.recordAudit({
      userId: req.user.id,
      action: 'UPDATE_LIST',
      entityType: 'task_list',
      entityId: id,
      details: { name },
    });
    res.status(200).json(updated);
  } catch (err) {
    next(err);
  }
}

async function deleteList(req, res, next) {
  try {
    const { id } = req.params;
    const list = await hierarchyModel.findListById(id);
    if (!list || list.deleted_at) {
      return res.status(404).json({ error: 'Projet introuvable' });
    }
    const deleted = await hierarchyModel.deleteList(id, req.user.id);
    if (!deleted) {
      return res.status(409).json({ error: 'Ce projet a déjà été supprimé' });
    }
    await taskModel.recordAudit({
      userId: req.user.id,
      action: 'DELETE_PROJECT',
      entityType: 'task_list',
      entityId: id,
      details: { name: list.name, tasks_preserved: true },
    });
    res.status(200).json({ deleted: true, tasks_preserved: true });
  } catch (err) {
    next(err);
  }
}

const UUID = /^[0-9a-f-]{36}$/i;

async function audit(req, action, entityType, entityId, details) {
  await taskModel.recordAudit({ userId: req.user.id, action, entityType, entityId, details });
}

async function createProject(req, res, next) {
  try {
    const { name, folder_id: folderId } = req.body;
    if (!validateName(name)) return res.status(400).json({ error: 'Le nom du projet est requis (max 150 caractères)' });
    const folder = UUID.test(String(folderId || '')) ? await hierarchyModel.findFolderById(folderId) : null;
    if (!folder || folder.deleted_at) return res.status(400).json({ error: 'Client introuvable' });
    const project = await hierarchyModel.createProject({ folderId, name: name.trim() });
    await audit(req, 'CREATE_CLIENT_PROJECT', 'task_project', project.id, { name, folder_id: folderId });
    res.status(201).json(project);
  } catch (err) {
    next(err);
  }
}

async function updateProject(req, res, next) {
  try {
    const { id } = req.params;
    const { name } = req.body;
    if (!validateName(name)) return res.status(400).json({ error: 'Le nom du projet est requis (max 150 caractères)' });
    const updated = UUID.test(id) ? await hierarchyModel.updateProject(id, name.trim()) : null;
    if (!updated) return res.status(404).json({ error: 'Projet introuvable' });
    await audit(req, 'UPDATE_CLIENT_PROJECT', 'task_project', id, { name });
    res.status(200).json(updated);
  } catch (err) {
    next(err);
  }
}

async function deleteProject(req, res, next) {
  try {
    const { id } = req.params;
    const deleted = UUID.test(id) ? await hierarchyModel.deleteProject(id, req.user.id) : null;
    if (!deleted) return res.status(404).json({ error: 'Projet introuvable' });
    await audit(req, 'DELETE_CLIENT_PROJECT', 'task_project', id, { name: deleted.name, lists_preserved: true });
    res.status(200).json({ deleted: true, lists_preserved: true });
  } catch (err) {
    next(err);
  }
}

async function moveFolder(req, res, next) {
  try {
    const { id } = req.params;
    const spaceId = req.body?.space_id;
    const folder = UUID.test(id) ? await hierarchyModel.findFolderById(id) : null;
    if (!folder || folder.deleted_at) return res.status(404).json({ error: 'Dossier introuvable' });
    const space = UUID.test(String(spaceId || '')) ? await hierarchyModel.findSpaceById(spaceId) : null;
    if (!space || space.deleted_at) return res.status(400).json({ error: 'Espace de destination introuvable' });
    const moved = await hierarchyModel.moveFolder(id, spaceId);
    await audit(req, 'MOVE_FOLDER', 'task_folder', id, { from_space_id: folder.space_id, to_space_id: spaceId });
    res.status(200).json(moved);
  } catch (err) {
    next(err);
  }
}

async function moveProject(req, res, next) {
  try {
    const { id } = req.params;
    const folderId = req.body?.folder_id;
    const project = UUID.test(id) ? await hierarchyModel.findProjectById(id) : null;
    if (!project || project.deleted_at) return res.status(404).json({ error: 'Projet introuvable' });
    const folder = UUID.test(String(folderId || '')) ? await hierarchyModel.findFolderById(folderId) : null;
    if (!folder || folder.deleted_at) return res.status(400).json({ error: 'Client de destination introuvable' });
    const moved = await hierarchyModel.moveProject(id, folderId);
    await audit(req, 'MOVE_CLIENT_PROJECT', 'task_project', id, { from_folder_id: project.folder_id, to_folder_id: folderId });
    res.status(200).json(moved);
  } catch (err) {
    next(err);
  }
}

async function moveList(req, res, next) {
  try {
    const { id } = req.params;
    const folderId = req.body?.folder_id;
    const projectId = req.body?.project_id || null;
    const list = UUID.test(id) ? await hierarchyModel.findListById(id) : null;
    if (!list || list.deleted_at) return res.status(404).json({ error: 'Liste introuvable' });
    const folder = UUID.test(String(folderId || '')) ? await hierarchyModel.findFolderById(folderId) : null;
    if (!folder || folder.deleted_at) return res.status(400).json({ error: 'Destination introuvable' });
    if (projectId) {
      const project = UUID.test(String(projectId)) ? await hierarchyModel.findProjectById(projectId) : null;
      if (!project || project.deleted_at || project.folder_id !== folderId) {
        return res.status(400).json({ error: 'Ce projet n’appartient pas au client choisi' });
      }
    }
    const moved = await hierarchyModel.moveList(id, { folderId, projectId });
    await audit(req, 'MOVE_LIST', 'task_list', id, { to_folder_id: folderId, to_project_id: projectId });
    res.status(200).json(moved);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createProject,
  updateProject,
  deleteProject,
  moveFolder,
  moveProject,
  moveList,
  listSpaces,
  getSpacesTree,
  createSpace,
  updateSpace,
  deleteSpace,
  listFolders,
  createFolder,
  updateFolder,
  deleteFolder,
  listLists,
  createList,
  updateList,
  deleteList,
};
