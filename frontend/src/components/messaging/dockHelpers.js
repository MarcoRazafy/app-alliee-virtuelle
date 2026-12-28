// Logique pure de la messagerie flottante (sans DOM), testée dans dockHelpers.test.js.
import { matchesTerms } from '../../utils/textSearch.js';

export const DOCK_WIDTH = 300;
export const WINDOW_WIDTH = 340;
export const WINDOW_GAP = 12;
export const MAX_WINDOWS = 3;

const HIDDEN_PATHS = ['/messaging', '/admin/messaging', '/login', '/register', '/a-propos', '/assistant', '/admin/assistant'];

// Inutile sur la page Messagerie elle-même et sur les pages publiques ; sur l'Assistant IA il cacherait le bouton Envoyer.
export function isDockHiddenOn(pathname) {
  return HIDDEN_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

const ENTITIES = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };

// Aperçu d'une ligne à partir du HTML d'un message.
export function previewText(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;|&amp;|&lt;|&gt;|&quot;|&#39;/g, (entity) => ENTITIES[entity])
    .replace(/\s+/g, ' ')
    .trim();
}

export function threadKey(thread) {
  return `${thread.type}:${thread.id}`;
}

// Conversations privées et groupes dans une seule liste, la plus récente en premier.
export function buildThreads(conversations = [], groups = []) {
  const privates = conversations.map((c) => ({
    type: 'private',
    id: c.other_user_id,
    name: c.other_user_name || 'Utilisateur',
    lastAt: c.last_message_at || null,
    preview: previewText(c.last_message_content),
    unread: c.unread_count || 0,
  }));
  const teams = groups.map((g) => ({
    type: 'group',
    id: g.id,
    name: g.name,
    lastAt: g.last_message_at || g.created_at || null,
    preview: previewText(g.last_message_content),
    unread: g.unread_count || 0,
    hasAvatar: Boolean(g.has_avatar),
    memberCount: g.member_count || 0,
  }));
  return [...privates, ...teams].sort((a, b) => new Date(b.lastAt || 0) - new Date(a.lastAt || 0));
}

export function totalUnread(threads) {
  return threads.reduce((sum, thread) => sum + (thread.unread || 0), 0);
}

export function filterThreads(threads, query) {
  return threads.filter((thread) => matchesTerms([thread.name, thread.preview], query));
}

// Nombre de fenêtres de discussion qui tiennent à gauche de la barre Messagerie.
export function maxWindowsFor(viewportWidth) {
  const room = viewportWidth - DOCK_WIDTH - 40;
  return Math.max(1, Math.min(MAX_WINDOWS, Math.floor(room / (WINDOW_WIDTH + WINDOW_GAP))));
}

// Ouvre (ou ramène au premier plan) une fenêtre ; la plus récente est collée à la barre.
// Au-delà de la place disponible, la plus ancienne se ferme, comme sur LinkedIn.
export function openWindow(windows, thread, max) {
  const key = threadKey(thread);
  const existing = windows.find((w) => threadKey(w) === key);
  const opened = existing
    ? { ...existing, minimized: false }
    : { type: thread.type, id: thread.id, name: thread.name, hasAvatar: thread.hasAvatar, minimized: false };
  return [opened, ...windows.filter((w) => threadKey(w) !== key)].slice(0, max);
}

// Une fenêtre « Nouveau message » devient la conversation avec la personne choisie.
export function replaceWindow(windows, fromKey, thread) {
  const without = windows.filter((w) => threadKey(w) !== threadKey(thread));
  return without.map((w) =>
    threadKey(w) === fromKey
      ? { type: thread.type, id: thread.id, name: thread.name, hasAvatar: thread.hasAvatar, minimized: false }
      : w
  );
}

// Faut-il recharger cette fenêtre pour cet événement temps réel ?
export function windowConcerned(win, payload) {
  if (!payload?.scope) return true;
  if (payload.scope === 'private') {
    if (!payload.authorId && !payload.recipientId) return win.type === 'private';
    return win.type === 'private' && (payload.authorId === win.id || payload.recipientId === win.id);
  }
  if (payload.scope === 'group') {
    if (!payload.groupId) return win.type === 'group';
    return win.type === 'group' && payload.groupId === win.id;
  }
  return false;
}
