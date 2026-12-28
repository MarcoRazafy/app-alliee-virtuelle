import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterSessions, groupByPeriod, groupSessions, shortTitle } from './assistantSessions.js';

const ROWS = [
  { id: 'a1', session_id: 's1', question: 'Qui est en retard ?', answer: '**Lina** a 2 tâches en retard.', created_at: '2026-12-28T09:00:00Z' },
  { id: 'a2', session_id: 's1', question: 'Et Tojo ?', answer: 'Tojo est à jour.', created_at: '2026-12-28T09:05:00Z' },
  { id: 'b1', session_id: 's2', title: 'Bilan', question: 'Résume la semaine', answer: '- 12 tâches confirmées', created_at: '2026-12-20T10:00:00Z' },
  { id: 'c1', question: 'Sans session', answer: 'Réponse', created_at: '2026-12-26T10:00:00Z' },
];

test('regroupe les échanges par conversation, la plus récente en premier', () => {
  const sessions = groupSessions(ROWS);
  assert.deepEqual(sessions.map((s) => s.id), ['s1', 'c1', 's2']);
  assert.deepEqual(sessions[0].messages.map((m) => m.id), ['a1', 'a2']);
  assert.equal(sessions[0].title, 'Qui est en retard ?');
  assert.equal(sessions[0].subtitle, 'Tojo est à jour.');
  assert.equal(sessions[2].title, 'Bilan');
  assert.equal(sessions[2].subtitle, '12 tâches confirmées');
});

test('la recherche regarde le titre et le texte des messages', () => {
  const sessions = groupSessions(ROWS);
  assert.deepEqual(filterSessions(sessions, 'tojo').map((s) => s.id), ['s1']);
  assert.deepEqual(filterSessions(sessions, 'BILAN').map((s) => s.id), ['s2']);
  assert.equal(filterSessions(sessions, '  ').length, 3);
});

test("classe les conversations en Aujourd'hui, Cette semaine et Plus ancien", () => {
  const groups = groupByPeriod(groupSessions(ROWS), new Date('2026-12-28T15:00:00Z'));
  assert.deepEqual(
    groups.map((g) => [g.label, g.items.map((s) => s.id)]),
    [
      ["Aujourd'hui", ['s1']],
      ['Cette semaine', ['c1']],
      ['Plus ancien', ['s2']],
    ]
  );
});

test('raccourcit les titres trop longs', () => {
  assert.equal(shortTitle('Court'), 'Court');
  assert.equal(shortTitle('a'.repeat(80), 10), `${'a'.repeat(9)}…`);
});
