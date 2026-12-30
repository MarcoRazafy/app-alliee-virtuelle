// Calcule le rapport « État des projets » d'un client à partir de ses projets (listes) et de leurs tâches.
// Fait = Terminée ou Confirmée ; À faire = tout le reste (Déclarée, Validée, En cours).

const DONE_STATUSES = new Set(['TERMINEE', 'CONFIRMEE']);
// Pour le client, une tâche à reprendre est toujours « en cours » : le renvoi reste interne.
const DOING_STATUSES = new Set(['EN_COURS', 'A_REPRENDRE']);
const UPCOMING_LIMIT = 4;
// Ordre du cadre « À faire » : la priorité la plus haute d'abord.
const PRIORITY_RANK = { URGENT: 0, HAUTE: 1, NORMALE: 2, FAIBLE: 3 };

function toTaskItem(task, today) {
  return {
    id: task.id,
    title: task.title,
    status: task.status,
    priority: task.priority || 'NORMALE',
    deadline: task.deadline,
    late: !DONE_STATUSES.has(task.status) && Boolean(task.deadline) && task.deadline < today,
    waiting_client: Boolean(task.waiting_client),
    note: task.note || null,
    links: Array.isArray(task.links) ? task.links : [],
  };
}

function byDeadline(a, b) {
  return String(a.deadline || '').localeCompare(String(b.deadline || ''));
}

/** Priorité d'abord, puis échéance la plus proche (les tâches sans date à la fin), puis titre. */
function byPriorityThenDeadline(a, b) {
  const rank = (t) => PRIORITY_RANK[t.priority] ?? 4;
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (a.deadline !== b.deadline) {
    if (!a.deadline) return 1;
    if (!b.deadline) return -1;
    return a.deadline < b.deadline ? -1 : 1;
  }
  return String(a.title).localeCompare(String(b.title), 'fr');
}

/**
 * Unités du rapport : chaque projet (avec toutes ses listes), puis chaque liste sans projet.
 * Renvoie aussi listUnit : id de liste → unité, pour rattacher les tâches.
 */
function reportUnits(projects = [], lists = []) {
  const known = new Set(projects.map((p) => p.id));
  const units = projects.map((p) => ({
    id: p.id,
    kind: 'project',
    name: p.name,
    objective: p.objective || '',
    indicators: Array.isArray(p.indicators) ? p.indicators : [],
    action_plan: p.action_plan || '',
    list_ids: lists.filter((l) => l.project_id === p.id).map((l) => l.id),
  }));
  for (const l of lists) {
    if (!l.project_id || !known.has(l.project_id)) {
      units.push({
        id: l.id,
        kind: 'list',
        name: l.name,
        objective: l.objective || '',
        indicators: Array.isArray(l.indicators) ? l.indicators : [],
        action_plan: l.action_plan || '',
        list_ids: [l.id],
      });
    }
  }
  const listUnit = new Map();
  for (const u of units) for (const id of u.list_ids) listUnit.set(id, u);
  return { units, listUnit };
}

/**
 * onlyUnit (facultatif) : id d'un projet ou d'une liste sans projet → tableau de bord de ce seul projet
 * (chiffres, échéances et attentes calculés sur lui uniquement).
 */
function buildClientReport({ projects: clientProjects = [], lists, tasks, today, onlyUnit = null }) {
  const { units: allUnits } = reportUnits(clientProjects, lists);
  const units = onlyUnit ? allUnits.filter((u) => u.id === onlyUnit) : allUnits;
  const projects = units.map((unit) => {
    const ids = new Set(unit.list_ids);
    const own = tasks.filter((t) => ids.has(t.list_id)).map((t) => toTaskItem(t, today));
    const done = own.filter((t) => DONE_STATUSES.has(t.status));
    const todo = own.filter((t) => !DONE_STATUSES.has(t.status)).sort(byPriorityThenDeadline);
    const total = done.length + todo.length;
    return {
      ...unit,
      done,
      todo,
      // Les cadres du détail : En cours, À faire (par priorité) et Retour attendu du client.
      doing: todo.filter((t) => !t.waiting_client && DOING_STATUSES.has(t.status)),
      planned: todo.filter((t) => !t.waiting_client && !DOING_STATUSES.has(t.status)),
      feedback: todo.filter((t) => t.waiting_client),
      percent: total === 0 ? 0 : Math.round((done.length / total) * 100),
    };
  });

  const allTodo = projects.flatMap((p) => p.todo.map((t) => ({ ...t, project: p.name })));
  const doneCount = projects.reduce((n, p) => n + p.done.length, 0);
  const deadlines = allTodo.filter((t) => t.deadline).sort(byDeadline).slice(0, UPCOMING_LIMIT);

  return {
    kpis: {
      done: doneCount,
      todo: allTodo.length,
      projects: projects.length,
      late: allTodo.filter((t) => t.late).length,
      waiting: allTodo.filter((t) => t.waiting_client).length,
    },
    projects,
    deadlines,
    waiting: allTodo.filter((t) => t.waiting_client),
  };
}

// Textes fixes du rapport que l'admin peut réécrire pour chaque client.
const REPORT_TEXT_KEYS = new Set([
  'subtitle', 'title', 'overview', 'kpiDone', 'kpiTodo', 'sec1', 'sec2', 'sec3',
  'goal', 'done', 'doing', 'todo', 'feedback', 'plan', 'waitingTitle', 'waitingBadge',
  // Tableau de bord d'un seul projet : ses propres titres.
  'projectSubtitle', 'projectTitle', 'projectSec1', 'projectSec3',
]);

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const LOGO_DATA_URL = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;
const LOGO_MAX_LENGTH = 400 * 1024;
const LOGO_SIZE_MIN = 24;
const LOGO_SIZE_MAX = 200;

/** Logo (ou photo) d'un client : data URL d'une image, ou null pour le retirer. */
function parseLogo(logo) {
  if (logo === null || logo === undefined || logo === '') return { value: null };
  if (typeof logo !== 'string' || !LOGO_DATA_URL.test(logo)) return { error: 'Logo invalide : image PNG, JPG, WEBP ou SVG attendue' };
  if (logo.length > LOGO_MAX_LENGTH) return { error: 'Logo trop lourd (400 Ko maximum)' };
  return { value: logo };
}

/** Transforme le logo enregistré (data URL) en fichier image à servir, ou null s'il est illisible. */
function decodeLogo(dataUrl) {
  const match = /^data:(image\/(?:png|jpeg|webp|svg\+xml));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!match) return null;
  return { type: match[1], buffer: Buffer.from(match[2], 'base64') };
}

// Un élément du rapport : « title », « project:<id> », « task:<id>:note », « all:task-note »…
const LAYOUT_KEY = /^[a-zA-Z][a-zA-Z0-9-]{0,40}(:[a-zA-Z0-9-]{1,60}){0,2}$/;
const LAYOUT_MAX_ITEMS = 1000;
const LAYOUT_MAX_LENGTH = 200 * 1024;
const STYLE_FLAGS = ['b', 'i', 'u', 's'];
const TEXT_SIZE_MIN = 8;
const TEXT_SIZE_MAX = 96;
const REWRITE_MAX = 2000;

const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Mise en forme d'un texte : gras, italique, souligné, barré (oui/non), couleur et taille. */
function parseTextStyle(raw) {
  if (!isPlainObject(raw)) return { error: 'Mise en forme invalide' };
  const value = {};
  for (const [name, v] of Object.entries(raw)) {
    if (STYLE_FLAGS.includes(name) && typeof v === 'boolean') value[name] = v;
    else if (name === 'color' && typeof v === 'string' && HEX_COLOR.test(v)) value.color = v.toLowerCase();
    else if (name === 'size' && Number.isInteger(v) && v >= TEXT_SIZE_MIN && v <= TEXT_SIZE_MAX) value.size = v;
    else return { error: `Mise en forme invalide (${String(name).slice(0, 20)})` };
  }
  return { value };
}

/**
 * Mise en page du rapport : { styles: { élément: mise en forme }, hidden: [éléments retirés],
 * rewrites: { élément: { from, text } } }. « from » est le texte d'origine : s'il change, la réécriture ne s'applique plus.
 * Absente (null) : la mise en page déjà enregistrée ne change pas.
 */
function parseLayout(raw) {
  if (raw === null || raw === undefined) return { value: null };
  const invalid = { error: 'Mise en page du rapport invalide' };
  if (!isPlainObject(raw)) return invalid;
  const { styles = {}, hidden = [], rewrites = {} } = raw;
  if (!isPlainObject(styles) || !Array.isArray(hidden) || !isPlainObject(rewrites)) return invalid;
  const keys = [...Object.keys(styles), ...hidden, ...Object.keys(rewrites)];
  if (keys.some((k) => typeof k !== 'string' || !LAYOUT_KEY.test(k))) return invalid;
  if (keys.length > LAYOUT_MAX_ITEMS) return { error: `Trop d’éléments personnalisés (${LAYOUT_MAX_ITEMS} maximum)` };

  const value = { styles: {}, hidden: [...new Set(hidden)], rewrites: {} };
  for (const [key, style] of Object.entries(styles)) {
    const parsed = parseTextStyle(style);
    if (parsed.error) return parsed;
    if (Object.keys(parsed.value).length > 0) value.styles[key] = parsed.value;
  }
  for (const [key, rewrite] of Object.entries(rewrites)) {
    if (!isPlainObject(rewrite) || typeof rewrite.from !== 'string' || typeof rewrite.text !== 'string') return invalid;
    if (rewrite.from.length > REWRITE_MAX || rewrite.text.length > REWRITE_MAX) {
      return { error: `Un texte du rapport est trop long (${REWRITE_MAX} caractères maximum)` };
    }
    if (rewrite.text.trim()) value.rewrites[key] = { from: rewrite.from, text: rewrite.text };
  }
  if (JSON.stringify(value).length > LAYOUT_MAX_LENGTH) return { error: 'Trop de textes réécrits dans ce rapport' };
  return { value };
}

/** Valide la personnalisation envoyée par l'admin ; renvoie { value } ou { error }. */
function parseBranding(body = {}) {
  const value = {};
  for (const key of ['brand', 'accent']) {
    const v = body[key];
    if (v === null || v === undefined || v === '') value[key] = null;
    else if (typeof v === 'string' && HEX_COLOR.test(v)) value[key] = v.toLowerCase();
    else return { error: `Couleur invalide (${key}) : format attendu #rrggbb` };
  }
  const logo = parseLogo(body.logo);
  if (logo.error) return logo;
  value.logo = logo.value;
  const footer = body.footer;
  if (footer === null || footer === undefined) value.footer = null;
  else if (typeof footer !== 'string' || footer.length > 150) return { error: 'Texte du pied de page trop long (150 caractères maximum)' };
  else value.footer = footer.trim() || null;
  const size = body.logo_size;
  if (size === null || size === undefined || size === '') value.logo_size = null;
  else if (!Number.isInteger(size) || size < LOGO_SIZE_MIN || size > LOGO_SIZE_MAX) {
    return { error: `Taille du logo invalide (entre ${LOGO_SIZE_MIN} et ${LOGO_SIZE_MAX} px)` };
  } else value.logo_size = size;
  const texts = body.texts;
  if (texts === null || texts === undefined) value.texts = {};
  else if (typeof texts !== 'object' || Array.isArray(texts)) return { error: 'Textes invalides' };
  else {
    value.texts = {};
    for (const [k, v] of Object.entries(texts)) {
      if (!REPORT_TEXT_KEYS.has(k)) return { error: `Texte inconnu : ${k}` };
      if (v === null || v === undefined) continue;
      if (typeof v !== 'string' || v.length > 160) return { error: 'Un texte du rapport est trop long (160 caractères maximum)' };
      const t = v.replace(/\s+/g, ' ').trim();
      if (t) value.texts[k] = t;
    }
  }
  const layout = parseLayout(body.layout);
  if (layout.error) return layout;
  value.layout = layout.value;
  return { value };
}

const INDICATORS_MAX_ROWS = 20;
const INDICATOR_LIMITS = { label: 120, done: 60, target: 60 };

/**
 * Tableau « Indicateurs » d'un projet, saisi à la main : [{ label, done, target }].
 * Les lignes entièrement vides sont ignorées ; une ligne remplie doit avoir un indicateur.
 */
function parseIndicators(raw) {
  if (!Array.isArray(raw)) return { error: 'Indicateurs invalides' };
  const value = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return { error: 'Indicateurs invalides' };
    const clean = {};
    for (const [key, max] of Object.entries(INDICATOR_LIMITS)) {
      const v = row[key];
      if (v !== null && v !== undefined && typeof v !== 'string') return { error: 'Indicateurs invalides' };
      clean[key] = (v || '').replace(/\s+/g, ' ').trim();
      if (clean[key].length > max) return { error: `Un indicateur dépasse ${max} caractères` };
    }
    if (!clean.label && !clean.done && !clean.target) continue;
    if (!clean.label) return { error: 'Chaque ligne remplie doit avoir un nom d’indicateur' };
    value.push(clean);
  }
  if (value.length > INDICATORS_MAX_ROWS) return { error: `${INDICATORS_MAX_ROWS} lignes maximum` };
  return { value };
}

const ACTION_PLAN_MAX = 2000;

/** « Plan d'action proposé » écrit à la main : texte libre, lignes gardées ; renvoie { value } ou { error }. */
function parseActionPlan(raw) {
  if (raw === null || raw === undefined) return { value: null };
  if (typeof raw !== 'string') return { error: 'Plan d’action invalide' };
  const text = raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (text.length > ACTION_PLAN_MAX) return { error: `Plan d’action trop long (${ACTION_PLAN_MAX} caractères maximum)` };
  return { value: text || null };
}

module.exports = {
  buildClientReport,
  reportUnits,
  parseBranding,
  parseLayout,
  parseLogo,
  decodeLogo,
  parseIndicators,
  parseActionPlan,
  DONE_STATUSES,
  REPORT_TEXT_KEYS,
};
