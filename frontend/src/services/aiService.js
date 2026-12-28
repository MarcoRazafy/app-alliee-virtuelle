import api from './api';

const AI_TIMEOUT = 60000;

export function askAssistant(question, sessionId, file = null) {
  if (file) {
    const form = new FormData();
    form.append('question', question);
    if (sessionId) form.append('session_id', sessionId);
    form.append('file', file);
    return api.post('/api/ai/ask', form, { timeout: AI_TIMEOUT }).then((res) => res.data);
  }
  return api
    .post('/api/ai/ask', { question, session_id: sessionId }, { timeout: AI_TIMEOUT })
    .then((res) => res.data);
}

export function getAiHistory(limit = 200) {
  return api.get('/api/ai/history', { params: { limit } }).then((res) => res.data);
}

export function editConversation(id, question) {
  return api
    .patch(`/api/ai/conversations/${id}`, { question }, { timeout: AI_TIMEOUT })
    .then((res) => res.data);
}

export function deleteConversation(id) {
  return api.delete(`/api/ai/conversations/${id}`).then((res) => res.data);
}

export function renameSession(sessionId, title) {
  return api.patch(`/api/ai/sessions/${sessionId}`, { title }).then((res) => res.data);
}

export function deleteSession(sessionId) {
  return api.delete(`/api/ai/sessions/${sessionId}`).then((res) => res.data);
}

export function getConversationAttachmentBlob(id) {
  return api.get(`/api/ai/conversations/${id}/attachment`, { responseType: 'blob' }).then((res) => res.data);
}

/** Exécute une action proposée par l'assistant (après clic sur « Confirmer »). */
export function confirmAction(id) {
  return api.post(`/api/ai/actions/${id}/confirm`, {}, { timeout: AI_TIMEOUT }).then((res) => res.data);
}

export function cancelAction(id) {
  return api.post(`/api/ai/actions/${id}/cancel`).then((res) => res.data);
}

/** Utilisation de l'API Gemini (admin) entre deux journées AAAA-MM-JJ. */
export function getGeminiUsage(from, to) {
  return api.get('/api/ai/usage', { params: { from, to } }).then((res) => res.data);
}

/** Jauge de la limite Gemini du jour (admin). */
export function getGeminiQuota() {
  return api.get('/api/ai/quota').then((res) => res.data);
}
