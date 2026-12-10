export const REMINDER_PENDING_KEY = 'deadline-reminder:pending';

export function markReminderPending(storage) {
  try {
    storage.setItem(REMINDER_PENDING_KEY, '1');
  } catch {
  }
}

export function consumeReminderPending(storage) {
  try {
    if (storage.getItem(REMINDER_PENDING_KEY) !== '1') return false;
    storage.removeItem(REMINDER_PENDING_KEY);
    return true;
  } catch {
    return false;
  }
}

export function hasReminderContent(data) {
  return Boolean(data && ((data.today?.length || 0) > 0 || (data.late?.length || 0) > 0));
}

export function taskLocation(task) {
  return [task?.space_name, task?.folder_name, task?.list_name].filter(Boolean).join(' › ');
}

export function lateLabel(daysLate) {
  const days = Number(daysLate) || 0;
  if (days <= 0) return '';
  return `En retard de ${days} jour${days > 1 ? 's' : ''}`;
}

export function formatDueDate(ymd) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ''));
  if (!match) return '';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
}

function countTasks(count) {
  return `${count} tâche${count > 1 ? 's' : ''}`;
}

export function reminderSummary(todayCount, lateCount) {
  const parts = [];
  if (todayCount > 0) {
    parts.push(`${countTasks(todayCount)} ${todayCount > 1 ? 'sont' : 'est'} à rendre aujourd’hui`);
  }
  if (lateCount > 0) {
    const late = `${lateCount > 1 ? 'ont' : 'a'} dépassé ${lateCount > 1 ? 'leur' : 'son'} échéance`;
    parts.push(todayCount > 0 ? `${lateCount} ${late}` : `${countTasks(lateCount)} ${late}`);
  }
  return parts.length ? `${parts.join(' et ')}.` : '';
}
