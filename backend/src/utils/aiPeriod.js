// Lit la période demandée dans une question en français (« la semaine dernière », « en novembre »,
// « les 7 derniers jours », « du 1/12 au 15/12 »…). Renvoie null si la question n'en précise aucune.
const { DateTime } = require('luxon');

const MONTHS = [
  'janvier',
  'fevrier',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'aout',
  'septembre',
  'octobre',
  'novembre',
  'decembre',
];

function normalize(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’']/g, "'");
}

const iso = (dt) => dt.toISODate();

function range(from, to, label) {
  return { from: iso(from), to: iso(to), label };
}

/** Une date « 15/12 » ou « 15/12/2026 » ; l'année manquante est celle d'aujourd'hui. */
function parseDayMonth(day, month, year, today) {
  let y = year ? Number(year) : today.year;
  if (y < 100) y += 2000;
  const dt = DateTime.fromObject({ year: y, month: Number(month), day: Number(day) });
  return dt.isValid ? dt : null;
}

function parsePeriod(question, todayIso) {
  const q = normalize(question);
  const today = DateTime.fromISO(todayIso);
  if (!q || !today.isValid) return null;

  // « du 1/12 au 15/12 » ou « entre le 01/12/2026 et le 15/12/2026 »
  const between = q.match(
    /(?:du|entre(?: le)?)\s+(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\s+(?:au|et(?: le)?)\s+(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/
  );
  if (between) {
    const from = parseDayMonth(between[1], between[2], between[3], today);
    const to = parseDayMonth(between[4], between[5], between[6] || between[3], today);
    if (from && to && from <= to) return range(from, to, `du ${from.toFormat('dd/MM/yyyy')} au ${to.toFormat('dd/MM/yyyy')}`);
  }

  const lastDays = q.match(/(\d{1,3})\s+derniers?\s+jours/);
  if (lastDays) {
    const n = Math.min(Math.max(Number(lastDays[1]), 1), 366);
    return range(today.minus({ days: n - 1 }), today, `les ${n} derniers jours`);
  }

  if (/\baujourd'?hui\b/.test(q)) return range(today, today, "aujourd'hui");
  if (/\bavant[- ]hier\b/.test(q)) {
    const d = today.minus({ days: 2 });
    return range(d, d, 'avant-hier');
  }
  if (/\bhier\b/.test(q)) {
    const d = today.minus({ days: 1 });
    return range(d, d, 'hier');
  }

  if (/semaine (derniere|passee|precedente)/.test(q)) {
    const start = today.startOf('week').minus({ weeks: 1 });
    return range(start, start.endOf('week'), 'la semaine dernière');
  }
  if (/cette semaine/.test(q)) return range(today.startOf('week'), today, 'cette semaine');

  if (/mois (dernier|passe|precedent)/.test(q)) {
    const start = today.startOf('month').minus({ months: 1 });
    return range(start, start.endOf('month'), start.setLocale('fr').toFormat('LLLL yyyy'));
  }
  if (/ce mois/.test(q)) return range(today.startOf('month'), today, 'ce mois-ci');

  if (/annee (derniere|passee)/.test(q)) {
    const start = today.startOf('year').minus({ years: 1 });
    return range(start, start.endOf('year'), String(start.year));
  }
  if (/cette annee/.test(q)) return range(today.startOf('year'), today, String(today.year));

  // « en novembre », « de novembre 2025 », « novembre 2025 »
  const monthRe = new RegExp(`(?:\\b(?:en|de|d'|du mois de|pour)\\s*)(${MONTHS.join('|')})(?:\\s+(\\d{4}))?|\\b(${MONTHS.join('|')})\\s+(\\d{4})`);
  const m = q.match(monthRe);
  if (m) {
    const name = m[1] || m[3];
    const explicitYear = m[2] || m[4];
    const month = MONTHS.indexOf(name) + 1;
    let year = explicitYear ? Number(explicitYear) : today.year;
    // Sans année, un mois pas encore commencé désigne celui de l'an dernier.
    if (!explicitYear && month > today.month) year -= 1;
    const start = DateTime.fromObject({ year, month, day: 1 });
    const end = start.endOf('month') > today ? today : start.endOf('month');
    if (start <= today) return range(start, end, start.setLocale('fr').toFormat('LLLL yyyy'));
  }

  return null;
}

module.exports = { parsePeriod };
