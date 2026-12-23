import { deadlineInfo, formatDeadlineDate } from './deadlineBadge.js';

export const FINISHED = ['TERMINEE', 'CONFIRMEE'];

export const STATUS_TABS = [
  { value: 'all', label: 'Toutes' },
  { value: 'DECLAREE', label: 'Non validées' },
  { value: 'VALIDEE', label: 'À faire' },
  { value: 'EN_COURS', label: 'En cours' },
  { value: 'A_REPRENDRE', label: 'À reprendre' },
  { value: 'TERMINEE', label: 'Terminées' },
  { value: 'CONFIRMEE', label: 'Confirmées' },
  { value: 'late', label: 'En retard' },
];

export function isLateTask(task, todayYMD) {
  if (!task || FINISHED.includes(task.status)) return false;
  const info = deadlineInfo(task.deadline, todayYMD);
  return Boolean(info && info.diffDays < 0);
}

export function statusCounts(tasks, todayYMD) {
  const counts = {};
  for (const tab of STATUS_TABS) counts[tab.value] = 0;
  for (const task of tasks || []) {
    counts.all += 1;
    const status = task.displayStatus || task.status;
    if (status in counts) counts[status] += 1;
    if (isLateTask(task, todayYMD)) counts.late += 1;
  }
  return counts;
}

export function matchesTab(task, tab, todayYMD) {
  if (!tab || tab === 'all') return true;
  if (tab === 'late') return isLateTask(task, todayYMD);
  return (task.displayStatus || task.status) === tab;
}

export function deadlineCell(task, todayYMD) {
  const info = deadlineInfo(task?.deadline, todayYMD);
  if (!info) return { text: '—', tone: 'none' };
  const date = formatDeadlineDate(info.date, { day: 'numeric', month: 'short' });
  if (FINISHED.includes(task.status)) return { text: date, tone: 'normal' };
  if (info.diffDays < 0) return { text: `${date} · ${Math.abs(info.diffDays)} j de retard`, tone: 'late' };
  if (info.diffDays === 0) return { text: "Aujourd'hui", tone: 'soon' };
  if (info.diffDays === 1) return { text: 'Demain', tone: 'soon' };
  if (info.diffDays <= 3) return { text: `${date} · dans ${info.diffDays} j`, tone: 'soon' };
  return { text: date, tone: 'normal' };
}
