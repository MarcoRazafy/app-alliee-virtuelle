import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeKey, groupOf, isHidden, patchStyle, pruneLayout, resolveStyle, rowCode, toCss, visibleReport } from './reportLayout.js';
import { hexToHsv, hsvToHex, normalizeHex, rgbToHex } from './color.js';

const task = (id, extra = {}) => ({ id, title: `Tâche ${id}`, late: false, waiting_client: false, deadline: null, ...extra });

function sample() {
  const a = task('a', { late: true, deadline: '2026-12-01' });
  const b = task('b', { waiting_client: true, deadline: '2027-01-05' });
  const c = task('c', { deadline: '2027-01-02' });
  return {
    generated_on: '2026-12-30',
    projects: [
      { id: 'p1', name: 'Site', done: [task('d')], todo: [a, b], doing: [a], planned: [], feedback: [b], percent: 33 },
      { id: 'p2', name: 'Logo', done: [], todo: [c], doing: [], planned: [c], feedback: [], percent: 0 },
    ],
    kpis: { done: 1, todo: 3, projects: 2, late: 1, waiting: 1 },
    deadlines: [a, c, b],
    waiting: [b],
  };
}

test('un élément répété appartient à un groupe, un élément unique non', () => {
  assert.equal(groupOf('task:7b:title'), 'all:task-title');
  assert.equal(groupOf('task:7b:link2'), 'all:task-link');
  assert.equal(groupOf(`project:p1:ind-${rowCode('Ventes')}-label`), 'all:project-ind-label');
  assert.equal(groupOf('project:p1'), null);
  assert.equal(groupOf('title'), null);
});

test('retirer un groupe retire chacun de ses éléments', () => {
  assert.equal(isHidden(['all:task-note'], 'task:7b:note'), true);
  assert.equal(isHidden(['all:task-note'], 'task:7b:title'), false);
  assert.equal(isHidden(['title'], 'title'), true);
});

test('la mise en forme d’un texte passe avant celle de son groupe', () => {
  let styles = patchStyle({}, 'task:a:title', { b: false, color: '#112233' }, true);
  styles = patchStyle(styles, 'task:b:title', { b: true });
  assert.deepEqual(resolveStyle(styles, 'task:a:title'), { b: false, color: '#112233' });
  assert.deepEqual(resolveStyle(styles, 'task:b:title'), { b: true, color: '#112233' });
  // Appliquer à tous remplace les réglages à part.
  styles = patchStyle(styles, 'task:a:title', { b: undefined }, true);
  assert.deepEqual(styles, { 'all:task-title': { color: '#112233' } });
});

test('toCss ne change que ce qui est réglé', () => {
  assert.equal(toCss({}), undefined);
  assert.deepEqual(toCss({ b: false, u: true, s: true, size: 20 }), { fontWeight: 400, textDecorationLine: 'underline line-through', fontSize: 20 });
  assert.deepEqual(toCss({ u: false }), { textDecorationLine: 'none' });
});

test('un projet ou une tâche retirés ne comptent plus dans les chiffres', () => {
  const report = sample();
  assert.equal(visibleReport(report, ['title']), report);
  const noProject = visibleReport(report, ['project:p1']);
  assert.deepEqual(noProject.kpis, { done: 0, todo: 1, projects: 1, late: 0, waiting: 0 });
  assert.deepEqual(noProject.deadlines.map((t) => t.id), ['c']);
  const noTask = visibleReport(report, ['task:a']);
  assert.equal(noTask.projects[0].percent, 50);
  assert.deepEqual(noTask.projects[0].doing, []);
  assert.equal(noTask.kpis.late, 0);
  // Son propre tableau de bord reste lisible.
  assert.equal(visibleReport(report, ['project:p1'], 'p1').projects.length, 2);
});

test('les réglages des tâches disparues sont oubliés', () => {
  const layout = {
    styles: { title: { b: true }, 'task:vieux:title': { b: true } },
    hidden: ['task:a', 'task:vieux', 'all:task-note', 'project:p2'],
    rewrites: { 'project:p9:name': { from: 'x', text: 'y' } },
  };
  assert.deepEqual(pruneLayout(layout, sample()), {
    styles: { title: { b: true } },
    hidden: ['task:a', 'all:task-note', 'project:p2'],
    rewrites: {},
  });
});

test('describeKey nomme les éléments', () => {
  const { projects } = sample();
  assert.equal(describeKey('project:p1', {}, projects), 'Projet « Site »');
  assert.equal(describeKey('task:a:note', {}, projects), 'Note · Tâche a');
  assert.equal(describeKey('all:task-note'), 'Toutes les notes');
  assert.equal(describeKey('title', { title: 'ÉTAT' }), 'Texte « ÉTAT »');
});

test('les couleurs passent du code à la teinte et reviennent identiques', () => {
  for (const hex of ['#2e2562', '#072144', '#ef9212', '#000000', '#ffffff', '#00ff00', '#7f7f7f']) {
    assert.equal(hsvToHex(hexToHsv(hex)), hex);
  }
  assert.equal(normalizeHex('2E2562'), '#2e2562');
  assert.equal(normalizeHex('#abc'), '#aabbcc');
  assert.equal(normalizeHex('bleu'), null);
  assert.equal(rgbToHex('rgb(7, 33, 68)'), '#072144');
});
