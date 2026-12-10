import { businessDayNow } from './businessDay.js';
import { toYMD } from './deadlineRange.js';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86400000;

export function deadlineDateOf(raw) {
  if (!raw) return null;
  const text = String(raw);
  if (DATE_ONLY.test(text)) return text;
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return null;
  return toYMD(date);
}

function utcTime(ymd) {
  const [year, month, day] = ymd.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

export function formatDeadlineDate(ymd, options = {}) {
  if (!ymd) return '';
  return new Date(utcTime(ymd)).toLocaleDateString('fr-FR', { ...options, timeZone: 'UTC' });
}

export function deadlineInfo(raw, todayYMD = businessDayNow()) {
  const date = deadlineDateOf(raw);
  if (!date || !todayYMD) return null;
  const diffDays = Math.round((utcTime(date) - utcTime(todayYMD)) / MS_PER_DAY);

  if (diffDays < 0) return { urgency: 'overdue', label: `Retard ${Math.abs(diffDays)} j`, diffDays, date };
  if (diffDays === 0) return { urgency: 'today', label: "Aujourd'hui", diffDays, date };
  if (diffDays === 1) return { urgency: 'soon', label: 'Demain', diffDays, date };
  if (diffDays <= 3) return { urgency: 'soon', label: `Dans ${diffDays} j`, diffDays, date };
  return { urgency: 'normal', label: formatDeadlineDate(date, { day: 'numeric', month: 'short' }), diffDays, date };
}
