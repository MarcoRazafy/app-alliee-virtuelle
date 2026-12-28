import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import useAuthStore from '../store/authStore';
import useLoginPopupStore from '../store/loginPopupStore';
import { getDeadlineReminder } from '../services/taskService';
import { IconAlert, IconCalendarCheck, IconX } from './icons';
import { STATUS_PILL, displayStatusOf, priorityLabel, priorityPillClass } from '../utils/taskStatus';
import {
  consumeReminderPending,
  formatDueDate,
  hasReminderContent,
  lateLabel,
  reminderSummary,
  taskLocation,
} from '../utils/deadlineReminder';
import '../styles/deadline-reminder.css';

function ReminderTask({ task, late, onOpen }) {
  const status = displayStatusOf(task);
  const location = taskLocation(task);
  return (
    <li>
      <button type="button" className="dr-task" onClick={() => onOpen(task.id)}>
        <span className="dr-task-main">
          <span className="dr-task-title">{task.title}</span>
          {location && <span className="dr-task-path">{location}</span>}
          {late && (
            <span className="dr-task-late">
              {lateLabel(task.days_late)} · prévue le {formatDueDate(task.deadline)}
            </span>
          )}
        </span>
        <span className="dr-task-meta">
          <span className={`pill ${STATUS_PILL[status]?.className || ''}`}>{STATUS_PILL[status]?.label || status}</span>
          <span className={`pill ${priorityPillClass(task.priority)}`}>{priorityLabel(task.priority)}</span>
        </span>
      </button>
    </li>
  );
}

export default function DeadlineReminder() {
  const user = useAuthStore((state) => state.user);
  const location = useLocation();
  const navigate = useNavigate();
  const [reminder, setReminder] = useState(null);
  const waitingForBirthday = useLoginPopupStore((state) => state.birthday !== 'idle' || state.newYear !== 'idle');
  const visible = Boolean(reminder && user && !waitingForBirthday);

  useEffect(() => {
    if (!user || location.pathname === '/login') return;
    if (!consumeReminderPending(window.sessionStorage)) return;
    if (user.role !== 'EMPLOYEE') return;
    const userId = user.id;
    getDeadlineReminder()
      .then((data) => {
        if (useAuthStore.getState().user?.id !== userId) return;
        if (hasReminderContent(data)) setReminder(data);
      })
      .catch(() => {});
  }, [user, location.pathname]);

  useEffect(() => {
    if (!user) setReminder(null);
  }, [user]);

  useEffect(() => {
    if (!visible) return undefined;
    function onKeyDown(event) {
      if (event.key === 'Escape') setReminder(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible]);

  if (!visible) return null;

  const today = reminder.today || [];
  const late = reminder.late || [];

  function close() {
    setReminder(null);
  }

  function openTask(taskId) {
    setReminder(null);
    navigate(`/tasks/${taskId}`, { state: { backgroundLocation: location } });
  }

  function openMyTasks() {
    setReminder(null);
    navigate('/tasks');
  }

  return (
    <div
      className="dr-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section className="dr-modal" role="dialog" aria-modal="true" aria-labelledby="dr-title">
        <button type="button" className="dr-close" onClick={close} aria-label="Fermer">
          <IconX />
        </button>
        <header className="dr-head">
          <span className={`dr-head-icon${late.length > 0 ? ' dr-head-icon--late' : ''}`}>
            {late.length > 0 ? <IconAlert /> : <IconCalendarCheck />}
          </span>
          <div>
            <h2 id="dr-title">Vos échéances</h2>
            <p>{reminderSummary(today.length, late.length)}</p>
          </div>
        </header>

        <div className="dr-body">
          {today.length > 0 && (
            <div className="dr-section">
              <h3>
                À rendre aujourd’hui <span className="dr-count">{today.length}</span>
              </h3>
              <ul>
                {today.map((task) => (
                  <ReminderTask key={task.id} task={task} onOpen={openTask} />
                ))}
              </ul>
            </div>
          )}
          {late.length > 0 && (
            <div className="dr-section dr-section--late">
              <h3>
                En retard <span className="dr-count dr-count--late">{late.length}</span>
              </h3>
              <ul>
                {late.map((task) => (
                  <ReminderTask key={task.id} task={task} late onOpen={openTask} />
                ))}
              </ul>
            </div>
          )}
        </div>

        <footer className="dr-actions">
          <button type="button" className="btn-outline" onClick={openMyTasks}>
            Voir mes tâches
          </button>
          <button type="button" className="btn-primary" onClick={close} autoFocus>
            J’ai compris
          </button>
        </footer>
      </section>
    </div>
  );
}
