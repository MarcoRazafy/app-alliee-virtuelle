// Mise en page du rapport client : mise en forme des textes, éléments retirés et textes réécrits.
// Chaque élément a une clé : « title », « project:<id> », « task:<id>:note »…
// « all:task-note » vise toutes les notes de tâche à la fois.

export const TEXT_SIZE = { min: 8, max: 96 };
const UPCOMING_LIMIT = 4;

/** Groupe d'un élément répété : « task:<id>:title » → « all:task-title » ; null pour un élément unique. */
export function groupOf(key) {
  const parts = String(key).split(':');
  if (parts.length !== 3) return null;
  // « ind-a1b2-label » (ligne d'indicateur) et « link2 » : le numéro ne compte pas.
  const name = parts[2].replace(/^ind-[a-z0-9]+/, 'ind').replace(/\d+$/, '');
  return `all:${parts[0]}-${name}`;
}

/** Petit code stable d'une ligne d'indicateur : il suit son nom, pas sa position. */
export function rowCode(label) {
  let h = 5381;
  for (const c of String(label)) h = ((h * 33) ^ c.codePointAt(0)) >>> 0;
  return h.toString(36);
}

export function isHidden(hidden, key) {
  if (hidden.includes(key)) return true;
  const group = groupOf(key);
  return group !== null && hidden.includes(group);
}

/** Texte réécrit pour ce rapport ; si le texte d'origine a changé depuis, c'est lui qui est montré. */
export function rewritten(rewrites, key, value) {
  const own = rewrites[key];
  return own && own.from === value ? own.text : value;
}

export function resolveStyle(styles, key) {
  const group = groupOf(key);
  return { ...(group && styles[group]), ...styles[key] };
}

/** Mise en forme → style React ; undefined s'il n'y a rien à changer. */
export function toCss(style) {
  const css = {};
  if (style.b !== undefined) css.fontWeight = style.b ? 700 : 400;
  if (style.i !== undefined) css.fontStyle = style.i ? 'italic' : 'normal';
  if (style.u !== undefined || style.s !== undefined) {
    css.textDecorationLine = [style.u && 'underline', style.s && 'line-through'].filter(Boolean).join(' ') || 'none';
  }
  if (style.color) css.color = style.color;
  if (style.size) css.fontSize = style.size;
  return Object.keys(css).length > 0 ? css : undefined;
}

function putStyle(styles, key, style) {
  const clean = Object.fromEntries(Object.entries(style).filter(([, v]) => v !== undefined));
  const next = { ...styles };
  if (Object.keys(clean).length > 0) next[key] = clean;
  else delete next[key];
  return next;
}

/** Change la mise en forme d'un texte ; all : de tous les textes du même genre (leurs réglages à part sont remplacés). */
export function patchStyle(styles, key, patch, all = false) {
  const group = all ? groupOf(key) : null;
  if (!group) return putStyle(styles, key, { ...styles[key], ...patch });
  let next = styles;
  const erase = Object.fromEntries(Object.keys(patch).map((name) => [name, undefined]));
  for (const other of Object.keys(styles)) {
    if (groupOf(other) === group) next = putStyle(next, other, { ...next[other], ...erase });
  }
  return putStyle(next, group, { ...next[group], ...patch });
}

function byDeadline(a, b) {
  return String(a.deadline || '').localeCompare(String(b.deadline || ''));
}

/**
 * Rapport sans les projets ni les tâches retirés : les chiffres sont recomptés, pour que
 * le client ne lise pas « 20 tâches » au-dessus d'une liste de 15.
 * keepProject : id du projet dont on regarde le tableau de bord (il reste, même retiré du rapport du client).
 */
export function visibleReport(report, hidden, keepProject = null) {
  const gone = new Set(hidden.filter((k) => /^(project|task):[^:]+$/.test(k)));
  if (gone.size === 0) return report;
  const keep = (t) => !gone.has(`task:${t.id}`);
  const projects = report.projects
    .filter((p) => p.id === keepProject || !gone.has(`project:${p.id}`))
    .map((p) => {
      const lists = Object.fromEntries(['done', 'todo', 'doing', 'planned', 'feedback'].map((k) => [k, (p[k] || []).filter(keep)]));
      const total = lists.done.length + lists.todo.length;
      return { ...p, ...lists, percent: total === 0 ? 0 : Math.round((lists.done.length / total) * 100) };
    });
  const todo = projects.flatMap((p) => p.todo.map((t) => ({ ...t, project: p.name, project_id: p.id })));
  const waiting = todo.filter((t) => t.waiting_client);
  return {
    ...report,
    projects,
    kpis: {
      done: projects.reduce((n, p) => n + p.done.length, 0),
      todo: todo.length,
      projects: projects.length,
      late: todo.filter((t) => t.late).length,
      waiting: waiting.length,
    },
    deadlines: todo.filter((t) => t.deadline).sort(byDeadline).slice(0, UPCOMING_LIMIT),
    waiting,
  };
}

/** Oublie les réglages des projets et des tâches qui ne sont plus dans le rapport du client. */
export function pruneLayout({ styles, hidden, rewrites }, report) {
  const ids = new Set(report.projects.flatMap((p) => [p.id, ...p.done.map((t) => t.id), ...p.todo.map((t) => t.id)]));
  const alive = (key) => {
    const [kind, id] = key.split(':');
    return !['project', 'card', 'task', 'date', 'wait'].includes(kind) || ids.has(id);
  };
  const keepAlive = (map) => Object.fromEntries(Object.entries(map).filter(([k]) => alive(k)));
  return { styles: keepAlive(styles), hidden: hidden.filter(alive), rewrites: keepAlive(rewrites) };
}

const NAMES = {
  logo: 'Logo',
  footLogo: 'Logo du pied de page',
  header: 'En-tête',
  footer: 'Pied de page',
  footerText: 'Texte du pied de page',
  clientName: 'Nom du client',
  month: 'Mois',
  names: 'Noms des projets',
  secOverview: 'Section « La vue d’ensemble »',
  secProgress: 'Section « L’avancement »',
  secDates: 'Section « Les prochaines échéances »',
  secDetail: 'Section « Le détail »',
  secWaiting: 'Section « En attente du client »',
  kpiDoneBox: 'Cadre « Tâches réalisées »',
  kpiTodoBox: 'Cadre « Tâches à venir »',
  kpiDoneValue: 'Nombre de tâches réalisées',
  kpiTodoValue: 'Nombre de tâches à venir',
  kpiDoneSub: 'Détail des tâches réalisées',
  kpiTodoSub: 'Détail des tâches à venir',
  noDates: 'Message sans échéance',
  indLabel: 'Colonne « Indicateur »',
  indDone: 'Colonne « Réalisé »',
  indTarget: 'Colonne « Cible »',
};
// [au singulier, tous à la fois]
const GROUP_NAMES = {
  'card-name': ['Nom du projet', 'Tous les noms de projet'],
  'card-done': ['Tâches faites', 'Tous les nombres « faits »'],
  'card-todo': ['Tâches à faire', 'Tous les nombres « à faire »'],
  'project-name': ['Titre du projet', 'Tous les titres de projet'],
  'project-count': ['Compte des tâches', 'Tous les comptes de tâches'],
  'project-goal': ['Cadre « Objectif »', 'Tous les cadres « Objectif »'],
  'project-objective': ['Objectif', 'Tous les objectifs'],
  'project-indicators': ['Tableau des indicateurs', 'Tous les tableaux d’indicateurs'],
  'project-ind': ['Ligne d’indicateur', 'Toutes les lignes d’indicateur'],
  'project-ind-label': ['Indicateur', 'Tous les noms d’indicateur'],
  'project-ind-done': ['Réalisé', 'Tous les « Réalisé »'],
  'project-ind-target': ['Cible', 'Toutes les cibles'],
  'project-boxdone': ['Cadre « Fait »', 'Tous les cadres « Fait »'],
  'project-boxdoing': ['Cadre « En cours »', 'Tous les cadres « En cours »'],
  'project-boxplanned': ['Cadre « À faire »', 'Tous les cadres « À faire »'],
  'project-boxfeedback': ['Cadre « Retour attendu »', 'Tous les cadres « Retour attendu »'],
  'project-emptydone': ['Message du cadre vide', 'Tous ces messages'],
  'project-emptydoing': ['Message du cadre vide', 'Tous ces messages'],
  'project-emptyplanned': ['Message du cadre vide', 'Tous ces messages'],
  'project-emptyfeedback': ['Message du cadre vide', 'Tous ces messages'],
  'project-planbox': ['Cadre « Plan d’action »', 'Tous les plans d’action'],
  'project-plan': ['Plan d’action', 'Tous les textes de plan d’action'],
  'task-title': ['Titre de la tâche', 'Tous les titres de tâche'],
  'task-prio': ['Priorité', 'Toutes les priorités'],
  'task-date': ['Échéance', 'Toutes les échéances'],
  'task-link': ['Lien', 'Tous les liens'],
  'task-note': ['Note', 'Toutes les notes'],
  'date-day': ['Date', 'Toutes les dates'],
  'date-title': ['Tâche de l’échéance', 'Toutes les tâches des échéances'],
  'date-project': ['Projet de l’échéance', 'Tous les projets des échéances'],
  'wait-title': ['Tâche en attente', 'Toutes les tâches en attente'],
  'wait-project': ['Projet de la tâche', 'Tous les projets des tâches en attente'],
};

const KIND_NAMES = { project: 'Projet', card: 'Avancement du projet', task: 'Tâche', date: 'Échéance', wait: 'En attente :' };

/** Nom d'un élément, lisible par l'admin. texts : textes fixes d'origine ; projects : projets du rapport. */
export function describeKey(key, texts = {}, projects = []) {
  if (NAMES[key]) return NAMES[key];
  if (texts[key]) return `Texte « ${texts[key]} »`;
  const [kind, id, part] = key.split(':');
  if (kind === 'all') return GROUP_NAMES[id]?.[1] || 'Éléments du rapport';
  const project = projects.find((p) => p.id === id);
  const owner = project?.name || projects.flatMap((p) => [...p.done, ...p.todo]).find((t) => t.id === id)?.title;
  const suffix = owner ? ` « ${owner} »` : '';
  if (!part) return `${KIND_NAMES[kind] || 'Élément'}${suffix}`;
  const name = GROUP_NAMES[groupOf(key).slice(4)]?.[0] || 'Élément';
  return owner ? `${name} · ${owner}` : name;
}
