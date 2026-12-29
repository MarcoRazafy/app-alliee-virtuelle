const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isValidEmail(email) {
  return typeof email === 'string' && EMAIL_REGEX.test(email);
}

function isValidPassword(password) {
  return typeof password === 'string' && password.length >= 8;
}

const TASK_PRIORITIES = ['URGENT', 'HAUTE', 'NORMALE', 'FAIBLE'];

function isValidPriority(priority) {
  return TASK_PRIORITIES.includes(priority);
}

function isValidTitle(title) {
  return typeof title === 'string' && title.trim().length > 0 && title.length < 255;
}

function isFutureDate(dateString) {
  if (!dateString) return false;
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return false;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return date.getTime() > today.getTime();
}

function isTodayOrFuture(dateString) {
  if (!dateString) return false;
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return false;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return date.getTime() >= today.getTime();
}

const MAX_LINK_LENGTH = 2000;

// Lien web d'une tâche : on accepte « www.site.com » (on ajoute https://), mais seulement http(s),
// pour qu'un « javascript: » ne puisse jamais finir dans un href.
function normalizeLink(raw) {
  if (typeof raw !== 'string') return null;
  let value = raw.trim();
  if (!value || value.length > MAX_LINK_LENGTH || /\s/.test(value)) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) value = `https://${value}`;
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost') return null;
  return parsed.href.length > MAX_LINK_LENGTH ? null : parsed.href;
}

module.exports = {
  isValidEmail,
  normalizeLink,
  isValidPassword,
  isValidPriority,
  isValidTitle,
  isFutureDate,
  isTodayOrFuture,
  TASK_PRIORITIES,
};
