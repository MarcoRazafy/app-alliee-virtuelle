import api from './api';

export function getSpacesTree() {
  return api.get('/api/spaces/tree').then((res) => res.data);
}

export function getSpaces() {
  return api.get('/api/spaces').then((res) => res.data);
}

export function createSpace(payload) {
  return api.post('/api/spaces', payload).then((res) => res.data);
}

export function updateSpace(id, payload) {
  return api.put(`/api/spaces/${id}`, payload).then((res) => res.data);
}

export function deleteSpace(id) {
  return api.delete(`/api/spaces/${id}`).then((res) => res.data);
}

export function getFolders(spaceId) {
  return api.get('/api/folders', { params: { space_id: spaceId } }).then((res) => res.data);
}

export function createFolder(payload) {
  return api.post('/api/folders', payload).then((res) => res.data);
}

export function updateFolder(id, name) {
  return api.put(`/api/folders/${id}`, { name }).then((res) => res.data);
}

export function deleteFolder(id) {
  return api.delete(`/api/folders/${id}`).then((res) => res.data);
}

export function getLists(folderId) {
  return api.get('/api/lists', { params: { folder_id: folderId } }).then((res) => res.data);
}

export function createList(payload) {
  return api.post('/api/lists', payload).then((res) => res.data);
}

export function updateList(id, name) {
  return api.put(`/api/lists/${id}`, { name }).then((res) => res.data);
}

export function deleteList(id) {
  return api.delete(`/api/lists/${id}`).then((res) => res.data);
}

// Rapport « État des projets » d'un client (dossier d'un espace clients).
// projectId (facultatif) : tableau de bord d'un seul projet de ce client.
export function getClientReport(folderId, projectId = null) {
  const params = projectId ? { project: projectId } : undefined;
  return api.get(`/api/client-reports/folders/${folderId}`, { params }).then((res) => res.data);
}

export function saveClientBranding(folderId, branding) {
  // Le logo peut peser jusqu'à 400 Ko : on laisse 30 s (au lieu de 10) aux connexions lentes.
  return api.put(`/api/client-reports/folders/${folderId}/branding`, branding, { timeout: 30000 }).then((res) => res.data);
}

// Photo du client (icône de l'arborescence), qui est aussi le logo du rapport PDF. null la retire.
export function saveClientLogo(folderId, logo) {
  return api.put(`/api/client-reports/folders/${folderId}/logo`, { logo }, { timeout: 30000 }).then((res) => res.data);
}

// La version dans l'adresse laisse le navigateur garder l'image tant qu'elle ne change pas.
export function getClientLogoBlob(folderId, version) {
  return api
    .get(`/api/client-reports/folders/${folderId}/logo`, { params: { v: version }, responseType: 'blob' })
    .then((res) => res.data);
}

export function setClientSpace(spaceId, enabled) {
  return api.put(`/api/client-reports/spaces/${spaceId}`, { enabled }).then((res) => res.data);
}

// kind : 'project' (vrai projet) ou 'list' (liste sans projet).
export function saveProjectObjective(id, objective, kind = 'list') {
  const path = kind === 'project' ? 'projects' : 'lists';
  return api.put(`/api/client-reports/${path}/${id}/objective`, { objective }).then((res) => res.data);
}

// Tableau « Indicateurs » sous l'objectif : [{ label, done, target }].
export function saveProjectIndicators(id, indicators, kind = 'list') {
  const path = kind === 'project' ? 'projects' : 'lists';
  return api.put(`/api/client-reports/${path}/${id}/indicators`, { indicators }).then((res) => res.data);
}

// « Plan d'action proposé » en bas du détail d'un projet : texte libre (null ou vide l'efface).
export function saveProjectActionPlan(id, actionPlan, kind = 'list') {
  const path = kind === 'project' ? 'projects' : 'lists';
  return api.put(`/api/client-reports/${path}/${id}/action-plan`, { action_plan: actionPlan }).then((res) => res.data);
}

export function setTaskWaitingClient(taskId, waiting) {
  return api.put(`/api/client-reports/tasks/${taskId}/waiting`, { waiting }).then((res) => res.data);
}

// Projets d'un client (espace clients) : Client › Projet › Liste(s).
export function createClientProject(payload) {
  return api.post('/api/client-projects', payload).then((res) => res.data);
}

export function updateClientProject(id, name) {
  return api.put(`/api/client-projects/${id}`, { name }).then((res) => res.data);
}

export function deleteClientProject(id) {
  return api.delete(`/api/client-projects/${id}`).then((res) => res.data);
}

// Déplacements dans l'arborescence.
export function moveFolder(id, spaceId) {
  return api.put(`/api/folders/${id}/move`, { space_id: spaceId }).then((res) => res.data);
}

export function moveClientProject(id, folderId) {
  return api.put(`/api/client-projects/${id}/move`, { folder_id: folderId }).then((res) => res.data);
}

export function moveList(id, folderId, projectId = null) {
  return api.put(`/api/lists/${id}/move`, { folder_id: folderId, project_id: projectId }).then((res) => res.data);
}
