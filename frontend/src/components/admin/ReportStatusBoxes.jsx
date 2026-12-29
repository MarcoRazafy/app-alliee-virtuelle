import { Link, useLocation } from 'react-router-dom';
import { IconChat, IconCheckCircle, IconChecklist, IconRefresh } from '../icons';

/** Titre d'une tâche du rapport : lien vers la tâche à l'écran, simple texte dans le PDF. */
export function ReportTaskTitle({ task, exporting }) {
  const location = useLocation();
  if (exporting) return task.title;
  return (
    <Link to={`/tasks/${task.id}`} state={{ backgroundLocation: location }} className="cr-task-link">
      {task.title}
    </Link>
  );
}

const PRIORITY = {
  URGENT: { label: 'URGENT', tone: 'urgent' },
  HAUTE: { label: 'PRIORITÉ HAUTE', tone: 'high' },
  NORMALE: { label: 'PRIORITÉ NORMALE', tone: 'normal' },
  FAIBLE: { label: 'PRIORITÉ FAIBLE', tone: 'low' },
};
const STATUS_PILL = { doing: 'EN COURS', planned: 'À FAIRE', feedback: 'RETOUR ATTENDU' };
const EMPTY = {
  done: 'Rien de terminé ces 31 derniers jours.',
  doing: 'Aucune tâche en cours.',
  planned: 'Rien à faire pour le moment.',
  feedback: 'Aucun retour attendu de votre part.',
};

function shortDate(iso) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).toUpperCase();
}

function linkLabel(kind, index, count) {
  const base = kind === 'feedback' ? 'Voir et valider' : 'Voir le lien';
  return count > 1 ? `${base} ${index + 1}` : base;
}

function TaskLine({ task, kind, exporting }) {
  const prio = PRIORITY[task.priority] || PRIORITY.NORMALE;
  const links = task.links || [];
  return (
    <li className="cr-st-item">
      <span className="cr-check" aria-hidden="true" />
      <div className="cr-st-body">
        <p className="cr-st-line">
          {STATUS_PILL[kind] && <span className={`cr-st-pill cr-st-pill--${kind}`}>{STATUS_PILL[kind]}</span>}
          <span className="cr-st-title">
            <ReportTaskTitle task={task} exporting={exporting} />
          </span>
          {/* Priorité et échéance : seulement pour ce qui reste à faire. */}
          {kind !== 'done' && <span className={`cr-st-prio cr-st-prio--${prio.tone}`}>{prio.label}</span>}
          {kind !== 'done' && task.deadline && (
            <span className={`cr-badge${task.late ? ' cr-badge--late' : ''}`}>
              {task.late ? 'EN RETARD · ' : ''}
              {shortDate(task.deadline)}
            </span>
          )}
          {links.map((url, i) => (
            <a key={`${i}-${url}`} className="cr-st-link" href={url} target="_blank" rel="noopener noreferrer">
              {linkLabel(kind, i, links.length)} →
            </a>
          ))}
        </p>
        {task.note && <p className="cr-st-note">{task.note}</p>}
      </div>
    </li>
  );
}

function Box({ kind, icon, title, tasks, exporting }) {
  return (
    <div className={`cr-box cr-box--${kind}`}>
      <h6>
        {icon}
        <span>{title}</span>
      </h6>
      {tasks.length === 0 ? (
        <p className="cr-col-empty">{EMPTY[kind]}</p>
      ) : (
        <ul className="cr-st-list">
          {tasks.map((t) => (
            <TaskLine key={t.id} task={t} kind={kind} exporting={exporting} />
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Détail d'un projet du rapport client en 4 cadres : Fait, En cours, À faire (par priorité)
 * et Retour attendu du client. Chaque tâche montre ses liens et sa note.
 * T(clé) rend le titre du cadre, modifiable en mode Personnaliser.
 */
function ReportStatusBoxes({ project, T, exporting = false }) {
  return (
    <>
      {/* Deux rangées séparées : le PDF peut couper la page entre elles sans casser la grille. */}
      <div className="cr-cols cr-boxes cr-avoid">
        <Box kind="done" icon={<IconCheckCircle />} title={T('done')} tasks={project.done} exporting={exporting} />
        <Box kind="doing" icon={<IconRefresh />} title={T('doing')} tasks={project.doing || []} exporting={exporting} />
      </div>
      <div className="cr-cols cr-boxes cr-avoid">
        <Box kind="planned" icon={<IconChecklist />} title={T('todo')} tasks={project.planned || project.todo} exporting={exporting} />
        <Box kind="feedback" icon={<IconChat />} title={T('feedback')} tasks={project.feedback || []} exporting={exporting} />
      </div>
    </>
  );
}

export default ReportStatusBoxes;
