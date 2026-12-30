import { Link, useLocation } from 'react-router-dom';
import { IconChat, IconCheckCircle, IconChecklist, IconRefresh } from '../icons';
import { Block, Txt, useReportEdit } from './ReportEdit';

/** Titre d'une tâche du rapport : lien vers la tâche à l'écran, simple texte dans le PDF. k : clé du texte à cet endroit. */
export function ReportTaskTitle({ task, exporting, k = `task:${task.id}:title` }) {
  const location = useLocation();
  const { gone } = useReportEdit();
  const title = <Txt k={k} textKey={`task:${task.id}:title`} value={task.title} max={300} />;
  if (exporting || gone(k)) return title;
  return (
    <Link to={`/tasks/${task.id}`} state={{ backgroundLocation: location }} className="cr-task-link">
      {title}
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
  const key = `task:${task.id}`;
  const { gone } = useReportEdit();
  return (
    <Block k={key} as="li" className="cr-st-item">
      <StatusMark kind={kind} />
      <div className="cr-st-body">
        <p className="cr-st-title">
          <ReportTaskTitle task={task} exporting={exporting} />
        </p>
        {(open || links.length > 0) && (
          <p className="cr-st-meta">
            {open && !gone(`${key}:prio`) && (
              <span className={`cr-st-prio${prio.level === 4 ? ' cr-st-prio--urgent' : ''}`}>
                <PriorityBars level={prio.level} />
                <Txt k={`${key}:prio`} value={prio.label} />
              </span>
            )}
            {open && task.deadline && (
              <Txt
                k={`${key}:date`}
                className={task.late ? 'cr-st-late' : ''}
                value={`${task.late ? 'En retard · ' : 'Pour le '}${shortDate(task.deadline)}`}
              />
            )}
            {links.map((url, i) => (
              <Txt
                key={`${i}-${url}`}
                k={`${key}:link${i + 1}`}
                className="cr-st-link"
                href={url}
                value={`${linkLabel(kind, i, links.length)} →`}
              />
            ))}
          </p>
        )}
        {task.note && (
          <p className="cr-st-note">
            <Txt k={`${key}:note`} value={task.note} multiline max={2000} />
          </p>
        )}
      </div>
    </Block>
  );
}

/** titleKey : clé du titre du cadre ; prefix : « project:<id>: », pour les clés du cadre. */
function Box({ kind, icon, title, titleKey, prefix, tasks, exporting }) {
  const { gone } = useReportEdit();
  return (
    <Block k={`${prefix}box${kind}`} className={`cr-box cr-box--${kind}${tasks.length === 0 ? ' cr-box--empty' : ''}`}>
      {!gone(titleKey) && (
        <h6>
          {icon}
          <span>{title}</span>
        </h6>
      )}
      {tasks.length === 0 ? (
        <p className="cr-col-empty">
          <Txt k={`${prefix}empty${kind}`} value={EMPTY[kind]} />
        </p>
      ) : (
        <ul className="cr-st-list">
          {tasks.map((t) => (
            <TaskLine key={t.id} task={t} kind={kind} exporting={exporting} />
          ))}
        </ul>
      )}
    </Block>
  );
}

/**
 * Détail d'un projet du rapport client en 4 cadres : Fait, En cours, À faire (par priorité)
 * et Retour attendu du client. Chaque tâche montre ses liens et sa note.
 * T(clé) rend le titre du cadre, modifiable en mode Personnaliser.
 */
function ReportStatusBoxes({ project, T, exporting = false }) {
  const prefix = `project:${project.id}:`;
  return (
    <>
      {/* Deux rangées séparées : le PDF peut couper la page entre elles sans casser la grille. */}
      <div className="cr-cols cr-boxes cr-avoid">
        <Box kind="done" prefix={prefix} titleKey="done" icon={<IconCheckCircle />} title={T('done')} tasks={project.done} exporting={exporting} />
        <Box kind="doing" prefix={prefix} titleKey="doing" icon={<IconRefresh />} title={T('doing')} tasks={project.doing || []} exporting={exporting} />
      </div>
      <div className="cr-cols cr-boxes cr-avoid">
        <Box kind="planned" prefix={prefix} titleKey="todo" icon={<IconChecklist />} title={T('todo')} tasks={project.planned || project.todo} exporting={exporting} />
        <Box kind="feedback" prefix={prefix} titleKey="feedback" icon={<IconChat />} title={T('feedback')} tasks={project.feedback || []} exporting={exporting} />
      </div>
    </>
  );
}

export default ReportStatusBoxes;
