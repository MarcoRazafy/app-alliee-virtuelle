import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconCheckCircle, IconEye, IconX } from './icons';
import '../styles/finish-task-dialog.css';

const CHOICES = [
  {
    status: 'TERMINEE',
    label: 'À valider',
    hint: 'L’admin vérifie votre travail avant de la passer en «\u00a0Terminée\u00a0».',
    Icon: IconEye,
    tone: 'review',
  },
  {
    status: 'CONFIRMEE',
    label: 'Terminée',
    hint: 'C’est fini, pas besoin de vérification.',
    Icon: IconCheckCircle,
    tone: 'done',
  },
];

/**
 * Petite fenêtre affichée quand un employé termine une tâche :
 * il choisit « À valider » (TERMINEE) ou « Terminée » (CONFIRMEE).
 * onChoose(status) peut renvoyer une promesse : les boutons restent bloqués pendant l'envoi.
 */
export default function FinishTaskDialog({ title, onChoose, onClose }) {
  const [busy, setBusy] = useState(null);
  const firstChoice = useRef(null);

  useEffect(() => {
    firstChoice.current?.focus();
    function onKeyDown(event) {
      if (event.key === 'Escape' && !busy) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  async function choose(status) {
    if (busy) return;
    setBusy(status);
    try {
      await onChoose(status);
    } finally {
      setBusy(null);
    }
  }

  return createPortal(
    <div className="modal-backdrop finish-backdrop" role="presentation" onMouseDown={busy ? undefined : onClose}>
      <div
        className="modal-card finish-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="finish-task-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-card-head">
          <div>
            <p className="modal-card-eyebrow">Terminer la tâche</p>
            <h2 id="finish-task-title">{title}</h2>
          </div>
          <button type="button" className="modal-card-close" onClick={onClose} aria-label="Fermer" disabled={Boolean(busy)}>
            <IconX />
          </button>
        </div>
        <p className="modal-card-hint">Où voulez-vous la mettre ?</p>
        <div className="finish-choices">
          {CHOICES.map(({ status, label, hint, Icon, tone }, index) => (
            <button
              key={status}
              ref={index === 0 ? firstChoice : undefined}
              type="button"
              className={`finish-choice finish-choice--${tone}`}
              onClick={() => choose(status)}
              disabled={Boolean(busy)}
              aria-busy={busy === status || undefined}
            >
              <span className="finish-choice-icon" aria-hidden="true">
                <Icon />
              </span>
              <span className="finish-choice-text">
                <strong>{busy === status ? 'Envoi…' : label}</strong>
                <small>{hint}</small>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}
