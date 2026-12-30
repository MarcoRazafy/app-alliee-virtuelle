import test from 'node:test';
import assert from 'node:assert/strict';
import {
  axisPercent,
  buildAxis,
  dayLabel,
  formatHour,
  formatHours,
  hoursScale,
  mergeSessions,
  placeBar,
  rankLate,
  splitTeam,
} from './teamDay.js';

const at = (hour, minute = 0, day = 30) => new Date(2026, 11, day, hour, minute);
const person = (full_name, extra = {}) => ({ id: full_name, full_name, is_connected: false, sessions: [], entries: [], ...extra });
const dayWith = (...employees) => ({ range_start: at(2), range_end: at(2, 0, 31), employees });
const hoursOf = (axis) => axis.ticks.map((tick) => new Date(tick).getHours());

test('l’axe va de 8 h à 18 h par défaut', () => {
  const axis = buildAxis(dayWith(person('A')), at(14, 20).getTime());
  assert.deepEqual(hoursOf(axis), [8, 10, 12, 14, 16, 18]);
  assert.equal(axisPercent(axis, at(13).getTime()), 50);
});

test('l’axe s’élargit pour le travail tôt, tard, ou après minuit', () => {
  const early = person('A', { entries: [{ start: at(6, 30), end: at(7) }] });
  assert.deepEqual(hoursOf(buildAxis(dayWith(early), at(9).getTime())), [6, 8, 10, 12, 14, 16, 18]);
  const evening = person('A', { sessions: [{ start: at(9), end: at(20, 10), live: false }] });
  assert.deepEqual(hoursOf(buildAxis(dayWith(evening), at(20, 30).getTime())), [8, 12, 16, 20]);
  const night = buildAxis(dayWith(person('A')), at(1, 30, 31).getTime());
  assert.equal(night.end, at(2, 0, 31).getTime(), 'l’axe ne dépasse pas la fin de la journée de travail');
});

test('un chrono commencé la veille est coupé au début de la journée', () => {
  const old = person('A', { entries: [{ start: at(23, 0, 29), end: null }] });
  const axis = buildAxis(dayWith(old), at(10).getTime());
  assert.equal(axis.start, at(2).getTime());
  assert.equal(placeBar(axis, at(23, 0, 29).getTime(), at(10).getTime()).left, 0);
});

test('les connexions qui se suivent sont réunies, une vraie pause reste visible', () => {
  const now = at(15).getTime();
  const merged = mergeSessions(
    [
      { start: at(13), end: at(13, 30), live: true },
      { start: at(8), end: at(9), live: false },
      { start: at(9, 1), end: at(12), live: false },
    ],
    now
  );
  assert.deepEqual(merged, [
    { start: at(8).getTime(), end: at(12).getTime(), live: false },
    { start: at(13).getTime(), end: now, live: true },
  ]);
});

test('les connectés passent en premier, les absents sont à part', () => {
  const { present, away } = splitTeam([
    person('Zoé', { is_connected: true }),
    person('Éva'),
    person('Bob', { sessions: [{ start: at(8), end: at(9) }] }),
    person('Ana', { is_connected: true }),
    person('Carl'),
  ]);
  assert.deepEqual(present.map((p) => p.full_name), ['Ana', 'Zoé', 'Bob']);
  assert.deepEqual(away.map((p) => p.full_name), ['Carl', 'Éva']);
});

test('l’échelle des heures est ronde et couvre toujours le maximum', () => {
  const scale = (...hours) => hoursScale(hours.map((h) => ({ seconds: h * 3600 })));
  assert.deepEqual(scale(38, 49, 24), { max: 60, ticks: [20, 40, 60] });
  assert.deepEqual(scale(0.4), { max: 1, ticks: [1] });
  assert.deepEqual(scale(0, 0), { max: 0, ticks: [] });
  assert.equal(scale(80).ticks.length, 4);
});

test('le classement des retards regroupe les derniers sans rien perdre', () => {
  const rows = [12, 9, 8, 6, 5, 3, 2, 2, 1].map((count, i) => ({ id: i, count }));
  const { top, others, max } = rankLate(rows);
  assert.equal(top.length, 6);
  assert.equal(max, 12);
  assert.deepEqual(others, { people: 3, count: 5 });
  assert.equal(rankLate(rows.slice(0, 7)).others, null, 'une seule personne en plus est affichée, pas regroupée');
  assert.deepEqual(rankLate([]), { top: [], max: 0, others: null });
});

test('les heures et les jours sont écrits comme dans l’application', () => {
  assert.equal(formatHour(at(8, 5)), '8h05');
  assert.equal(formatHours(49.4 * 3600), '49 h');
  assert.equal(formatHours(35 * 60), '35 min');
  assert.equal(formatHours(0), '0 h');
  assert.deepEqual(dayLabel('2026-12-28', '2026-12-30'), ['Lun', '28']);
  assert.deepEqual(dayLabel('2026-12-30', '2026-12-30'), ['Auj.']);
});
