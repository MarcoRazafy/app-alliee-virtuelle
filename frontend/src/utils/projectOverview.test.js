import { test } from 'node:test';
import assert from 'node:assert/strict';
import { confirmedPercent, defaultSpaceId, filterTree, spaceOverview, statusSegments } from './projectOverview.js';

const tree = [
  { id: 'vide', name: 'adada', folders: [] },
  {
    id: 'ops',
    name: 'Espace Opérations',
    folders: [
      {
        id: 'cli',
        name: 'Clients',
        lists: [
          { id: 'fac', name: 'Facturation', task_count: 19, late_count: 2, status_counts: { DECLAREE: 3, VALIDEE: 4 } },
          { id: 'sui', name: 'Suivi clients', task_count: 13, late_count: 0, status_counts: { DECLAREE: 1 } },
        ],
      },
      {
        id: 'int',
        name: 'Interne',
        lists: [{ id: 'tec', name: 'Technique', task_count: 22, late_count: 3, status_counts: {} }],
      },
    ],
  },
];

test('vue d’ensemble : retards d’abord, totaux de l’espace', () => {
  const { lists, totals, folderCount } = spaceOverview(tree[1]);
  assert.deepEqual(lists.map((l) => l.id), ['tec', 'fac', 'sui']);
  assert.equal(lists[1].folderName, 'Clients');
  assert.deepEqual(totals, { lists: 3, tasks: 54, declared: 4, late: 5 });
  assert.equal(folderCount, 2);
  assert.deepEqual(spaceOverview(tree[0]).totals, { lists: 0, tasks: 0, declared: 0, late: 0 });
});

test('espace par défaut : le premier qui a des listes', () => {
  assert.equal(defaultSpaceId(tree), 'ops');
  assert.equal(defaultSpaceId([{ id: 'a', folders: [] }]), 'a');
  assert.equal(defaultSpaceId([]), null);
});

test('barre d’avancement : pourcentages, statuts vides omis', () => {
  const segs = statusSegments({ VALIDEE: 1, EN_COURS: 1, CONFIRMEE: 2 });
  assert.deepEqual(segs.map((s) => [s.key, s.percent]), [['VALIDEE', 25], ['EN_COURS', 25], ['CONFIRMEE', 50]]);
  assert.deepEqual(statusSegments({}), []);
  assert.equal(confirmedPercent({ VALIDEE: 2, CONFIRMEE: 1 }), 33);
  assert.equal(confirmedPercent({}), 0);
});

test('filtre de l’arbre : liste, dossier ou espace, sans tenir compte de la casse', () => {
  assert.deepEqual(filterTree(tree, 'factu').map((s) => s.folders.map((f) => f.lists.map((l) => l.id))), [[['fac']]]);
  assert.equal(filterTree(tree, 'interne')[0].folders[0].lists.length, 1);
  assert.equal(filterTree(tree, 'ADADA')[0].id, 'vide');
  assert.equal(filterTree(tree, '  ').length, 2);
  assert.equal(filterTree(tree, 'zzz').length, 0);
});

test('filtre de l’arbre : un projet trouvé par son nom garde toutes ses listes', () => {
  const clients = [{
    id: 'c', name: 'Clients actifs', folders: [{
      id: 'paule', name: 'Paule', projects: [{ id: 'p1', name: 'Lancement janvier' }],
      lists: [{ id: 'a', name: 'Cohorte', project_id: 'p1' }, { id: 'b', name: 'Pubs', project_id: 'p1' }, { id: 'x', name: 'Divers', project_id: null }],
    }],
  }];
  assert.deepEqual(filterTree(clients, 'lancement')[0].folders[0].lists.map((l) => l.id), ['a', 'b']);
});
