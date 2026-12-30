import { deadlineInfo } from './deadlineBadge.js';

const FINISHED = ['TERMINEE', 'CONFIRMEE'];

const timeOf = (iso) => (iso ? new Date(iso).getTime() : 0);

export function entrySeconds(entry, now = Date.now()) {
  if (entry.running || !entry.end_time) {
    return Math.max(0, Math.round((now - timeOf(entry.start_time)) / 1000));
  }
  return Number(entry.duration_seconds) || 0;
}

export function workedSecondsToday(entries = [], now = Date.now()) {
  return entries.reduce((sum, entry) => sum + entrySeconds(entry, now), 0);
}

// La journée : le temps réellement passé (chrono), puis ce qui reste prévu, puis les échéances du jour.
export function buildTimeline({ entries = [], myDay = [], tasks = [], today, now = Date.now() }) {
  const worked = [...entries]
    .sort((a, b) => timeOf(a.start_time) - timeOf(b.start_time))
    .map((entry) => ({
      key: `entry-${entry.id}`,
      kind: entry.running || !entry.end_time ? 'running' : 'done',
      taskId: entry.task_id,
      title: entry.task_title || 'Tâche',
      start: entry.start_time,
      end: entry.running ? null : entry.end_time,
      seconds: entrySeconds(entry, now),
    }));

  const workedTaskIds = new Set(entries.map((entry) => entry.task_id));
  const planned = myDay
    .map((item) => item.task_data || item)
    .filter((task) => task?.id && !workedTaskIds.has(task.id) && !FINISHED.includes(task.status))
    .map((task) => ({ key: `plan-${task.id}`, kind: 'planned', taskId: task.id, title: task.title }));

  const plannedIds = new Set(planned.map((item) => item.taskId));
  const deadlines = tasks
    .filter((task) => !FINISHED.includes(task.status) && deadlineInfo(task.deadline, today)?.urgency === 'today')
    .filter((task) => !plannedIds.has(task.id))
    .map((task) => ({ key: `due-${task.id}`, kind: 'deadline', taskId: task.id, title: task.title }));

  return [...worked, ...planned, ...deadlines];
}

function byDeadline(a, b) {
  const da = a.deadline ? String(a.deadline) : '9999';
  const db = b.deadline ? String(b.deadline) : '9999';
  return da.localeCompare(db) || String(a.title).localeCompare(String(b.title), 'fr');
}

const COLUMN_OF_STATUS = {
  DECLAREE: 'todo',
  VALIDEE: 'todo',
  A_REPRENDRE: 'todo',
  EN_COURS: 'inProgress',
  TERMINEE: 'review',
};

const isRedo = (task) => task.status === 'A_REPRENDRE';

/** Les tâches par colonne, par échéance ; une tâche renvoyée par l'admin passe en tête de « À faire ». */
export function groupTasksByColumn(tasks = []) {
  const columns = { todo: [], inProgress: [], review: [] };
  tasks.forEach((task) => columns[COLUMN_OF_STATUS[task.status]]?.push(task));
  Object.values(columns).forEach((list) => list.sort((a, b) => isRedo(b) - isRedo(a) || byDeadline(a, b)));
  return columns;
}

/**
 * Ce que fait le dépôt d'une tâche dans une colonne du tableau « Mes tâches ».
 * Seuls les passages que le serveur autorise à un employé sont acceptés :
 * démarrer le chrono (→ En cours) et terminer (En cours ou À reprendre → « À valider » ou « Terminée », au choix de l'employé).
 * Retourne { action: 'start' | 'complete' | null, reason }.
 */
export function boardMove(task, target) {
  const from = COLUMN_OF_STATUS[task?.status];
  if (!from || from === target) return { action: null, reason: null };
  if (target === 'inProgress') {
    if (task.status === 'DECLAREE') {
      return { action: null, reason: 'Cette tâche doit d’abord être validée par l’admin.' };
    }
    return { action: 'start', reason: null };
  }
  if (target === 'review') {
    if (task.status === 'EN_COURS' || isRedo(task)) return { action: 'complete', reason: null };
    return { action: null, reason: 'Démarrez d’abord la tâche : seule une tâche En cours peut être terminée.' };
  }
  return { action: null, reason: 'Une tâche commencée ne peut pas revenir dans « À faire ».' };
}

export function countOverdue(tasks = [], today) {
  return tasks.filter((task) => !FINISHED.includes(task.status) && deadlineInfo(task.deadline, today)?.urgency === 'overdue')
    .length;
}
