const db = require('../config/database');
const { sqlBusinessDay, businessDayStart } = require('../utils/businessDay');

const DAY = sqlBusinessDay('l.created_at');

async function record(entry) {
  await db.query(
    `INSERT INTO ai_usage_log
       (user_id, feature, model, ok, http_status, error_kind, latency_ms, prompt_tokens, output_tokens, total_tokens)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      entry.userId || null,
      String(entry.feature || 'assistant').slice(0, 40),
      String(entry.model || 'inconnu').slice(0, 80),
      Boolean(entry.ok),
      Number.isInteger(entry.status) ? entry.status : null,
      entry.errorKind || null,
      Number.isFinite(entry.latencyMs) ? Math.round(entry.latencyMs) : null,
      Math.max(0, Math.round(entry.promptTokens || 0)),
      Math.max(0, Math.round(entry.outputTokens || 0)),
      Math.max(0, Math.round(entry.totalTokens || 0)),
    ]
  );
}

const toInt = (value) => Number(value) || 0;
const toIntOrNull = (value) => (value == null ? null : toInt(value));

/** Utilisation entre deux journées de travail (incluses), au format YYYY-MM-DD. */
async function summary(from, to) {
  const range = [businessDayStart(from).toISO(), businessDayStart(to).plus({ days: 1 }).toISO()];
  const where = 'l.created_at >= $1 AND l.created_at < $2';

  const [totals, days, models, users, errors, today, lastCall, firstCall] = await Promise.all([
    db.query(
      `SELECT COUNT(*) FILTER (WHERE ok) AS success,
              COUNT(*) FILTER (WHERE NOT ok) AS failed,
              COUNT(*) FILTER (WHERE error_kind = 'quota') AS quota,
              COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
              COALESCE(SUM(output_tokens), 0) AS output_tokens,
              COALESCE(SUM(total_tokens), 0) AS total_tokens,
              ROUND(AVG(latency_ms) FILTER (WHERE ok)) AS avg_latency_ms
         FROM ai_usage_log l WHERE ${where}`,
      range
    ),
    db.query(
      `SELECT ${DAY}::text AS day,
              COUNT(*) FILTER (WHERE ok) AS success,
              COUNT(*) FILTER (WHERE NOT ok) AS failed,
              COALESCE(SUM(total_tokens), 0) AS total_tokens
         FROM ai_usage_log l WHERE ${where}
        GROUP BY 1 ORDER BY 1`,
      range
    ),
    db.query(
      `SELECT model,
              COUNT(*) FILTER (WHERE ok) AS success,
              COUNT(*) FILTER (WHERE NOT ok) AS failed,
              COUNT(*) FILTER (WHERE error_kind = 'quota') AS quota,
              COALESCE(SUM(total_tokens), 0) AS total_tokens,
              ROUND(AVG(latency_ms) FILTER (WHERE ok)) AS avg_latency_ms,
              MAX(created_at) AS last_used_at
         FROM ai_usage_log l WHERE ${where}
        GROUP BY model
        ORDER BY COUNT(*) FILTER (WHERE ok) DESC, model`,
      range
    ),
    db.query(
      `SELECT u.id, u.full_name AS name, u.role,
              COUNT(*) FILTER (WHERE l.ok) AS success,
              COALESCE(SUM(l.total_tokens), 0) AS total_tokens,
              MAX(l.created_at) AS last_used_at
         FROM ai_usage_log l JOIN users u ON u.id = l.user_id
        WHERE ${where}
        GROUP BY u.id, u.full_name, u.role
        ORDER BY success DESC, total_tokens DESC
        LIMIT 20`,
      range
    ),
    db.query(
      `SELECT COALESCE(error_kind, 'autre') AS kind, COUNT(*) AS count, MAX(created_at) AS last_at
         FROM ai_usage_log l WHERE ${where} AND NOT ok
        GROUP BY 1 ORDER BY count DESC`,
      range
    ),
    db.query(
      `SELECT COUNT(*) FILTER (WHERE ok) AS success,
              COUNT(*) FILTER (WHERE error_kind = 'quota') AS quota,
              COALESCE(SUM(total_tokens), 0) AS total_tokens
         FROM ai_usage_log l WHERE ${DAY} = ${sqlBusinessDay('now()')}`
    ),
    db.query('SELECT model, ok, error_kind, created_at FROM ai_usage_log ORDER BY created_at DESC LIMIT 1'),
    db.query('SELECT MIN(created_at) AS first_at FROM ai_usage_log'),
  ]);

  const t = totals.rows[0] || {};
  const d = today.rows[0] || {};
  return {
    from,
    to,
    tracking_since: firstCall.rows[0]?.first_at || null,
    totals: {
      success: toInt(t.success),
      failed: toInt(t.failed),
      quota: toInt(t.quota),
      prompt_tokens: toInt(t.prompt_tokens),
      output_tokens: toInt(t.output_tokens),
      total_tokens: toInt(t.total_tokens),
      avg_latency_ms: toIntOrNull(t.avg_latency_ms),
    },
    today: { success: toInt(d.success), quota: toInt(d.quota), total_tokens: toInt(d.total_tokens) },
    last_call: lastCall.rows[0] || null,
    days: days.rows.map((r) => ({
      day: r.day,
      success: toInt(r.success),
      failed: toInt(r.failed),
      total_tokens: toInt(r.total_tokens),
    })),
    models: models.rows.map((r) => ({
      model: r.model,
      success: toInt(r.success),
      failed: toInt(r.failed),
      quota: toInt(r.quota),
      total_tokens: toInt(r.total_tokens),
      avg_latency_ms: toIntOrNull(r.avg_latency_ms),
      last_used_at: r.last_used_at,
    })),
    users: users.rows.map((r) => ({
      id: r.id,
      name: r.name,
      role: r.role,
      success: toInt(r.success),
      total_tokens: toInt(r.total_tokens),
      last_used_at: r.last_used_at,
    })),
    errors: errors.rows.map((r) => ({ kind: r.kind, count: toInt(r.count), last_at: r.last_at })),
  };
}

/**
 * Requêtes comptées par Google depuis `since` (début du jour, heure du Pacifique), par modèle.
 * Les refus 429 et les appels sans réponse (délai, réseau) ne consomment pas de quota.
 */
async function quotaSince(since, minuteAgo) {
  const result = await db.query(
    `SELECT model,
            COUNT(*) FILTER (WHERE http_status IS NOT NULL AND http_status <> 429) AS used,
            COUNT(*) FILTER (WHERE http_status IS NOT NULL AND http_status <> 429 AND created_at >= $2) AS minute_used,
            MAX(created_at) FILTER (WHERE ok) AS last_ok_at,
            MAX(created_at) FILTER (WHERE error_kind = 'quota') AS last_quota_at
       FROM ai_usage_log
      WHERE created_at >= $1
      GROUP BY model`,
    [since, minuteAgo]
  );
  return result.rows.map((r) => ({
    model: r.model,
    used: toInt(r.used),
    minute_used: toInt(r.minute_used),
    last_ok_at: r.last_ok_at,
    last_quota_at: r.last_quota_at,
  }));
}

module.exports = { record, summary, quotaSince };
