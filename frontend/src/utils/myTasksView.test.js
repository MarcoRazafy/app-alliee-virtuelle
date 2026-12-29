import test from 'node:test';
import assert from 'node:assert/strict';
import { isLateTask, statusCounts, matchesTab, deadlineCell } from './myTasksView.js';

const TODAY = '2026-12-23';
const tasks = [
  { id: 1, status: 'VALIDEE', displayStatus: 'VALIDEE', deadline: '2026-08-31' },
  { id: 2, status: 'EN_COURS', displayStatus: 'EN_COURS', deadline: '2026-12-20' },
  { id: 3, status: 'TERMINEE', displayStatus: 'TERMINEE', deadline: '2026-01-01' },
  { id: 4, status: 'VALIDEE', displayStatus: 'VALIDEE', deadline: null },
  { id: 5, status: 'EN_COURS', displayStatus: 'EN_COURS', deadline: '2026-12-23' },
];

test("une tâche terminée, sans échéance ou due aujourd'hui n'est pas en retard", () => {
  assert.equal(isLateTask(tasks[0], TODAY), true);
  assert.equal(isLateTask(tasks[1], TODAY), true);
  assert.equal(isLateTask(tasks[2], TODAY), false);
  assert.equal(isLateTask(tasks[3], TODAY), false);
  assert.equal(isLateTask(tasks[4], TODAY), false);
});

test('statusCounts compte par statut affiché et les retards', () => {
  const c = statusCounts(tasks, TODAY);
  assert.equal(c.all, 5);
  assert.equal(c.VALIDEE, 2);
  assert.equal(c.EN_COURS, 2, 'chrono arrêté ou pas, une tâche en cours reste « En cours »');
  assert.equal(c.TERMINEE, 1);
  assert.equal(c.DECLAREE, 0);
  assert.equal(c.late, 2);
});

test('matchesTab filtre par onglet', () => {
  assert.deepEqual(tasks.filter((t) => matchesTab(t, 'late', TODAY)).map((t) => t.id), [1, 2]);
  assert.deepEqual(tasks.filter((t) => matchesTab(t, 'EN_COURS', TODAY)).map((t) => t.id), [2, 5]);
  assert.equal(tasks.filter((t) => matchesTab(t, 'all', TODAY)).length, 5);
});

test('deadlineCell écrit le retard en clair', () => {
  assert.deepEqual(deadlineCell(tasks[0], TODAY), { text: '31 août · 114 j de retard', tone: 'late' });
  assert.deepEqual(deadlineCell(tasks[2], TODAY), { text: '1 janv.', tone: 'normal' });
  assert.deepEqual(deadlineCell(tasks[3], TODAY), { text: '—', tone: 'none' });
  assert.deepEqual(deadlineCell(tasks[4], TODAY), { text: "Aujourd'hui", tone: 'soon' });
});
