// Les statuts d'une tâche, dans l'ordre du travail. « tone » donne la couleur (--status-<tone> dans tokens.css).
// TERMINEE : l'employé a fini, l'admin doit vérifier. A_REPRENDRE : l'admin l'a renvoyée. CONFIRMEE : tout est fini.
export const TASK_STATUSES = [
  { value: 'DECLAREE', label: 'Non validée', plural: 'Non validées', tone: 'declared' },
  { value: 'VALIDEE', label: 'À faire', plural: 'À faire', tone: 'todo' },
  { value: 'EN_COURS', label: 'En cours', plural: 'En cours', tone: 'progress' },
  { value: 'A_REPRENDRE', label: 'À reprendre', plural: 'À reprendre', tone: 'redo' },
  { value: 'TERMINEE', label: 'À valider', plural: 'À valider', tone: 'review' },
  { value: 'CONFIRMEE', label: 'Terminée', plural: 'Terminées', tone: 'done' },
];

export const STATUS_PILL = Object.fromEntries(
  TASK_STATUSES.map(({ value, label, tone }) => [value, { label, tone, className: `pill--st pill--st-${tone}` }])
);

/** Une tâche prête à être travaillée : validée, commencée ou renvoyée par l'admin. */
export function isWorkable(task) {
  return ['VALIDEE', 'EN_COURS', 'A_REPRENDRE'].includes(task?.status);
}

export const PRIORITY_LABEL = {
  FAIBLE: 'Faible',
  NORMALE: 'Normale',
  HAUTE: 'Haute',
  URGENT: 'Urgent',
};

export function priorityLabel(priority) {
  return PRIORITY_LABEL[priority] || priority;
}

export const USER_STATUS_LABEL = {
  ACTIF: 'Actif',
  SUSPENDU: 'Suspendu',
  EN_ATTENTE: 'En attente',
  REJETE: 'Refusé',
};

export function userStatusLabel(status) {
  return USER_STATUS_LABEL[status] || status;
}

export function priorityPillClass(priority) {
  return priority === 'URGENT' || priority === 'HAUTE' ? 'pill--progress' : 'pill--todo';
}

export function formatRelativeDeadline(deadline) {
  const date = new Date(deadline);
  const startOfToday = new Date(new Date().toDateString());
  const diffDays = Math.round((date - startOfToday) / 86400000);
  if (diffDays === 0) return "Aujourd'hui";
  if (diffDays === 1) return 'Demain';
  if (diffDays === -1) return 'Hier';
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}

// Statut montré à l'écran : une tâche en cours reste « En cours » même chrono arrêté.
export function displayStatusOf(task) {
  if (!task) return null;
  return task.status;
}

export const FINISHED_STATUSES = ['TERMINEE', 'CONFIRMEE'];

export function isTaskLate(task, todayYMD) {
  if (!task?.deadline) return false;
  if (FINISHED_STATUSES.includes(task.status)) return false;
  return String(task.deadline).slice(0, 10) < todayYMD;
}
