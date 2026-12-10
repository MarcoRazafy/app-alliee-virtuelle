import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deadlineDateOf, deadlineInfo, formatDeadlineDate } from './deadlineBadge.js';

process.env.TZ = 'Indian/Antananarivo';

const TODAY = '2026-12-10';

test('une échéance envoyée par un serveur en UTC tombe le bon jour', () => {
  assert.equal(deadlineDateOf('2026-12-10T00:00:00.000Z'), '2026-12-10');
  assert.equal(deadlineInfo('2026-12-10T00:00:00.000Z', TODAY).label, "Aujourd'hui");
});

test('une échéance envoyée par un serveur à l’heure de Madagascar n’est plus décalée d’un jour', () => {
  assert.equal(deadlineDateOf('2026-12-09T21:00:00.000Z'), '2026-12-10');
  assert.equal(deadlineInfo('2026-12-09T21:00:00.000Z', TODAY).label, "Aujourd'hui");
  assert.equal(deadlineInfo('2026-12-10T21:00:00.000Z', TODAY).label, 'Demain');
});

test('une date simple AAAA-MM-JJ est lue telle quelle', () => {
  assert.equal(deadlineDateOf('2026-12-10'), '2026-12-10');
  assert.equal(deadlineInfo('2026-12-10', TODAY).urgency, 'today');
});

test('les libellés suivent l’écart en jours avec le jour ouvré', () => {
  assert.deepEqual(
    ['2026-12-08', '2026-12-09', '2026-12-11', '2026-12-13', '2026-12-20'].map((d) => deadlineInfo(d, TODAY).label),
    ['Retard 2 j', 'Retard 1 j', 'Demain', 'Dans 3 j', '20 déc.']
  );
  assert.equal(deadlineInfo('2026-12-08', TODAY).urgency, 'overdue');
  assert.equal(deadlineInfo('2026-12-13', TODAY).urgency, 'soon');
  assert.equal(deadlineInfo('2026-12-20', TODAY).urgency, 'normal');
});

test('le calcul franchit les fins de mois et d’année', () => {
  assert.equal(deadlineInfo('2026-03-01', '2026-02-28').label, 'Demain');
  assert.equal(deadlineInfo('2026-12-31', '2027-01-02').label, 'Retard 2 j');
});

test('une échéance absente ou illisible ne produit pas de badge', () => {
  assert.equal(deadlineInfo(null, TODAY), null);
  assert.equal(deadlineInfo('', TODAY), null);
  assert.equal(deadlineInfo('pas une date', TODAY), null);
});

test('la date complète de l’infobulle est au format français', () => {
  assert.equal(formatDeadlineDate('2026-12-10'), '10/12/2026');
  assert.equal(formatDeadlineDate(null), '');
});
