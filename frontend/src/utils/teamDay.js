// Calculs de la vue d'ensemble admin : « La journée de l'équipe ».
const HOUR = 3600 * 1000;
const MERGE_GAP = 2 * 60 * 1000;
// La journée de travail commence à 2 h : 8 h est donc 6 h après le début, 18 h est 16 h après.
const DEFAULT_FROM = 6;
const DEFAULT_TO = 16;
const DAYS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];

const ms = (value) => new Date(value).getTime();
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** « 14h20 » */
export function formatHour(time) {
  const date = new Date(time);
  return `${date.getHours()}h${String(date.getMinutes()).padStart(2, '0')}`;
}

/** « 49 h », ou « 35 min » en dessous d'une heure. */
export function formatHours(seconds) {
  if (seconds > 0 && seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} min`;
  return `${Math.round(seconds / 3600)} h`;
}

/** Étiquette d'un jour (« Lun 28 »), découpée pour pouvoir passer sur deux lignes. */
export function dayLabel(date, today) {
  if (date === today) return ['Auj.'];
  const [year, month, day] = date.split('-').map(Number);
  return [DAYS[new Date(year, month - 1, day).getDay()], String(day)];
}

/** L'axe des heures : 8 h – 18 h, élargi quand quelqu'un travaille plus tôt ou plus tard. */
export function buildAxis(day, now) {
  const origin = ms(day.range_start);
  const last = (ms(day.range_end) - origin) / HOUR;
  const offset = (time) => clamp((time - origin) / HOUR, 0, last);
  let from = Math.min(DEFAULT_FROM, offset(now));
  let to = Math.max(DEFAULT_TO, offset(now));
  day.employees.forEach((employee) => {
    [...employee.sessions, ...employee.entries].forEach((item) => {
      from = Math.min(from, offset(ms(item.start)));
      to = Math.max(to, item.end ? offset(ms(item.end)) : to);
    });
  });
  from = Math.floor(from / 2) * 2;
  to = Math.min(last, Math.ceil(to / 2) * 2);
  const step = to - from > 12 ? 4 : 2;
  const ticks = [];
  for (let hour = from; hour <= to; hour += step) ticks.push(origin + hour * HOUR);
  return { start: origin + from * HOUR, end: origin + to * HOUR, ticks };
}

/** Position en % sur l'axe, sans jamais en sortir. */
export function axisPercent(axis, time) {
  return clamp(((time - axis.start) / (axis.end - axis.start)) * 100, 0, 100);
}

/** Les connexions d'une personne : celles qui se suivent à moins de 2 minutes n'en font qu'une. */
export function mergeSessions(sessions, now) {
  const merged = [];
  sessions
    .map((session) => ({ start: ms(session.start), end: session.live ? now : ms(session.end), live: session.live }))
    .filter((session) => session.end > session.start)
    .sort((a, b) => a.start - b.start)
    .forEach((session) => {
      const previous = merged[merged.length - 1];
      if (previous && session.start - previous.end <= MERGE_GAP) {
        previous.end = Math.max(previous.end, session.end);
        previous.live = previous.live || session.live;
      } else {
        merged.push({ ...session });
      }
    });
  return merged;
}

/** Une barre sur l'axe : `left` et `width` en %. */
export function placeBar(axis, start, end) {
  const left = axisPercent(axis, start);
  return { left, width: Math.max(0, axisPercent(axis, end) - left) };
}

/** Présents aujourd'hui (connectés d'abord), puis ceux qui ne se sont pas encore connectés. */
export function splitTeam(employees) {
  const byName = (a, b) => a.full_name.localeCompare(b.full_name, 'fr');
  const seen = (employee) => employee.is_connected || employee.sessions.length > 0 || employee.entries.length > 0;
  return {
    present: employees
      .filter(seen)
      .sort((a, b) => Number(b.is_connected) - Number(a.is_connected) || byName(a, b)),
    away: employees.filter((employee) => !seen(employee)).sort(byName),
  };
}

/** Échelle « ronde » du graphique des heures, avec au plus 4 graduations. */
export function hoursScale(days) {
  const max = Math.max(0, ...days.map((day) => day.seconds / 3600));
  if (max === 0) return { max: 0, ticks: [] };
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000].find((value) => max / value <= 4) || Math.ceil(max / 4);
  const count = Math.max(1, Math.ceil(max / step));
  return { max: count * step, ticks: Array.from({ length: count }, (_, i) => (i + 1) * step) };
}

/** Qui a du retard : les premiers, puis tous les autres regroupés sur une ligne. */
export function rankLate(rows, limit = 6) {
  // Regrouper une seule personne prendrait autant de place que l'afficher.
  const cut = rows.length <= limit + 1 ? rows.length : limit;
  const rest = rows.slice(cut);
  return {
    top: rows.slice(0, cut),
    max: rows[0]?.count || 0,
    others: rest.length ? { people: rest.length, count: rest.reduce((sum, row) => sum + row.count, 0) } : null,
  };
}

/** Le poste d'une personne, ou son rôle s'il n'est pas renseigné. */
export function roleOf(person) {
  return person.position || (person.role === 'ADMIN' ? 'Administrateur' : 'Employé');
}

/** Décalage d'une étiquette de l'axe : centrée, sauf aux deux bouts où elle sortirait du cadre. */
export function edgeShift(percent) {
  if (percent < 4) return '0';
  return percent > 96 ? '-100%' : '-50%';
}
