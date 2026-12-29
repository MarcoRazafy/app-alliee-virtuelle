import api from './api';

// Utilisateurs externes : des personnes sans compte, gérées par l'admin.
export function listExternalUsers({ includeArchived = false } = {}) {
  return api
    .get('/api/external-users', { params: includeArchived ? { archived: 1 } : undefined })
    .then((res) => res.data);
}

export function createExternalUser(fields) {
  return api.post('/api/external-users', fields).then((res) => res.data);
}

export function updateExternalUser(id, fields) {
  return api.patch(`/api/external-users/${id}`, fields).then((res) => res.data);
}

export function addExternalToTask(taskId, externalUserId) {
  return api
    .post(`/api/tasks/${taskId}/external-assignees`, { external_user_id: externalUserId })
    .then((res) => res.data);
}

export function removeExternalFromTask(taskId, externalUserId) {
  return api.delete(`/api/tasks/${taskId}/external-assignees/${externalUserId}`).then((res) => res.data);
}
