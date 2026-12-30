import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardMove, buildTimeline, countOverdue, groupTasksByColumn, workedSecondsToday } from './dashboardTimeline.js';

process.env.TZ = 'Indian/Antananarivo';

const TODAY = '2026-12-23';
const NOW = new Date('2026-12-23T08:44:00Z').getTime();

const entries = [
  { id: 2, task_id: 'b', task_title: 'Refactoring', start_time: '2026-12-23T07:54:00Z', end_time: null, running: true },
  { id: 1, task_id: 'a', task_title: 'Animation', start_time: '2026-12-23T07:02:00Z', end_time: '2026-12-23T07:26:00Z', duration_seconds: 1440 },
];

test('temps travaillé : sessions terminées + chrono en cours', () => {
  assert.equal(workedSecondsToday(entries, NOW), 1440 + 50 * 60);
  assert.equal(workedSecondsToday([], NOW), 0);
});

test('timeline : chrono dans l’ordre, puis tâches prévues non commencées, puis échéances du jour', () => {
  const myDay = [
    { task_data: { id: 'a', title: 'Animation', status: 'EN_COURS' } },
    { task_data: { id: 'c', title: 'Site Hope', status: 'VALIDEE' } },
    { task_data: { id: 'd', title: 'Déjà finie', status: 'TERMINEE' } },
  ];
  const tasks = [
    { id: 'c', title: 'Site Hope', status: 'VALIDEE', deadline: '2026-12-22T21:00:00.000Z' },
    { id: 'e', title: 'Rapport', status: 'VALIDEE', deadline: '2026-12-22T21:00:00.000Z' },
    { id: 'f', title: 'Confirmée', status: 'CONFIRMEE', deadline: '2026-12-22T21:00:00.000Z' },
    { id: 'g', title: 'Demain', status: 'VALIDEE', deadline: '2026-12-23T21:00:00.000Z' },
  ];
  const items = buildTimeline({ entries, myDay, tasks, today: TODAY, now: NOW });
  assert.deepEqual(
    items.map((item) => [item.kind, item.title]),
    [
      ['done', 'Animation'],
      ['running', 'Refactoring'],
      ['planned', 'Site Hope'],
      ['deadline', 'Rapport'],
    ]
  );
  assert.equal(items[1].seconds, 50 * 60);
  assert.equal(items[1].end, null);
});

test('colonnes : à faire, en cours, en attente de validation ; confirmées exclues ; triées par échéance', () => {
  const columns = groupTasksByColumn([
    { id: 1, title: 'B', status: 'VALIDEE', deadline: '2026-12-30' },
    { id: 2, title: 'A', status: 'DECLAREE', deadline: '2026-12-24' },
    { id: 3, title: 'C', status: 'EN_COURS', deadline: null },
    { id: 4, title: 'D', status: 'TERMINEE' },
    { id: 5, title: 'E', status: 'CONFIRMEE' },
  ]);
  assert.deepEqual(columns.todo.map((t) => t.title), ['A', 'B']);
  assert.deepEqual(columns.inProgress.map((t) => t.title), ['C']);
  assert.deepEqual(columns.review.map((t) => t.title), ['D']);
});

test('colonnes : une tâche renvoyée par l’admin passe en tête de « À faire »', () => {
  const { todo } = groupTasksByColumn([
    { id: 1, title: 'Urgente', status: 'VALIDEE', deadline: '2026-12-24' },
    { id: 2, title: 'Renvoyée', status: 'A_REPRENDRE', deadline: '2026-12-31' },
  ]);
  assert.deepEqual(todo.map((t) => t.title), ['Renvoyée', 'Urgente']);
});

test('retards : seulement les tâches non terminées dont l’échéance est passée', () => {
  const tasks = [
    { status: 'VALIDEE', deadline: '2026-12-20T21:00:00.000Z' },
    { status: 'EN_COURS', deadline: '2026-12-21T21:00:00.000Z' },
    { status: 'CONFIRMEE', deadline: '2026-09-20T21:00:00.000Z' },
    { status: 'TERMINEE', deadline: '2026-09-20T21:00:00.000Z' },
    { status: 'VALIDEE', deadline: '2026-12-22T21:00:00.000Z' },
    { status: 'VALIDEE', deadline: null },
  ];
  assert.equal(countOverdue(tasks, TODAY), 2);
});

test('glisser-déposer : seuls les passages autorisés à un employé', () => {
  assert.deepEqual(boardMove({ status: 'VALIDEE' }, 'inProgress'), { action: 'start', reason: null });
  assert.deepEqual(boardMove({ status: 'TERMINEE' }, 'inProgress'), { action: 'start', reason: null });
  assert.deepEqual(boardMove({ status: 'EN_COURS' }, 'review'), { action: 'complete', reason: null });
  assert.deepEqual(boardMove({ status: 'A_REPRENDRE' }, 'inProgress'), { action: 'start', reason: null });
  assert.deepEqual(boardMove({ status: 'A_REPRENDRE' }, 'review'), { action: 'complete', reason: null });
  assert.equal(boardMove({ status: 'EN_COURS' }, 'inProgress').action, null);
  assert.equal(boardMove({ status: 'EN_COURS' }, 'inProgress').reason, null);
  assert.match(boardMove({ status: 'DECLAREE' }, 'inProgress').reason, /validée par l’admin/);
  assert.match(boardMove({ status: 'VALIDEE' }, 'review').reason, /Démarrez d’abord/);
  assert.match(boardMove({ status: 'EN_COURS' }, 'todo').reason, /revenir/);
  assert.equal(boardMove({ status: 'DECLAREE' }, 'todo').reason, null);
});
