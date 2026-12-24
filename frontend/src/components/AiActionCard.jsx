import { useState } from 'react';
import * as aiService from '../services/aiService';
import { IconCheck, IconX, IconAlert, IconSparkle } from './icons';
import '../styles/ai-action-card.css';

// Actions qui changent le chrono : on prévient le reste de l'application pour qu'il se mette à jour.
const TIMELOG_ACTIONS = new Set(['demarrer_chrono', 'arreter_chrono', 'terminer_tache']);

const STATUS_LABEL = {
  PENDING: 'En attente de votre confirmation',
  RUNNING: 'En cours…',
  DONE: 'Fait',
  FAILED: 'Échec',
  CANCELLED: 'Annulée',
};

function errorMessage(err) {
  const data = err.response?.data;
  if (typeof data?.error === 'string') return data.error;
  if (typeof data?.error?.message === 'string') return data.error.message;
  return "L'action n'a pas pu être réalisée.";
}

/** Carte d'action proposée par l'assistant : rien n'est exécuté avant « Confirmer ». */
function AiActionCard({ action, onChange }) {
  const [busy, setBusy] = useState(null);
  const [localError, setLocalError] = useState(null);
  if (!action) return null;

  async function run(kind) {
    if (busy) return;
    setBusy(kind);
    setLocalError(null);
    try {
      const updated =
        kind === 'confirm' ? await aiService.confirmAction(action.id) : await aiService.cancelAction(action.id);
      onChange?.(updated);
      if (kind === 'confirm' && updated.status === 'DONE' && TIMELOG_ACTIONS.has(action.type)) {
        window.dispatchEvent(new Event('timelog:changed'));
      }
    } catch (err) {
      const already = err.response?.status === 409 && err.response.data?.action;
      if (already) onChange?.(err.response.data.action);
      else setLocalError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const status = action.status || 'PENDING';
  const pending = status === 'PENDING';

  return (
    <div className={`ai-action ai-action--${status.toLowerCase()}`} role="group" aria-label="Action proposée">
      <div className="ai-action-head">
        <span className="ai-action-icon" aria-hidden="true">
          {status === 'DONE' ? <IconCheck /> : status === 'FAILED' ? <IconAlert /> : status === 'CANCELLED' ? <IconX /> : <IconSparkle />}
        </span>
        <span className="ai-action-status">{STATUS_LABEL[status] || status}</span>
      </div>
      <p className="ai-action-summary">{action.summary}</p>
      {status === 'DONE' && action.message && <p className="ai-action-result">{action.message}</p>}
      {status === 'FAILED' && action.error && <p className="ai-action-result ai-action-result--error">{action.error}</p>}
      {localError && (
        <p className="ai-action-result ai-action-result--error" role="alert">
          {localError}
        </p>
      )}
      {pending && (
        <div className="ai-action-buttons">
          <button type="button" className="ai-action-btn ai-action-btn--primary" onClick={() => run('confirm')} disabled={Boolean(busy)}>
            {busy === 'confirm' ? 'Exécution…' : 'Confirmer'}
          </button>
          <button type="button" className="ai-action-btn" onClick={() => run('cancel')} disabled={Boolean(busy)}>
            Annuler
          </button>
        </div>
      )}
    </div>
  );
}

export default AiActionCard;
