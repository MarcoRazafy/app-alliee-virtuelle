/*
 * Fenêtres du Nouvel An :
 *  - le 31 décembre : « Prêt pour l'année 2027 ? » (avec compte à rebours) ;
 *  - du 1er au 31 janvier : « Bonne année 2027 » à la première connexion.
 * Chaque fenêtre ne s'affiche qu'une fois par utilisateur (mémorisé dans le navigateur).
 */

export const PREVIEW_PARAM = 'apercu-nouvel-an';

export function newYearOccasion(date = new Date()) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  const year = date.getFullYear();
  const month = date.getMonth();
  const day = date.getDate();
  if (month === 11 && day === 31) return { kind: 'eve', year: year + 1 };
  if (month === 0) return { kind: 'new-year', year };
  return null;
}

/* ?apercu-nouvel-an=veille ou ?apercu-nouvel-an=bonne-annee : pour voir la fenêtre à l'avance */
export function previewOccasion(search, date = new Date()) {
  let value = null;
  try {
    value = new URLSearchParams(search || '').get(PREVIEW_PARAM);
  } catch {
    return null;
  }
  const year = date.getFullYear();
  if (value === 'veille') return { kind: 'eve', year: year + 1, preview: true };
  if (value === 'bonne-annee') return { kind: 'new-year', year: year + 1, preview: true };
  return null;
}

function seenKey(userId, occasion) {
  return `new-year:seen:${userId}:${occasion.kind}-${occasion.year}`;
}

export function wasOccasionSeen(storage, userId, occasion) {
  try {
    return storage.getItem(seenKey(userId, occasion)) === '1';
  } catch {
    return false;
  }
}

export function markOccasionSeen(storage, userId, occasion) {
  try {
    storage.setItem(seenKey(userId, occasion), '1');
  } catch {
    /* stockage indisponible : la fenêtre pourra réapparaître, sans gravité */
  }
}

/* « 7 h 05 min », « 12 min », « moins d'une minute » avant minuit */
export function timeUntilMidnight(date = new Date()) {
  const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  const minutes = Math.max(0, Math.floor((midnight.getTime() - date.getTime()) / 60000));
  if (minutes < 1) return "moins d'une minute";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, '0')} min`;
}
