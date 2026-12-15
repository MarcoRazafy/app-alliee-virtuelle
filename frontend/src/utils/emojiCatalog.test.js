import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMMENT_REACTIONS, EMOJI_CATEGORIES, MESSAGE_REACTIONS } from './emojiCatalog.js';

const allEmojis = EMOJI_CATEGORIES.flatMap((c) => c.emojis);

test('le sélecteur propose environ 150 emojis répartis en catégories', () => {
  assert.ok(EMOJI_CATEGORIES.length >= 5);
  assert.ok(new Set(allEmojis).size >= 150, `${new Set(allEmojis).size} emojis distincts`);
  for (const category of EMOJI_CATEGORIES) {
    assert.ok(category.id && category.label && category.icon, category.id);
    assert.equal(new Set(category.emojis).size, category.emojis.length, `doublon dans ${category.id}`);
  }
});

test('le visage entouré de cœurs 🥰 est partout', () => {
  assert.ok(EMOJI_CATEGORIES.find((c) => c.id === 'hearts').emojis.includes('🥰'));
  assert.ok(MESSAGE_REACTIONS.includes('🥰'));
  assert.ok(COMMENT_REACTIONS.includes('🥰'));
});

test('les réactions déjà utilisées restent disponibles', () => {
  for (const emoji of ['👍', '❤️', '😂', '😮', '😢', '👏']) assert.ok(MESSAGE_REACTIONS.includes(emoji), emoji);
  assert.equal(COMMENT_REACTIONS[0], '✔️');
});

test('les listes de réactions sont identiques à celles acceptées par le serveur', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../../../backend/src/utils/reactions.js', import.meta.url), 'utf8');
  const listOf = (name) => JSON.parse(source.match(new RegExp(`${name} = (\\[[^\\]]*\\])`))[1].replace(/'/g, '"'));
  assert.deepEqual(MESSAGE_REACTIONS, listOf('MESSAGE_REACTIONS'));
  assert.deepEqual(COMMENT_REACTIONS, listOf('COMMENT_REACTIONS'));
});
