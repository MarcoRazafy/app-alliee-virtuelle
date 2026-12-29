const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isValidEmail,
  isValidPassword,
  isValidPriority,
  isValidTitle,
  isFutureDate,
  isTodayOrFuture,
  normalizeLink,
} = require('../src/utils/validators');

test('normalizeLink : garde les liens web, ajoute https:// si besoin, refuse le reste', () => {
  assert.equal(normalizeLink('https://docs.google.com/document/d/abc'), 'https://docs.google.com/document/d/abc');
  assert.equal(normalizeLink('  www.canva.com/design/x  '), 'https://www.canva.com/design/x');
  assert.equal(normalizeLink('http://exemple.mg'), 'http://exemple.mg/');
  assert.equal(normalizeLink('javascript:alert(1)'), null);
  assert.equal(normalizeLink('ftp://serveur.test/fichier'), null);
  assert.equal(normalizeLink('pas un lien'), null);
  assert.equal(normalizeLink('motseul'), null);
  assert.equal(normalizeLink(''), null);
  assert.equal(normalizeLink(null), null);
  assert.equal(normalizeLink(`https://a.test/${'x'.repeat(2001)}`), null);
});

test('isValidEmail : accepte un email correct, refuse le reste', () => {
  assert.equal(isValidEmail('marco@alliee.test'), true);
  assert.equal(isValidEmail('a@b.co'), true);
  assert.equal(isValidEmail('sansarobase'), false);
  assert.equal(isValidEmail('manque@point'), false);
  assert.equal(isValidEmail(''), false);
  assert.equal(isValidEmail(null), false);
});

test('isValidPassword : au moins 8 caractères', () => {
  assert.equal(isValidPassword('1234567'), false);
  assert.equal(isValidPassword('12345678'), true);
  assert.equal(isValidPassword(12345678), false);
});

test('isValidPriority : sensible à la casse, valeurs autorisées seulement', () => {
  assert.equal(isValidPriority('URGENT'), true);
  assert.equal(isValidPriority('NORMALE'), true);
  assert.equal(isValidPriority('urgent'), false);
  assert.equal(isValidPriority('MOYENNE'), false);
});

test('isValidTitle : non vide et < 255 caractères', () => {
  assert.equal(isValidTitle('Rédiger le rapport'), true);
  assert.equal(isValidTitle('   '), false);
  assert.equal(isValidTitle(''), false);
  assert.equal(isValidTitle('x'.repeat(254)), true);
  assert.equal(isValidTitle('x'.repeat(255)), false);
  assert.equal(isValidTitle(null), false);
});

test('isFutureDate : vrai seulement pour une date strictement future', () => {
  assert.equal(isFutureDate(null), false);
  assert.equal(isFutureDate('pas-une-date'), false);
  assert.equal(isFutureDate('2000-01-01'), false);
  assert.equal(isFutureDate('2999-01-01'), true);
});

test("isTodayOrFuture : accepte aujourd'hui et le futur, refuse le passé", () => {
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  assert.equal(isTodayOrFuture(null), false);
  assert.equal(isTodayOrFuture('pas-une-date'), false);
  assert.equal(isTodayOrFuture('2000-01-01'), false);
  assert.equal(isTodayOrFuture(todayStr), true);
  assert.equal(isTodayOrFuture('2999-01-01'), true);
});
