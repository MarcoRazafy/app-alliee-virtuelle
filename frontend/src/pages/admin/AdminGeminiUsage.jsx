import { useEffect, useMemo, useState } from 'react';
import * as aiService from '../../services/aiService';
import { formatRelativeTime } from '../../utils/formatters';
import AnimatedNumber from '../../components/AnimatedNumber';
import { Icon } from './AdminStatsCharts';
import { formatShortDate } from './adminStatsHelpers';
import { ERROR_LABELS, buildUsageSeries, formatLatency, formatTokens, successRate } from '../../utils/geminiUsage';
import '../../styles/gemini-usage.css';

function IconSpark() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3c.6 4.6 3.4 7.4 8 8-4.6.6-7.4 3.4-8 8-.6-4.6-3.4-7.4-8-8 4.6-.6 7.4-3.4 8-8Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconLimit() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3 2.5 20h19L12 3Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M12 10v4.5M12 17.2v.3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function StatusBar({ usage }) {
  const last = usage.last_call;
  if (!usage.configured) {
    return (
      <div className="gem-status gem-status--error" role="status">
        <span className="gem-status-dot" />
        <p>
          <strong>Aucune clé Gemini configurée.</strong> L'assistant IA reste désactivé tant que GEMINI_API_KEY n'est
          pas renseignée sur le serveur.
        </p>
      </div>
    );
  }
  const tone = !last ? 'idle' : last.ok ? 'ok' : last.error_kind === 'quota' ? 'warn' : 'error';
  return (
    <div className={`gem-status gem-status--${tone}`} role="status">
      <span className="gem-status-dot" />
      <p>
        <strong>Clé Gemini active.</strong>{' '}
        {last ? (
          <>
            Dernier appel {formatRelativeTime(last.created_at)} avec <code>{last.model}</code> :{' '}
            {last.ok ? 'réussi' : (ERROR_LABELS[last.error_kind] || 'échec').toLowerCase()}.
          </>
        ) : (
          'Aucun appel enregistré pour le moment.'
        )}
        {usage.forced_model && (
          <>
            {' '}
            Modèle imposé : <code>{usage.forced_model}</code>.
          </>
        )}
      </p>
    </div>
  );
}

function UsageChart({ series }) {
  const { points, unit } = series;
  const max = Math.max(1, ...points.map((p) => p.success + p.failed));
  const total = points.reduce((sum, p) => sum + p.success + p.failed, 0);
  if (!total) return <p className="gem-empty">Aucun appel à Gemini sur cette période.</p>;

  // Cinq repères au plus, répartis sur l'axe : lisibles même sur un écran de téléphone.
  const ticks = [...new Set([0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (points.length - 1))))];
  return (
    <div className="gem-chart" role="img" aria-label={`${total} essais d'appel à Gemini sur la période`}>
      <div className="gem-chart-bars">
        {points.map((p, index) => {
          const calls = p.success + p.failed;
          const label = `${unit === 'week' ? 'Semaine du ' : ''}${formatShortDate(p.start)} : ${p.success} réussi${
            p.success > 1 ? 's' : ''
          }, ${p.failed} échec${p.failed > 1 ? 's' : ''} · ${formatTokens(p.total_tokens)} jetons`;
          return (
            <div key={p.key} className="gem-bar" title={label}>
              <div className="gem-bar-track">
                <div
                  className="gem-bar-stack"
                  style={{ height: `${(calls / max) * 100}%`, '--gem-delay': `${Math.min(index, 30) * 18}ms` }}
                >
                  {p.failed > 0 && <span className="gem-bar-failed" style={{ flexGrow: p.failed }} />}
                  {p.success > 0 && <span className="gem-bar-ok" style={{ flexGrow: p.success }} />}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="gem-axis" aria-hidden="true">
        {ticks.map((index) => (
          <span
            key={points[index].key}
            className="gem-axis-tick"
            style={{ left: `${((index + 0.5) / points.length) * 100}%` }}
          >
            {formatShortDate(points[index].start)}
          </span>
        ))}
      </div>
      <div className="gem-legend">
        <span>
          <i className="gem-swatch gem-swatch--ok" /> Réussis
        </span>
        <span>
          <i className="gem-swatch gem-swatch--failed" /> Échecs
        </span>
        {unit === 'week' && <span className="gem-legend-note">Regroupé par semaine</span>}
      </div>
    </div>
  );
}

function AdminGeminiUsage({ from, to, refreshKey }) {
  const [usage, setUsage] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!from || !to) return undefined;
    let cancelled = false;
    setLoading(true);
    setError(null);
    aiService
      .getGeminiUsage(from, to)
      .then((data) => {
        if (!cancelled) setUsage(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.response?.data?.error || "Impossible de charger l'utilisation de Gemini.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [from, to, refreshKey]);

  const series = useMemo(() => buildUsageSeries(usage?.days, from, to), [usage, from, to]);

  if (loading && !usage) {
    return (
      <div className="astat-loading">
        <span className="admin-loading-spinner" />
        <p>Chargement de l'utilisation de Gemini…</p>
      </div>
    );
  }
  if (error && !usage) return <p className="gem-error">{error}</p>;
  if (!usage) return null;

  const { totals, today } = usage;
  const rate = successRate(totals.success, totals.failed);
  const userMax = Math.max(1, ...usage.users.map((u) => u.success));

  return (
    <div className="gem-page">
      <StatusBar usage={usage} />

      <div className="astat-kpi-grid">
        <article className="astat-kpi">
          <span className="astat-kpi-icon"><IconSpark /></span>
          <div>
            <p>Réponses obtenues</p>
            <AnimatedNumber as="strong" value={totals.success} />
            <span>{rate == null ? 'Aucun essai' : `${rate} % des essais réussis`}</span>
          </div>
        </article>
        <article className="astat-kpi">
          <span className="astat-kpi-icon"><Icon type="trend" /></span>
          <div>
            <p>Jetons utilisés</p>
            <AnimatedNumber as="strong" value={totals.total_tokens} format={formatTokens} />
            <span>
              {formatTokens(totals.prompt_tokens)} envoyés · {formatTokens(totals.output_tokens)} reçus
            </span>
          </div>
        </article>
        <article className="astat-kpi">
          <span className="astat-kpi-icon"><Icon type="calendar" /></span>
          <div>
            <p>Aujourd'hui</p>
            <AnimatedNumber as="strong" value={today.success} />
            <span>{formatTokens(today.total_tokens)} jetons</span>
          </div>
        </article>
        <article className={`astat-kpi${totals.quota ? ' gem-kpi--warn' : ''}`}>
          <span className="astat-kpi-icon"><IconLimit /></span>
          <div>
            <p>Limite atteinte</p>
            <AnimatedNumber as="strong" value={totals.quota} />
            <span>{today.quota ? `Dont ${today.quota} aujourd'hui` : 'Refus « 429 » de Google'}</span>
          </div>
        </article>
        <article className="astat-kpi">
          <span className="astat-kpi-icon"><Icon type="timer" /></span>
          <div>
            <p>Temps de réponse</p>
            <strong>{formatLatency(totals.avg_latency_ms)}</strong>
            <span>En moyenne</span>
          </div>
        </article>
      </div>

      <section className="astat-panel">
        <header className="astat-panel-head">
          <div>
            <p className="astat-panel-eyebrow">Activité</p>
            <h2>Appels à Gemini</h2>
          </div>
          <span className="astat-table-hint">{totals.success + totals.failed} essais au total</span>
        </header>
        <UsageChart series={series} />
      </section>

      <div className="astat-main-grid">
        <section className="astat-panel astat-table-panel">
          <header className="astat-panel-head">
            <div>
              <p className="astat-panel-eyebrow">Détail</p>
              <h2>Par modèle</h2>
            </div>
          </header>
          {usage.models.length === 0 ? (
            <p className="gem-empty">Aucun modèle utilisé sur cette période.</p>
          ) : (
            <div className="task-table-wrap">
              <table className="task-table astat-table gem-table">
                <thead>
                  <tr>
                    <th className="astat-th--left">Modèle</th>
                    <th>Réussis</th>
                    <th>Échecs</th>
                    <th>Limite</th>
                    <th>Jetons</th>
                    <th>Temps moyen</th>
                  </tr>
                </thead>
                <tbody>
                  {usage.models.map((m) => (
                    <tr key={m.model} className="astat-row astat-row--static">
                      <td className="astat-td-name"><code>{m.model}</code></td>
                      <td>{m.success}</td>
                      <td>{m.failed}</td>
                      <td className={m.quota ? 'gem-td-warn' : undefined}>{m.quota}</td>
                      <td>{formatTokens(m.total_tokens)}</td>
                      <td>{formatLatency(m.avg_latency_ms)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="astat-panel">
          <header className="astat-panel-head">
            <div>
              <p className="astat-panel-eyebrow">Qui l'utilise</p>
              <h2>Par personne</h2>
            </div>
            <span className="astat-table-hint">Réponses obtenues</span>
          </header>
          {usage.users.length === 0 ? (
            <p className="astat-board-empty">Personne n'a utilisé l'assistant sur cette période.</p>
          ) : (
            <ol className="astat-board">
              {usage.users.map((u, index) => (
                <li key={u.id} className={index === 0 ? 'is-first' : undefined}>
                  <span className="astat-board-rank">{index + 1}</span>
                  <span className="astat-board-name" title={u.role === 'ADMIN' ? `${u.name} (admin)` : u.name}>
                    {u.name}
                  </span>
                  <span className="astat-board-bar-track">
                    <span
                      className="astat-board-bar"
                      style={{ width: `${(u.success / userMax) * 100}%`, '--board-delay': `${index * 60}ms` }}
                    />
                  </span>
                  <span className="astat-board-value" title={`${formatTokens(u.total_tokens)} jetons`}>
                    {u.success}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      {usage.errors.length > 0 && (
        <section className="astat-panel">
          <header className="astat-panel-head">
            <div>
              <p className="astat-panel-eyebrow">Problèmes</p>
              <h2>Erreurs rencontrées</h2>
            </div>
          </header>
          <ul className="gem-errors">
            {usage.errors.map((e) => (
              <li key={e.kind} className={`gem-error-row${e.kind === 'quota' ? ' gem-error-row--quota' : ''}`}>
                <span className="gem-error-name">{ERROR_LABELS[e.kind] || ERROR_LABELS.autre}</span>
                <span className="gem-error-count">{e.count}</span>
                <span className="gem-error-when">{formatRelativeTime(e.last_at)}</span>
              </li>
            ))}
          </ul>
          <p className="gem-hint">
            Quand un modèle est saturé, l'app essaie automatiquement le suivant : une erreur ne veut donc pas
            forcément dire qu'une question est restée sans réponse.
          </p>
        </section>
      )}

      <p className="gem-footnote">
        Google n'indique pas le quota restant d'une clé : ces chiffres sont comptés par l'application à chaque appel
        {usage.tracking_since ? ` (depuis le ${formatShortDate(usage.tracking_since.slice(0, 10))})` : ''}. Pour les
        limites exactes de votre clé, ouvrez Google AI Studio.
      </p>
    </div>
  );
}

export default AdminGeminiUsage;
