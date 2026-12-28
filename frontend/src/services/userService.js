import api from './api';

export function getUsers() {
  return api.get('/api/users/directory').then((res) => res.data);
}

export function getTodayBirthdays() {
  return api.get('/api/users/birthdays/today').then((res) => res.data);
}

export function getAllUsers(filters = {}) {
  return api.get('/api/users', { params: filters }).then((res) => res.data);
}

export function getPendingUsers() {
  return api.get('/api/users/pending').then((res) => res.data);
}

export function getUserDetail(id) {
  return api.get(`/api/users/${id}/detail`).then((res) => res.data);
}

export function getUserNotes(id) {
  return api.get(`/api/users/${id}/notes`).then((res) => res.data);
}

export function createUserNote(id, content) {
  return api.post(`/api/users/${id}/notes`, { content }).then((res) => res.data);
}

export function deleteUserNote(id, noteId) {
  return api.delete(`/api/users/${id}/notes/${noteId}`).then((res) => res.data);
}

export function approveUser(id) {
  return api.post(`/api/users/${id}/approve`).then((res) => res.data);
}

export function rejectUser(id, motif) {
  return api.post(`/api/users/${id}/reject`, { motif }).then((res) => res.data);
}

export function suspendUser(id) {
  return api.post(`/api/users/${id}/suspend`).then((res) => res.data);
}

export function ringUser(id) {
  return api.post(`/api/users/${id}/ring`).then((res) => res.data);
}

export function activateUser(id) {
  return api.post(`/api/users/${id}/activate`).then((res) => res.data);
}

export function promoteUser(id) {
  return api.post(`/api/users/${id}/promote`).then((res) => res.data);
}

export function setTimeEditAccess(id, enabled) {
  return api.put(`/api/users/${id}/time-edit-access`, { enabled }).then((res) => res.data);
}

export function setAllTasksAccess(id, enabled) {
  return api.put(`/api/users/${id}/all-tasks-access`, { enabled }).then((res) => res.data);
}
