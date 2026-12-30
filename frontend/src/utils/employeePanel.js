// Calculs de la fiche employé (panneau de la vue d'ensemble admin).
import { deadlineInfo } from './deadlineBadge.js';
import { formatHour, mergeSessions } from './teamDay.js';

const FINISHED = ['TERMINEE', 'CONFIRMEE'];

export const TASK_FILTERS = [
  { key: 'all', label: 'Toutes' },
  { key: 'late', label: 'En retard' },
  { key: 'review', label: 'À valider' },
  { key: 'redo', label: 'À reprendre' },
  { key: 'progress', label: 'En cours' },
  { key: 'next', label: 'À venir' },
  { key: 'done', label: 'Terminées' },
];
const GROUP_ORDER = ['review', 'late', 'redo', 'progress', 'next', 'done'];

/** Jours de retard d'une tâche, 0 si elle n'est pas en retard. */
export function lateDays(task, today) {
  if (FINISHED.includes(task.status)) return 0;
  const info = deadlineInfo(task.deadline, today);
  return info?.urgency === 'overdue' ? -info.diffDays : 0;
}

/** Le groupe d'une tâche dans la liste complète : une tâche n'apparaît qu'une fois. */
export function groupOf(task, today) {
  if (task.status === 'TERMINEE' || task.status === 'DECLAREE') return 'review';
  if (task.status === 'CONFIRMEE') return 'done';
  if (lateDays(task, today) > 0) return 'late';
  if (task.status === 'A_REPRENDRE') return 'redo';
  return task.status === 'EN_COURS' ? 'progress' : 'next';
}

function matches(task, filter, today) {
  if (filter === 'late') return lateDays(task, today) > 0;
  if (filter === 'redo') return task.status === 'A_REPRENDRE';
  if (filter === 'progress') return task.status === 'EN_COURS';
  return groupOf(task, today) === filter;
}

/** Les groupes à afficher pour un filtre : [{ key, label, tasks }], sans groupe vide. */
export function taskGroups(tasks, filter, today) {
  const keys = filter === 'all' ? GROUP_ORDER : [filter];
  return keys
    .map((key) => ({
      key,
      label: TASK_FILTERS.find((item) => item.key === key).label,
      tasks: tasks.filter((task) => (filter === 'all' ? groupOf(task, today) === key : matches(task, key, today))),
    }))
    .filter((group) => group.tasks.length > 0);
}

/** Nombre de tâches en retard et ancienneté de la plus vieille. */
export function lateSummary(tasks, today) {
  const days = tasks.map((task) => lateDays(task, today)).filter((value) => value > 0);
  return { count: days.length, oldest: Math.max(0, ...days) };
}

/** Durée lisible : « 2 h 05 », ou « 45 min » en dessous d'une heure. */
export function formatSpan(seconds) {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

/** La journée d'une personne : connexions, chronos du plus récent au plus ancien, et leurs totaux. */
export function personDay(person, day, now) {
  const dayStart = new Date(day.range_start).getTime();
  const total = (items) =>
    items.reduce((sum, item) => sum + Math.max(0, item.end - Math.max(item.start, dayStart)), 0) / 1000;
  const sessions = mergeSessions(person.sessions, now);
  const entries = person.entries
    .map((entry) => ({
      id: entry.id,
      taskId: entry.task_id,
      title: entry.task_title,
      start: new Date(entry.start).getTime(),
      end: entry.end ? new Date(entry.end).getTime() : now,
      running: !entry.end,
    }))
    .sort((a, b) => b.start - a.start);
  return { sessions, entries, connectedSeconds: total(sessions), timerSeconds: total(entries) };
}

/** « en ligne depuis 8h06 », « hors ligne depuis 12h10 » ou « pas en ligne aujourd’hui ». */
export function presenceText(person, sessions) {
  const last = sessions[sessions.length - 1];
  if (person.is_connected) return last?.live ? `en ligne depuis ${formatHour(last.start)}` : 'en ligne';
  return last ? `hors ligne depuis ${formatHour(last.end)}` : 'pas en ligne aujourd’hui';
}

/** « 12h02 », « hier, 16h40 » ou « 28 déc., 9h10 ». */
export function formatMoment(timestamp, now = Date.now()) {
  const date = new Date(timestamp);
  const hour = formatHour(date);
  const midnight = (time) => new Date(time).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(now) - midnight(date)) / 86400000);
  if (days === 0) return hour;
  if (days === 1) return `hier, ${hour}`;
  return `${date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}, ${hour}`;
}
