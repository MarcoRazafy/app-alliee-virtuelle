import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPickerGroups, initialsOf } from './assigneePicker.js';

const employees = [
  { id: 'e1', full_name: 'Sarah Rakoto' },
  { id: 'e2', full_name: 'Nantenaina Rabe' },
];
const externals = [
  { id: 'x1', full_name: 'Nadia Benali', company: 'Imprimerie Lumière', is_active: true },
  { id: 'x2', full_name: 'Julien Morel', company: 'Studio Pixel', is_active: true },
  { id: 'x3', full_name: 'Tojo Randria', company: null, is_active: false },
];

test("sans recherche : toute l'équipe et les externes actifs, sans ceux déjà sur la tâche", () => {
  const groups = buildPickerGroups({ employees, externals, takenEmployeeIds: ['e1'], takenExternalIds: ['x2'] });
  assert.deepEqual(groups.team.map((p) => p.id), ['e2']);
  assert.deepEqual(groups.externals.map((p) => p.id), ['x1'], 'un externe archivé ne se propose pas');
  assert.equal(groups.canCreate, false);
});

test('la recherche ignore les accents et cherche aussi dans la société', () => {
  const byCompany = buildPickerGroups({ employees, externals, query: 'lumiere' });
  assert.deepEqual(byCompany.externals.map((p) => p.id), ['x1']);
  assert.deepEqual(byCompany.team, []);
  const byName = buildPickerGroups({ employees, externals, query: 'na' });
  assert.deepEqual(byName.team.map((p) => p.id), ['e2']);
  assert.deepEqual(byName.externals.map((p) => p.id), ['x1']);
  assert.equal(byName.externals[0].meta, 'Imprimerie Lumière');
});

test('on propose de créer un externe seulement si le nom tapé est nouveau', () => {
  assert.equal(buildPickerGroups({ employees, externals, query: 'Paul Rasolo' }).canCreate, true);
  assert.equal(buildPickerGroups({ employees, externals, query: 'julien morel' }).canCreate, false);
  assert.equal(buildPickerGroups({ employees, externals, query: 'p' }).canCreate, false, 'au moins 2 lettres');
});

test('initialsOf garde les deux premières initiales', () => {
  assert.equal(initialsOf('Julien Morel'), 'JM');
  assert.equal(initialsOf('  anaïs '), 'A');
  assert.equal(initialsOf(''), '');
});
