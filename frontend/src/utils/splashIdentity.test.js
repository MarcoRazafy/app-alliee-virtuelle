import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialsOf, splashDateLabel } from './splashIdentity.js';

test('initialsOf prend la première et la dernière initiale', () => {
  assert.equal(initialsOf('Marco Razafy'), 'MR');
  assert.equal(initialsOf('jean paul rakoto'), 'JR');
  assert.equal(initialsOf('  Hery  '), 'H');
  assert.equal(initialsOf(undefined), '');
});

test('splashDateLabel donne le jour en français avec majuscule (heure de Madagascar)', () => {
  assert.equal(splashDateLabel(new Date('2026-12-23T06:00:00Z')), 'Mercredi 23 décembre');
  assert.equal(splashDateLabel(new Date('2026-12-23T22:30:00Z')), 'Jeudi 24 décembre');
});
