import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTION_LABELS, ownActivityText } from './activityLabels.js';
import { formatMoment, formatSpan, lateSummary, personDay, presenceText, taskGroups } from './employeePanel.js';

const TODAY = '2026-12-30';
const at = (hour, minute = 0, day = 30) => new Date(2026, 11, day, hour, minute);
const task = (id, status, deadline) => ({ id, status, deadline });
const TASKS = [
  task('retard', 'VALIDEE', '2026-12-14'),
  task('retard-en-cours', 'EN_COURS', '2026-12-28'),
  task('en-cours', 'EN_COURS', '2026-12-31'),
  task('renvoyee', 'A_REPRENDRE', '2026-12-31'),
  task('rendue-tard', 'TERMINEE', '2026-12-20'),
  task('proposee', 'DECLAREE', '2027-01-05'),
  task('a-venir', 'VALIDEE', '2026-12-30'),
  task('finie', 'CONFIRMEE', '2026-12-01'),
];
const ids = (filter) => taskGroups(TASKS, filter, TODAY).map((g) => [g.key, g.tasks.map((t) => t.id)]);

test('la liste complète montre chaque tâche une seule fois, à valider puis en retard d’abord', () => {
  assert.deepEqual(ids('all'), [
    ['review', ['rendue-tard', 'proposee']],
    ['late', ['retard', 'retard-en-cours']],
    ['redo', ['renvoyee']],
    ['progress', ['en-cours']],
    ['next', ['a-venir']],
    ['done', ['finie']],
  ]);
});

test('le filtre « En cours » garde aussi une tâche en cours qui est en retard', () => {
  assert.deepEqual(ids('progress'), [['progress', ['retard-en-cours', 'en-cours']]]);
  assert.deepEqual(ids('redo'), [['redo', ['renvoyee']]]);
  assert.deepEqual(taskGroups([], 'late', TODAY), []);
});

test('le filtre « En retard » contient exactement les tâches annoncées par l’alerte', () => {
  const summary = lateSummary(TASKS, TODAY);
  assert.deepEqual(summary, { count: 2, oldest: 16 });
  assert.equal(taskGroups(TASKS, 'late', TODAY)[0].tasks.length, summary.count);
  assert.deepEqual(lateSummary([], TODAY), { count: 0, oldest: 0 });
});

test('la journée additionne les chronos et les connexions, sans compter la veille', () => {
  const day = { range_start: at(2) };
  const person = {
    is_connected: true,
    sessions: [
      { start: at(23, 0, 29), end: at(3), live: false },
      { start: at(8, 6), end: at(14), live: true },
    ],
    entries: [
      { id: 1, task_id: 'a', task_title: 'A', start: at(8, 30), end: at(10) },
      { id: 2, task_id: 'b', task_title: 'B', start: at(13), end: null },
    ],
  };
  const result = personDay(person, day, at(14, 20).getTime());
  assert.equal(formatSpan(result.timerSeconds), '2 h 50');
  assert.equal(formatSpan(result.connectedSeconds), '7 h 14');
  assert.deepEqual(result.entries.map((e) => [e.title, e.running]), [['B', true], ['A', false]]);
  assert.equal(presenceText(person, result.sessions), 'en ligne depuis 8h06');
  assert.equal(presenceText({ is_connected: false }, [{ start: 0, end: at(12, 10) }]), 'hors ligne depuis 12h10');
  assert.equal(presenceText({ is_connected: false }, []), 'pas en ligne aujourd’hui');
});

test('les durées et les dates se lisent sans calcul', () => {
  assert.equal(formatSpan(0), '0 min');
  assert.equal(formatSpan(45 * 60 + 20), '45 min');
  assert.equal(formatSpan(2 * 3600), '2 h 00');
  const now = at(9).getTime();
  assert.equal(formatMoment(at(0, 5), now), '0h05');
  assert.equal(formatMoment(at(23, 40, 29), now), 'hier, 23h40');
  assert.match(formatMoment(at(9, 10, 27), now), /^27 déc\.?, 9h10$/);
});

test('l’activité est écrite en français, jamais en code', () => {
  assert.equal(ownActivityText('REGISTER_USER'), 'A créé son compte');
  assert.equal(ownActivityText('COMPLETE_TASK'), 'A terminé une tâche');
  assert.equal(ownActivityText('CODE_INCONNU'), 'A effectué une action');
  Object.values(ACTION_LABELS).forEach((label) => assert.doesNotMatch(label, /[A-Z]_[A-Z]/));
});
