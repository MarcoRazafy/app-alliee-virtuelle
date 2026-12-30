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

// La priorité se lit au nombre de barres pleines (1 à 4), sans couleur.
const PRIORITY = {
  URGENT: { label: 'Urgent', level: 4 },
  HAUTE: { label: 'Priorité haute', level: 3 },
  NORMALE: { label: 'Priorité normale', level: 2 },
  FAIBLE: { label: 'Priorité faible', level: 1 },
};
const EMPTY = {
  done: 'Rien de terminé ces 31 derniers jours.',
  doing: 'Aucune tâche en cours.',
  planned: 'Rien à faire pour le moment.',
  feedback: 'Aucun retour attendu de votre part.',
};

function shortDate(iso) {
  const text = new Date(`${iso}T00:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  return text.replace(/^1 /, '1er ');
}

/** L'état d'une tâche est une forme : cercle coché (fait), à moitié plein (en cours), vide (à faire), avec un point (retour attendu). */
function StatusMark({ kind }) {
  // La marge est sur le <span> : posée sur le <svg>, elle rogne le dessin dans le PDF.
  return (
    <span className="cr-mark" aria-hidden="true">
      <svg viewBox="-1 -1 20 20" width="20" height="20" fill="none">
        {kind === 'done' ? (
          <>
            <circle cx="9" cy="9" r="9" fill="currentColor" />
            <path d="M5.2 9.3l2.6 2.6 5-5.4" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </>
        ) : (
          <circle cx="9" cy="9" r="8" stroke="currentColor" strokeWidth="2" />
        )}
        {kind === 'doing' && <path d="M9 4.4a4.6 4.6 0 010 9.2z" fill="currentColor" />}
        {kind === 'feedback' && <circle cx="9" cy="9" r="3.4" fill="currentColor" />}
      </svg>
    </span>
  );
}

function PriorityBars({ level }) {
  return (
    <svg className="cr-st-bars" viewBox="0 0 15 12" width="15" height="12" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={i * 4} y={9 - i * 3} width="3" height={3 + i * 3} rx="1" fill="currentColor" fillOpacity={i < level ? 1 : 0.22} />
      ))}
    </svg>
  );
}

function linkLabel(kind, index, count) {
  const base = kind === 'feedback' ? 'Voir et valider' : 'Voir le lien';
  return count > 1 ? `${base} ${index + 1}` : base;
}

function TaskLine({ task, kind, exporting }) {
  const prio = PRIORITY[task.priority] || PRIORITY.NORMALE;
  const links = task.links || [];
  // Priorité et échéance : seulement pour ce qui reste à faire.
  const open = kind !== 'done';
  return (
    <li className="cr-st-item">
      <StatusMark kind={kind} />
      <div className="cr-st-body">
        <p className="cr-st-title">
          <ReportTaskTitle task={task} exporting={exporting} />
        </p>
        {(open || links.length > 0) && (
          <p className="cr-st-meta">
            {open && (
              <span className={`cr-st-prio${prio.level === 4 ? ' cr-st-prio--urgent' : ''}`}>
                <PriorityBars level={prio.level} />
                {prio.label}
              </span>
            )}
            {open && task.deadline && (
              <span className={task.late ? 'cr-st-late' : undefined}>
                {task.late ? 'En retard · ' : 'Pour le '}
                {shortDate(task.deadline)}
              </span>
            )}
            {links.map((url, i) => (
              <a key={`${i}-${url}`} className="cr-st-link" href={url} target="_blank" rel="noopener noreferrer">
                {linkLabel(kind, i, links.length)} →
              </a>
            ))}
          </p>
        )}
        {task.note && <p className="cr-st-note">{task.note}</p>}
      </div>
    </li>
  );
}

function Box({ kind, icon, title, tasks, exporting }) {
  return (
    <div className={`cr-box cr-box--${kind}${tasks.length === 0 ? ' cr-box--empty' : ''}`}>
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
