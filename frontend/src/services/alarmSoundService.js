import api from './api';

export const getAlarmSound = () => api.get('/api/auth/me/alarm-sound').then((res) => res.data);
export const chooseAlarmSound = (sound) => api.put('/api/auth/me/alarm-sound', { sound }).then((res) => res.data);
export const chooseNotificationSound = (sound) => api.put('/api/auth/me/notification-sound', { sound }).then((res) => res.data);
export const getAlarmSoundFile = () => api.get('/api/auth/me/alarm-sound/file', { responseType: 'blob' }).then((res) => res.data);
export const deleteAlarmSoundFile = () => api.delete('/api/auth/me/alarm-sound/file').then((res) => res.data);

export function uploadAlarmSoundFile(file) {
  const payload = new FormData();
  payload.append('file', file);
  return api.post('/api/auth/me/alarm-sound/file', payload).then((res) => res.data);
}

export const ALARM_SOUND_CHANGED = 'alarm-sound:changed';
export const notifyAlarmSoundChanged = () => window.dispatchEvent(new Event(ALARM_SOUND_CHANGED));

export const getReminders = () => api.get('/api/auth/me/reminders').then((res) => res.data);
export const createReminder = (payload) => api.post('/api/auth/me/reminders', payload).then((res) => res.data);
export const toggleReminder = (id, enabled) => api.patch(`/api/auth/me/reminders/${id}`, { enabled }).then((res) => res.data);
export const deleteReminder = (id) => api.delete(`/api/auth/me/reminders/${id}`).then((res) => res.data);
