import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildThreads,
  filterThreads,
  isDockHiddenOn,
  maxWindowsFor,
  openWindow,
  previewText,
  replaceWindow,
  threadKey,
  totalUnread,
  windowConcerned,
} from './dockHelpers.js';

const conversations = [
  { other_user_id: 'u1', other_user_name: 'Éléonore Rakoto', last_message_at: '2026-12-08T10:00:00Z', last_message_content: '<p>Salut&nbsp;!</p>', unread_count: 2 },
  { other_user_id: 'u2', other_user_name: 'Jean Dupont', last_message_at: '2026-12-09T09:00:00Z', last_message_content: null, unread_count: 0 },
];
const groups = [
  { id: 'g1', name: 'Équipe design', last_message_at: null, created_at: '2026-12-09T08:00:00Z', last_message_content: '📎 Pièce jointe', unread_count: 3, has_avatar: true, member_count: 4 },
];

test('la messagerie flottante est masquée sur la messagerie et les pages publiques', () => {
  for (const path of ['/messaging', '/admin/messaging', '/login', '/register', '/a-propos', '/assistant', '/admin/assistant']) assert.equal(isDockHiddenOn(path), true, path);
  for (const path of ['/dashboard', '/admin/users', '/tasks/12', '/my-day']) assert.equal(isDockHiddenOn(path), false, path);
});

test('aperçu : HTML retiré, entités décodées, espaces resserrés', () => {
  assert.equal(previewText('<p>Bonjour&nbsp;<strong>toi</strong></p><p>Ça va&nbsp;?</p>'), 'Bonjour toi Ça va ?');
  assert.equal(previewText('a<br>b &amp; c &lt;3'), 'a b & c <3');
  assert.equal(previewText(null), '');
});

test('conversations et groupes fusionnés, le plus récent en premier', () => {
  const threads = buildThreads(conversations, groups);
  assert.deepEqual(threads.map(threadKey), ['private:u2', 'group:g1', 'private:u1']);
  assert.equal(threads[2].preview, 'Salut !');
  assert.equal(threads[1].memberCount, 4);
  assert.equal(totalUnread(threads), 5);
});

test('recherche par nom ou aperçu, sans tenir compte des accents', () => {
  const threads = buildThreads(conversations, groups);
  assert.deepEqual(filterThreads(threads, 'eleonore').map(threadKey), ['private:u1']);
  assert.deepEqual(filterThreads(threads, 'equipe').map(threadKey), ['group:g1']);
  assert.deepEqual(filterThreads(threads, 'salut').map(threadKey), ['private:u1']);
  assert.equal(filterThreads(threads, '').length, 3);
});

test('nombre de fenêtres selon la largeur de l’écran', () => {
  assert.equal(maxWindowsFor(800), 1);
  assert.equal(maxWindowsFor(1100), 2);
  assert.equal(maxWindowsFor(1440), 3);
  assert.equal(maxWindowsFor(2560), 3);
});

test('ouvrir une fenêtre : la plus récente est collée à la barre, la plus ancienne se ferme', () => {
  const a = { type: 'private', id: 'a', name: 'A' };
  const b = { type: 'private', id: 'b', name: 'B' };
  const c = { type: 'group', id: 'c', name: 'C' };
  let windows = openWindow([], a, 2);
  windows = openWindow(windows, b, 2);
  assert.deepEqual(windows.map(threadKey), ['private:b', 'private:a']);
  windows = openWindow(windows, c, 2);
  assert.deepEqual(windows.map(threadKey), ['group:c', 'private:b']);
});

test('rouvrir une fenêtre réduite la ramène au premier plan et la déplie', () => {
  const windows = [
    { type: 'private', id: 'a', name: 'A', minimized: false },
    { type: 'private', id: 'b', name: 'B', minimized: true },
  ];
  const next = openWindow(windows, { type: 'private', id: 'b', name: 'B' }, 3);
  assert.deepEqual(next.map(threadKey), ['private:b', 'private:a']);
  assert.equal(next[0].minimized, false);
});

test('« Nouveau message » devient la conversation choisie, sans doublon', () => {
  const windows = [
    { type: 'new', id: 'new', name: 'Nouveau message' },
    { type: 'private', id: 'x', name: 'X' },
  ];
  const picked = replaceWindow(windows, 'new:new', { type: 'private', id: 'y', name: 'Y', hasAvatar: true });
  assert.deepEqual(picked.map(threadKey), ['private:y', 'private:x']);
  assert.equal(picked[0].hasAvatar, true);
  const already = replaceWindow(windows, 'new:new', { type: 'private', id: 'x', name: 'X' });
  assert.deepEqual(already.map(threadKey), ['private:x']);
});

test('un événement temps réel ne recharge que la fenêtre concernée', () => {
  const alice = { type: 'private', id: 'alice' };
  const team = { type: 'group', id: 'g1' };
  assert.equal(windowConcerned(alice, { scope: 'private', authorId: 'alice', recipientId: 'me' }), true);
  assert.equal(windowConcerned(alice, { scope: 'private', authorId: 'me', recipientId: 'alice' }), true);
  assert.equal(windowConcerned(alice, { scope: 'private', authorId: 'bob', recipientId: 'me' }), false);
  assert.equal(windowConcerned(team, { scope: 'group', groupId: 'g1' }), true);
  assert.equal(windowConcerned(team, { scope: 'group', groupId: 'g2' }), false);
  assert.equal(windowConcerned(alice, { scope: 'global' }), false);
  assert.equal(windowConcerned(alice, { scope: 'private', pollId: 'p' }), true);
  assert.equal(windowConcerned(team, undefined), true);
});
