import { IconChat, IconCheckCircle, IconChecklist, IconRefresh } from '../icons';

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

function TaskLine({ task, kind }) {
  const prio = PRIORITY[task.priority] || PRIORITY.NORMALE;
  const links = task.links || [];
  return (
    <li className="cr-st-item">
      <span className="cr-check" aria-hidden="true" />
      <div className="cr-st-body">
        <p className="cr-st-line">
          {STATUS_PILL[kind] && <span className={`cr-st-pill cr-st-pill--${kind}`}>{STATUS_PILL[kind]}</span>}
          <span className="cr-st-title">{task.title}</span>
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

function Box({ kind, icon, title, tasks }) {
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
            <TaskLine key={t.id} task={t} kind={kind} />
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
function ReportStatusBoxes({ project, T }) {
  return (
    <>
      {/* Deux rangées séparées : le PDF peut couper la page entre elles sans casser la grille. */}
      <div className="cr-cols cr-boxes cr-avoid">
        <Box kind="done" icon={<IconCheckCircle />} title={T('done')} tasks={project.done} />
        <Box kind="doing" icon={<IconRefresh />} title={T('doing')} tasks={project.doing || []} />
      </div>
      <div className="cr-cols cr-boxes cr-avoid">
        <Box kind="planned" icon={<IconChecklist />} title={T('todo')} tasks={project.planned || project.todo} />
        <Box kind="feedback" icon={<IconChat />} title={T('feedback')} tasks={project.feedback || []} />
      </div>
    </>
  );
}

export default ReportStatusBoxes;
