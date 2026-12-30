import { IconAlert } from './icons';
import { formatMoment } from '../utils/employeePanel';
import '../styles/redo-notice.css';

/** Ce que l'admin demande de corriger sur une tâche renvoyée. Rien si la tâche n'a pas été renvoyée. */
export default function RedoNotice({ redo, status }) {
  const waiting = status === 'A_REPRENDRE';
  if (!redo || (!waiting && !redo.motif)) return null;
  const from = [redo.by && `Renvoyée par ${redo.by}`, redo.at && formatMoment(redo.at)].filter(Boolean).join(' · ');
  return (
    <div className="redo-notice" role="note">
      <IconAlert />
      <div>
        <strong>À corriger</strong>
        <p>{redo.motif || 'L’admin n’a pas précisé quoi corriger : demandez-lui dans les commentaires.'}</p>
        {from && <span>{from}</span>}
      </div>
    </div>
  );
}
