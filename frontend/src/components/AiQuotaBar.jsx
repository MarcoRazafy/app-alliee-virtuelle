import { useEffect, useState } from 'react';
import * as aiService from '../services/aiService';
import { formatResetTime, quotaState } from '../utils/geminiUsage';

const REFRESH_MS = 60 * 1000;

/** Jauge « Limite du jour » de la clé Gemini, comptée par l'application. */
function AiQuotaBar({ refreshKey = 0 }) {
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

  return (
    <div className={`ai-quota ai-quota--${tone}`}>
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
      <p className="ai-quota-meta">
        {quota.used} / {quota.limit} requêtes
        {resetText && <span className="ai-quota-reset">{resetText}</span>}
      </p>
      {quota.model && (
        <p className="ai-quota-model" title="Modèle Gemini utilisé">
          {quota.model}
        </p>
      )}
    </div>
  );
}

export default AiQuotaBar;
