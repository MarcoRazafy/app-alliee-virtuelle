import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  markOccasionSeen,
  newYearOccasion,
  previewOccasion,
  timeUntilNewYear,
  wasOccasionSeen,
} from './newYearGreeting.js';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

test('le 30 décembre (dernier jour de travail) annonce l’année suivante', () => {
  assert.deepEqual(newYearOccasion(new Date(2026, 11, 30, 9, 0)), { kind: 'eve', year: 2027 });
  assert.deepEqual(newYearOccasion(new Date(2026, 11, 30, 23, 59)), { kind: 'eve', year: 2027 });
});

test('en janvier, c’est « Bonne année » pour l’année en cours', () => {
  assert.deepEqual(newYearOccasion(new Date(2027, 0, 1, 0, 5)), { kind: 'new-year', year: 2027 });
  assert.deepEqual(newYearOccasion(new Date(2027, 0, 31, 18, 0)), { kind: 'new-year', year: 2027 });
});

test('aucune fenêtre le reste de l’année', () => {
  assert.equal(newYearOccasion(new Date(2026, 11, 29, 12, 0)), null);
  // Le 31 n'est pas travaillé : plus de fenêtre ce jour-là.
  assert.equal(newYearOccasion(new Date(2026, 11, 31, 12, 0)), null);
  assert.equal(newYearOccasion(new Date(2027, 1, 1, 8, 0)), null);
  assert.equal(newYearOccasion(new Date('invalide')), null);
});

test('la fenêtre n’apparaît qu’une fois par personne et par occasion', () => {
  const storage = memoryStorage();
  const eve = { kind: 'eve', year: 2027 };
  const ny = { kind: 'new-year', year: 2027 };
  assert.equal(wasOccasionSeen(storage, 'u1', eve), false);
  markOccasionSeen(storage, 'u1', eve);
  assert.equal(wasOccasionSeen(storage, 'u1', eve), true);
  assert.equal(wasOccasionSeen(storage, 'u1', ny), false);
  assert.equal(wasOccasionSeen(storage, 'u2', eve), false);
});

test('un stockage indisponible ne casse rien', () => {
  const broken = {
    getItem() {
      throw new Error('bloqué');
    },
    setItem() {
      throw new Error('bloqué');
    },
  };
  assert.equal(wasOccasionSeen(broken, 'u1', { kind: 'eve', year: 2027 }), false);
  assert.doesNotThrow(() => markOccasionSeen(broken, 'u1', { kind: 'eve', year: 2027 }));
});

test('l’aperçu se demande par l’adresse', () => {
  const now = new Date(2026, 11, 28);
  assert.deepEqual(previewOccasion('?apercu-nouvel-an=veille', now), { kind: 'eve', year: 2027, preview: true });
  assert.deepEqual(previewOccasion('?apercu-nouvel-an=bonne-annee', now), { kind: 'new-year', year: 2027, preview: true });
  assert.equal(previewOccasion('?autre=1', now), null);
  assert.equal(previewOccasion('', now), null);
});

test('compte à rebours jusqu’au 1er janvier', () => {
  assert.equal(timeUntilNewYear(new Date(2026, 11, 30, 9, 55, 0)), '1 jour 14 h 05 min');
  assert.equal(timeUntilNewYear(new Date(2026, 11, 30, 16, 48, 0)), '1 jour 7 h 12 min');
  assert.equal(timeUntilNewYear(new Date(2026, 11, 29, 10, 0, 0)), '2 jours 14 h 00 min');
  assert.equal(timeUntilNewYear(new Date(2026, 11, 31, 23, 15, 0)), '45 min');
  assert.equal(timeUntilNewYear(new Date(2026, 11, 31, 16, 48, 0)), '7 h 12 min');
  assert.equal(timeUntilNewYear(new Date(2026, 11, 31, 23, 59, 30)), "moins d'une minute");
});
