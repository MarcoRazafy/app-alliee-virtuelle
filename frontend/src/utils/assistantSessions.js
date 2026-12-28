/** Identifiant d'une nouvelle conversation (UUID v4, accepté par l'API). */
export function newSessionId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Regroupe l'historique de l'assistant IA (une ligne = un échange) en conversations. */
export function groupSessions(history = []) {
  const map = new Map();
  history.forEach((row) => {
    const sid = row.session_id || row.id;
    if (!map.has(sid)) map.set(sid, []);
    map.get(sid).push(row);
  });
  const list = [...map.entries()].map(([id, rows]) => {
    const sorted = [...rows].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    const titled = sorted.find((r) => r.title);
    const last = sorted[sorted.length - 1];
    const preview =
      (last.answer || last.question || '')
        .replace(/[*_`#>-]/g, '')
        .split('\n')
        .find((l) => l.trim()) || '';
    return {
      id,
      messages: sorted,
      title: titled?.title || sorted[0].question || 'Conversation',
      subtitle: preview.trim().slice(0, 60),
      lastAt: last.created_at,
    };
  });
  list.sort((a, b) => new Date(b.lastAt) - new Date(a.lastAt));
  return list;
}

/** Garde les conversations dont le titre, l'aperçu ou un message contient le texte cherché. */
export function filterSessions(sessions, query) {
  const q = (query || '').trim().toLowerCase();
  if (!q) return sessions;
  const has = (value) => (value || '').toLowerCase().includes(q);
  return sessions.filter(
    (s) => has(s.title) || has(s.subtitle) || s.messages.some((m) => has(m.question) || has(m.answer))
  );
}

/** Classe les conversations en « Aujourd'hui », « Cette semaine » (7 derniers jours) et « Plus ancien ». */
export function groupByPeriod(sessions, now = new Date()) {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const startOfWeek = new Date(startOfToday);
  startOfWeek.setDate(startOfWeek.getDate() - 6);
  const groups = [
    { key: 'today', label: "Aujourd'hui", items: [] },
    { key: 'week', label: 'Cette semaine', items: [] },
    { key: 'older', label: 'Plus ancien', items: [] },
  ];
  sessions.forEach((s) => {
    const at = new Date(s.lastAt);
    if (at >= startOfToday) groups[0].items.push(s);
    else if (at >= startOfWeek) groups[1].items.push(s);
    else groups[2].items.push(s);
  });
  return groups.filter((g) => g.items.length > 0);
}

/** Raccourcit un titre de conversation pour la barre du haut. */
export function shortTitle(text, max = 60) {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}
