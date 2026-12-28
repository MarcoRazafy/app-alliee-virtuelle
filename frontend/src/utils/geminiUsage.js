// Aides de l'onglet « IA Gemini » (Statistiques admin).

export const ERROR_LABELS = {
  quota: 'Limite gratuite atteinte',
  surcharge: 'Gemini surchargé',
  delai: 'Trop lent (délai dépassé)',
  cle: 'Clé API refusée',
  trop_long: 'Demande trop longue',
  modele_absent: 'Modèle indisponible',
  reseau: 'Problème réseau',
  autre: 'Autre erreur',
};

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAILY_BARS = 45;

function parseDay(value) {
  const [y, m, d] = String(value).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function toDay(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Série pour le graphique : un point par jour (jours sans appel à zéro).
 * Au-delà de 45 jours, regroupe par semaine (lundi) pour garder des barres lisibles.
 */
export function buildUsageSeries(days, from, to) {
  if (!from || !to) return { unit: 'day', points: [] };
  const start = parseDay(from);
  const end = parseDay(to);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return { unit: 'day', points: [] };

  const byDay = new Map((days || []).map((d) => [d.day, d]));
  const daily = [];
  for (let ms = start; ms <= end; ms += DAY_MS) {
    const key = toDay(ms);
    const row = byDay.get(key);
    daily.push({
      key,
      start: key,
      success: Number(row?.success) || 0,
      failed: Number(row?.failed) || 0,
      total_tokens: Number(row?.total_tokens) || 0,
    });
  }
  if (daily.length <= MAX_DAILY_BARS) return { unit: 'day', points: daily };

  const weeks = new Map();
  for (const point of daily) {
    const ms = parseDay(point.key);
    const weekday = (new Date(ms).getUTCDay() + 6) % 7;
    const monday = toDay(ms - weekday * DAY_MS);
    const week = weeks.get(monday) || { key: monday, start: point.key, success: 0, failed: 0, total_tokens: 0 };
    week.success += point.success;
    week.failed += point.failed;
    week.total_tokens += point.total_tokens;
    weeks.set(monday, week);
  }
  return { unit: 'week', points: [...weeks.values()] };
}

const groupFormat = new Intl.NumberFormat('fr-FR');
const compactFormat = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 });

/** 950 → « 950 », 12 400 → « 12,4 k », 1 250 000 → « 1,3 M ». */
export function formatTokens(value) {
  const n = Math.max(0, Math.round(Number(value) || 0));
  return (n < 10000 ? groupFormat.format(n) : compactFormat.format(n)).replace(/[\u202f\u00a0]/g, ' ');
}

/** 820 → « 0,8 s », 12 400 → « 12 s », null → « — ». */
export function formatLatency(ms) {
  if (ms == null || !Number.isFinite(Number(ms))) return '—';
  const seconds = Number(ms) / 1000;
  return `${seconds < 10 ? seconds.toFixed(1).replace('.', ',') : Math.round(seconds)} s`;
}

/** Part des essais réussis, en %, ou null sans essai. */
export function successRate(success, failed) {
  const ok = Number(success) || 0;
  const total = ok + (Number(failed) || 0);
  return total ? Math.round((ok / total) * 100) : null;
}

/** « 09:00 » ou « demain 09:00 » selon le jour de la remise à zéro. */
export function formatResetTime(resetAt, now = new Date()) {
  const reset = new Date(resetAt);
  if (Number.isNaN(reset.getTime())) return '';
  const hour = reset.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return reset.toDateString() === now.toDateString() ? hour : `demain ${hour}`;
}

/** Ton de la jauge : normal, presque pleine, ou limite atteinte (par jour ou par minute). */
export function quotaState(quota, now = Date.now()) {
  if (!quota) return { tone: 'ok', message: null };
  if (quota.percent >= 100) return { tone: 'full', message: 'Limite du jour atteinte.' };
  const hitAt = quota.limit_hit_at ? new Date(quota.limit_hit_at).getTime() : 0;
  if (hitAt && now - hitAt < 2 * 60 * 1000) {
    return { tone: 'full', message: 'Trop de questions d’un coup : patientez une minute.' };
  }
  if (quota.percent >= 80) return { tone: 'warn', message: 'Bientôt la limite du jour.' };
  return { tone: 'ok', message: null };
}
