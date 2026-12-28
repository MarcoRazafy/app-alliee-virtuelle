import { useEffect, useState } from 'react';
import * as aiService from '../services/aiService';
import { formatResetTime, quotaState } from '../utils/geminiUsage';
import '../styles/ai-quota-bar.css';

const REFRESH_MS = 60 * 1000;
const RING_RADIUS = 15;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/** Jauge « Limite du jour » de la clé Gemini, comptée par l'application.
 *  « panel » : barre détaillée (historique) ; « inline » : barre sur une ligne ; « ring » : anneau dans la zone de saisie. */
function AiQuotaBar({ refreshKey = 0, variant = 'panel' }) {
  const [quota, setQuota] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      aiService
        .getGeminiQuota()
        .then((data) => {
          if (!cancelled) setQuota(data);
        })
        .catch(() => {});
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [refreshKey]);

  if (!quota) return null;
  const { tone, message } = quotaState(quota);
  const reset = formatResetTime(quota.reset_at);
  const resetText = reset ? `Remise à zéro ${reset.startsWith('demain') ? reset.replace('demain ', 'demain à ') : `à ${reset}`}` : '';

  if (variant === 'ring') {
    const shown = Math.min(100, Math.max(quota.percent, quota.used ? 2 : 0));
    const details = [`Limite du jour : ${quota.used} / ${quota.limit} requêtes`, message, resetText].filter(Boolean).join(' · ');
    return (
      <span className={`ai-quota-ring ai-quota-ring--${tone}`} title={details} role="img" aria-label={details}>
        <span className="ai-quota-ring-label">Limite du jour</span>
        <span className="ai-quota-ring-dial">
          <svg viewBox="0 0 36 36" aria-hidden="true">
            <circle className="ai-quota-ring-track" cx="18" cy="18" r={RING_RADIUS} />
            <circle
              className="ai-quota-ring-fill"
              cx="18"
              cy="18"
              r={RING_RADIUS}
              strokeDasharray={RING_LENGTH}
              strokeDashoffset={RING_LENGTH * (1 - shown / 100)}
            />
          </svg>
          <span className="ai-quota-ring-value">{quota.percent}%</span>
        </span>
      </span>
    );
  }

  return (
    <div className={`ai-quota ai-quota--${variant} ai-quota--${tone}`}>
      <div className="ai-quota-head">
        <span className="ai-quota-label">Limite du jour</span>
        <span className="ai-quota-percent">{quota.percent} %</span>
      </div>
      <div
        className="ai-quota-track"
        role="progressbar"
        aria-label="Limite du jour de l'assistant IA"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={quota.percent}
      >
        <span className="ai-quota-fill" style={{ width: `${Math.max(quota.percent, quota.used ? 2 : 0)}%` }} />
      </div>
      {message && <p className="ai-quota-alert">{message}</p>}
      {variant === 'inline' ? (
        resetText && <p className="ai-quota-meta">{resetText}</p>
      ) : (
        <p className="ai-quota-meta">
          {quota.used} / {quota.limit} requêtes
          {resetText && <span className="ai-quota-reset">{resetText}</span>}
        </p>
      )}
      {variant !== 'inline' && quota.model && (
        <p className="ai-quota-model" title="Modèle Gemini utilisé">
          {quota.model}
        </p>
      )}
    </div>
  );
}

export default AiQuotaBar;
