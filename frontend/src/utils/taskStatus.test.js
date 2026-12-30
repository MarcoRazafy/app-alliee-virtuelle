import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STATUS_PILL, TASK_STATUSES, isTaskLate, isWorkable } from './taskStatus.js';
import { STATUS_TABS, statusCounts } from './myTasksView.js';
import { STATUS_ORDER, statusSegments } from './projectOverview.js';

const css = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('chaque statut a sa couleur dans les deux thèmes, sa pastille, son point et son segment de barre', () => {
  const tokens = css('../styles/tokens.css');
  const app = css('../styles/app.css');
  const admin = css('../styles/admin.css');
  for (const { tone } of TASK_STATUSES) {
    assert.equal(tokens.split(`--status-${tone}:`).length - 1, 2, tone);
    assert.equal(tokens.split(`--status-${tone}-ink:`).length - 1, 2, tone);
    assert.ok(app.includes(`.pill--st-${tone} {`), tone);
    assert.ok(app.includes(`.status-dot--${tone} {`), tone);
    assert.ok(admin.includes(`.lists-sbar-seg--${tone} {`), tone);
  }
});

test('« À reprendre » est proposé partout, entre « En cours » et « À valider »', () => {
  const values = ['DECLAREE', 'VALIDEE', 'EN_COURS', 'A_REPRENDRE', 'TERMINEE', 'CONFIRMEE'];
  assert.deepEqual(TASK_STATUSES.map((s) => s.value), values);
  assert.deepEqual(STATUS_ORDER.map((s) => s.key), values);
  assert.deepEqual(STATUS_TABS.map((t) => t.value), ['all', ...values, 'late']);
  assert.equal(STATUS_PILL.A_REPRENDRE.label, 'À reprendre');
});

test('une tâche à reprendre se travaille, se compte et peut être en retard', () => {
  const task = { status: 'A_REPRENDRE', deadline: '2026-12-20' };
  assert.equal(isWorkable(task), true);
  assert.equal(isWorkable({ status: 'TERMINEE' }), false);
  assert.equal(isWorkable(null), false);
  assert.equal(isTaskLate(task, '2026-12-30'), true);
  assert.equal(statusCounts([task], '2026-12-30').A_REPRENDRE, 1);
  assert.deepEqual(statusSegments({ A_REPRENDRE: 1, VALIDEE: 3 }).map((s) => [s.tone, s.percent]), [['todo', 75], ['redo', 25]]);
});
