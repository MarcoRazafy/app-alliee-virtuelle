import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import * as taskService from '../../services/taskService';
import RunningClock from './RunningClock';
import { IconCheck, IconChevronDown, IconPencil } from '../icons';
import { deadlineInfo, formatDeadlineDate } from '../../utils/deadlineBadge';
import { formatMoment, formatSpan, lateDays } from '../../utils/employeePanel';
import { priorityLabel } from '../../utils/taskStatus';
import { notifyError, notifySuccess } from '../../utils/toast';

const FORMS = {
  reject: { label: 'Pourquoi renvoyer cette tâche ?', submit: 'Renvoyer' },
  note: { label: 'Votre note', submit: 'Enregistrer la note' },
};

/** Ce qui compte le plus pour cette tâche, à droite de son titre. */
function RowInfo({ task, today, runningSince }) {
  if (runningSince) return <RunningClock start={runningSince} />;
  const late = lateDays(task, today);
  if (late > 0) return <span className="epan-row-info epan-row-info--late">Retard {late} j</span>;
  if (task.status === 'CONFIRMEE') return <span className="epan-row-info">Terminée</span>;
  if (task.status === 'TERMINEE') {
    return <span className="epan-row-info">{task.time_spent_seconds > 0 ? formatSpan(task.time_spent_seconds) : ''}</span>;
  }
  return <span className="epan-row-info">{deadlineInfo(task.deadline, today)?.label}</span>;
}

function rowHint(task) {
  if (task.status === 'TERMINEE') return task.completed_at ? `rendue ${formatMoment(task.completed_at)}` : 'rendue';
  if (task.status === 'DECLAREE') return 'proposée';
  if (task.status === 'EN_COURS') return 'en cours';
  if (task.status === 'A_REPRENDRE') return 'à reprendre';
  return null;
}

/** Une tâche de la fiche : une ligne, qui s'ouvre sur ses détails et ses actions. */
function EmployeeTaskRow({ task, today, open, onToggle, runningSince, onReviewed }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const late = lateDays(task, today);
  const deadline = deadlineInfo(task.deadline, today)?.date;
  const canReview = task.status === 'TERMINEE' || task.status === 'DECLAREE';
  const hint = [task.folder_name || task.list_name || 'Sans projet', rowHint(task)].filter(Boolean).join(' · ');

  function openForm(name) {
    setText('');
    setForm((current) => (current === name ? null : name));
  }

  async function run(action, success, failure) {
    setBusy(true);
    try {
      await action();
      notifySuccess(success);
      setForm(null);
      return true;
    } catch (err) {
      notifyError(err.response?.data?.error || failure);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function validate() {
    const action = task.status === 'DECLAREE' ? taskService.validateTask : taskService.confirmTask;
    if (await run(() => action(task.id), 'Tâche validée', 'Impossible de valider la tâche')) onReviewed(task.id);
  }

  async function submitForm(event) {
    event.preventDefault();
    if (form === 'reject') {
      const done = await run(
        () => taskService.rejectTask(task.id, text.trim()),
        'Tâche renvoyée à l’employé',
        'Impossible de renvoyer la tâche'
      );
      if (done) onReviewed(task.id);
    } else {
      await run(() => taskService.createNote(task.id, text.trim()), 'Note ajoutée', 'Impossible d’ajouter la note');
    }
  }

  function openProject() {
    navigate('/admin/lists', {
      state: {
        selectList: { id: task.list_id, name: task.list_name, folderId: task.folder_id, spaceId: task.space_id },
      },
    });
  }

  return (
    <li>
      <button type="button" className="epan-row" aria-expanded={open} onClick={onToggle}>
        <span className="epan-row-text">
          <span className="epan-row-title">{task.title}</span>
          <span className="epan-row-hint">{hint}</span>
        </span>
        <RowInfo task={task} today={today} runningSince={runningSince} />
        <IconChevronDown className="epan-chevron" />
      </button>
      {open && (
        <div className="epan-open">
          <dl>
            {task.list_name && (
              <>
                <dt>Projet</dt>
                <dd>
                  <button type="button" className="epan-link" onClick={openProject} title="Ouvrir ce projet">
                    {[task.space_name, task.folder_name, task.list_name].filter(Boolean).join(' › ')}
                  </button>
                </dd>
              </>
            )}
            <dt>Priorité</dt>
            <dd>{priorityLabel(task.priority)}</dd>
            {deadline && (
              <>
                <dt>Échéance</dt>
                <dd>
                  {formatDeadlineDate(deadline, { day: 'numeric', month: 'long', year: 'numeric' })}
                  {late > 0 && <span className="epan-late"> · {late} j de retard</span>}
                </dd>
              </>
            )}
            {task.time_spent_seconds > 0 && (
              <>
                <dt>Temps passé</dt>
                <dd>{formatSpan(task.time_spent_seconds)}</dd>
              </>
            )}
          </dl>
          <div className="epan-buttons">
            {canReview && (
              <button type="button" className="epan-btn epan-btn--main" onClick={validate} disabled={busy}>
                <IconCheck /> Valider
              </button>
            )}
            {task.status === 'TERMINEE' && (
              <button
                type="button"
                className="epan-btn"
                aria-expanded={form === 'reject'}
                onClick={() => openForm('reject')}
                disabled={busy}
              >
                Renvoyer
              </button>
            )}
            <button
              type="button"
              className="epan-btn"
              onClick={() => navigate(`/tasks/${task.id}`, { state: { backgroundLocation: location } })}
            >
              Ouvrir
            </button>
            <button
              type="button"
              className="epan-btn"
              aria-expanded={form === 'note'}
              onClick={() => openForm('note')}
              disabled={busy}
            >
              <IconPencil /> Note
            </button>
          </div>
          {form && (
            <form className="epan-form" onSubmit={submitForm}>
              <label htmlFor={`epan-${form}-${task.id}`}>{FORMS[form].label}</label>
              <textarea
                key={form}
                id={`epan-${form}-${task.id}`}
                value={text}
                onChange={(event) => setText(event.target.value)}
                rows={3}
                autoFocus
              />
              <div className="epan-buttons">
                <button type="submit" className="epan-btn epan-btn--main" disabled={busy || !text.trim()}>
                  {FORMS[form].submit}
                </button>
                <button type="button" className="epan-btn" onClick={() => setForm(null)}>
                  Annuler
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </li>
  );
}

export default EmployeeTaskRow;
