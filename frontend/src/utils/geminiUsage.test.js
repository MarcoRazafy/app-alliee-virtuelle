import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildUsageSeries, formatLatency, formatTokens, successRate } from './geminiUsage.js';

test('série par jour : les jours sans appel valent zéro', () => {
  const { unit, points } = buildUsageSeries(
    [{ day: '2026-12-27', success: 3, failed: 1, total_tokens: 4000 }],
    '2026-12-26',
    '2026-12-28'
  );
  assert.equal(unit, 'day');
  assert.deepEqual(
    points.map((p) => [p.key, p.success, p.failed, p.total_tokens]),
    [
      ['2026-12-26', 0, 0, 0],
      ['2026-12-27', 3, 1, 4000],
      ['2026-12-28', 0, 0, 0],
    ]
  );
});

test('au-delà de 45 jours : regroupé par semaine (lundi)', () => {
  const { unit, points } = buildUsageSeries(
    [
      { day: '2026-12-28', success: 2, failed: 0, total_tokens: 10 },
      { day: '2026-12-29', success: 1, failed: 1, total_tokens: 5 },
    ],
    '2026-10-01',
    '2026-12-31'
  );
  assert.equal(unit, 'week');
  const last = points[points.length - 1];
  assert.equal(last.key, '2026-12-28');
  assert.equal(last.success, 3);
  assert.equal(last.failed, 1);
  assert.equal(last.total_tokens, 15);
  assert.equal(points[0].start, '2026-10-01');
  assert.equal(points.reduce((s, p) => s + p.success, 0), 3);
});

test('période invalide : série vide', () => {
  assert.deepEqual(buildUsageSeries([], '2026-12-28', '2026-12-01').points, []);
  assert.deepEqual(buildUsageSeries([], null, '2026-12-01').points, []);
});

test('formats : jetons, temps de réponse, taux de réussite', () => {
  assert.equal(formatTokens(950), '950');
  assert.equal(formatTokens(9876), '9 876');
  assert.match(formatTokens(12400), /^12,4 k$/);
  assert.match(formatTokens(1250000), /^1,3 M$/);
  assert.equal(formatTokens(undefined), '0');
  assert.equal(formatLatency(820), '0,8 s');
  assert.equal(formatLatency(12400), '12 s');
  assert.equal(formatLatency(null), '—');
  assert.equal(successRate(3, 1), 75);
  assert.equal(successRate(0, 0), null);
});

test('heure de remise à zéro et ton de la jauge', async () => {
  const { formatResetTime, quotaState } = await import('./geminiUsage.js');
  const now = new Date(2026, 11, 28, 20, 0);
  assert.match(formatResetTime(new Date(2026, 11, 29, 11, 0).toISOString(), now), /^demain 11:00$/);
  assert.match(formatResetTime(new Date(2026, 11, 28, 23, 30).toISOString(), now), /^23:30$/);
  assert.equal(formatResetTime('n/a', now), '');

  const t = now.getTime();
  assert.equal(quotaState({ percent: 5 }, t).tone, 'ok');
  assert.equal(quotaState({ percent: 85 }, t).tone, 'warn');
  assert.equal(quotaState({ percent: 100 }, t).tone, 'full');
  assert.equal(quotaState({ percent: 10, limit_hit_at: new Date(t - 30000).toISOString() }, t).tone, 'full');
  assert.equal(quotaState({ percent: 10, limit_hit_at: new Date(t - 10 * 60000).toISOString() }, t).tone, 'ok');
});
