import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BIRTHDAY_PENDING_KEY,
  birthdayHeadline,
  consumeBirthdayPending,
  firstNameOf,
  joinNames,
  markBirthdayPending,
  markSeenOn,
  splitBirthdays,
  wasSeenOn,
} from './birthdayPoster.js';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

const PAUL = { id: 'p', first_name: 'Paul', full_name: 'Paul Rakoto' };
const ANDO = { id: 'a', first_name: 'Ando', full_name: 'Ando Rabe' };
const MIRA = { id: 'm', first_name: null, full_name: 'Mira Razafy' };

test('l’affiche n’est demandée qu’une fois après la connexion', () => {
  const session = memoryStorage();
  assert.equal(consumeBirthdayPending(session), false);
  markBirthdayPending(session);
  assert.equal(session.getItem(BIRTHDAY_PENDING_KEY), '1');
  assert.equal(consumeBirthdayPending(session), true);
  assert.equal(consumeBirthdayPending(session), false);
});

test('une fois vue, l’affiche ne revient pas le même jour, mais revient le lendemain', () => {
  const local = memoryStorage();
  assert.equal(wasSeenOn(local, 'u1', '2026-12-15'), false);
  markSeenOn(local, 'u1', '2026-12-15');
  assert.equal(wasSeenOn(local, 'u1', '2026-12-15'), true);
  assert.equal(wasSeenOn(local, 'u1', '2026-12-16'), false);
  assert.equal(wasSeenOn(local, 'u2', '2026-12-15'), false, 'chaque utilisateur a son propre suivi');
});

test('un stockage indisponible ne fait pas planter l’affiche', () => {
  const broken = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('denied'); },
    removeItem() { throw new Error('denied'); },
  };
  assert.doesNotThrow(() => markBirthdayPending(broken));
  assert.equal(consumeBirthdayPending(broken), false);
  assert.doesNotThrow(() => markSeenOn(broken, 'u1', '2026-12-15'));
  assert.equal(wasSeenOn(broken, 'u1', '2026-12-15'), false);
});

test('la personne fêtée est séparée de ses collègues', () => {
  assert.deepEqual(splitBirthdays([PAUL, ANDO], 'a'), { me: ANDO, others: [PAUL] });
  assert.deepEqual(splitBirthdays([PAUL], 'x'), { me: null, others: [PAUL] });
  assert.deepEqual(splitBirthdays(null, 'x'), { me: null, others: [] });
});

test('le prénom vient du profil, sinon du nom complet', () => {
  assert.equal(firstNameOf(PAUL), 'Paul');
  assert.equal(firstNameOf(MIRA), 'Mira');
  assert.equal(firstNameOf({}), '');
});

test('les prénoms sont joints à la française', () => {
  assert.equal(joinNames(['Paul']), 'Paul');
  assert.equal(joinNames(['Paul', 'Ando']), 'Paul et Ando');
  assert.equal(joinNames(['Paul', 'Ando', 'Mira']), 'Paul, Ando et Mira');
  assert.equal(joinNames([]), '');
});

test('le titre élide « de » devant une voyelle', () => {
  assert.equal(birthdayHeadline([PAUL]), 'C’est l’anniversaire de Paul aujourd’hui !');
  assert.equal(birthdayHeadline([ANDO]), 'C’est l’anniversaire d’Ando aujourd’hui !');
  assert.equal(birthdayHeadline([PAUL, ANDO, MIRA]), 'C’est l’anniversaire de Paul, Ando et Mira aujourd’hui !');
  assert.equal(birthdayHeadline([]), '');
});
