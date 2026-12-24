const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePeriod } = require('../src/utils/aiPeriod');

// Jeudi 24 décembre 2026
const TODAY = '2026-12-24';
const p = (question) => {
  const r = parsePeriod(question, TODAY);
  return r && [r.from, r.to];
};

test('sans période dans la question : null (on garde les 30 derniers jours)', () => {
  assert.equal(parsePeriod('Qui a le plus de tâches en retard ?', TODAY), null);
});

test("aujourd'hui, hier, avant-hier", () => {
  assert.deepEqual(p("Combien d'heures aujourd'hui ?"), ['2026-12-24', '2026-12-24']);
  assert.deepEqual(p('Qui a travaillé hier ?'), ['2026-12-23', '2026-12-23']);
  assert.deepEqual(p('et avant-hier ?'), ['2026-12-22', '2026-12-22']);
});

test('cette semaine et la semaine dernière (lundi → dimanche)', () => {
  assert.deepEqual(p('Résume cette semaine'), ['2026-12-21', '2026-12-24']);
  assert.deepEqual(p('Tâches confirmées la semaine dernière'), ['2026-12-14', '2026-12-20']);
});

test('ce mois-ci, le mois dernier', () => {
  assert.deepEqual(p('Statistiques de ce mois-ci'), ['2026-12-01', '2026-12-24']);
  assert.deepEqual(p('Et le mois dernier ?'), ['2026-11-01', '2026-11-30']);
});

test('un mois nommé, avec ou sans année', () => {
  assert.deepEqual(p('Combien de tâches confirmées en novembre ?'), ['2026-11-01', '2026-11-30']);
  assert.deepEqual(p('Bilan de février 2025'), ['2025-02-01', '2025-02-28']);
  assert.equal(parsePeriod('Bilan de décembre', TODAY).label, 'décembre 2026');
});

test('les N derniers jours', () => {
  assert.deepEqual(p('Sur les 7 derniers jours'), ['2026-12-18', '2026-12-24']);
});

test('une plage de dates explicite', () => {
  assert.deepEqual(p('Du 1/12 au 15/12'), ['2026-12-01', '2026-12-15']);
  assert.deepEqual(p('entre le 01/11/2026 et le 10/11/2026'), ['2026-11-01', '2026-11-10']);
});
