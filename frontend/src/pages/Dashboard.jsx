import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import useAuthStore from '../store/authStore';
import * as taskService from '../services/taskService';
import * as statsService from '../services/statsService';
import * as sessionService from '../services/sessionService';
import EmployeeLayout from '../components/employee/EmployeeLayout';
import NewTaskModal from '../components/employee/NewTaskModal';
import FinishTaskDialog from '../components/FinishTaskDialog';
import { formatDurationShort, formatRelativeTime } from '../utils/formatters';
import { deadlineInfo } from '../utils/deadlineBadge';
import { businessDayNow } from '../utils/businessDay';
import { boardMove, buildTimeline, countOverdue, groupTasksByColumn, workedSecondsToday } from '../utils/dashboardTimeline';
import { notifyError, notifySuccess } from '../utils/toast';
import { IconCheckCircle, IconClock, IconPlay, IconStop, IconArrowRight } from '../components/icons';
import '../styles/dashboard-timeline.css';

function apiErrorMessage(err, fallback) {
  const data = err.response?.data;
  const message = typeof data?.error === 'string' ? data.error : data?.error?.message;
  return typeof message === 'string' ? message : fallback;
}

const COLUMN_LIMIT = 4;
const TICK_MS = 30000;

const ACTIVITY_META = {
  VALIDATE_MY_DAY: { icon: IconCheckCircle, variant: 'success', label: () => 'Vous avez validé votre journée' },
  START_TIMELOG: { icon: IconPlay, variant: 'info', label: (a) => `Chrono démarré sur « ${a.task_title || 'une tâche'} »` },
  STOP_TIMELOG: { icon: IconStop, variant: 'muted', label: (a) => `Chrono arrêté sur « ${a.task_title || 'une tâche'} »` },
  AUTO_STOP_TIMELOG: { icon: IconClock, variant: 'muted', label: (a) => `Chrono basculé depuis « ${a.task_title || 'une tâche'} »` },
  AUTO_STOP_TIMELOG_LOGOUT: {
    icon: IconClock,
    variant: 'muted',
    label: () => 'Chrono arrêté automatiquement à la déconnexion',
  },
  COMPLETE_TASK: { icon: IconCheckCircle, variant: 'success', label: (a) => `Tâche « ${a.task_title || ''} » terminée` },
};

const COLUMNS = [
  { key: 'todo', label: 'À faire', tone: 'todo' },
  { key: 'inProgress', label: 'En cours', tone: 'progress' },
  { key: 'review', label: 'À valider', tone: 'review' },
];

function clock(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function hoursLabel(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);
  return minutes ? `${hours}h${String(minutes).padStart(2, '0')}` : `${hours}h`;
}

function longToday() {
  const text = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function ProgressRing({ value, max }) {
  const ratio = max > 0 ? Math.min(1, value / max) : 0;
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg className="dbt-ring" viewBox="0 0 64 64" role="img" aria-label={`${Math.round(ratio * 100)} % du temps prévu`}>
      <circle className="dbt-ring-track" cx="32" cy="32" r={radius} />
      <circle
        className="dbt-ring-value"
        cx="32"
        cy="32"
        r={radius}
        strokeDasharray={`${ratio * circumference} ${circumference}`}
        transform="rotate(-90 32 32)"
      />
    </svg>
  );
}

function TimelineItem({ item, location }) {
  let time = '';
  let meta = '';
  if (item.kind === 'done') {
    time = clock(item.start);
    meta = `${clock(item.start)} – ${clock(item.end)} · ${formatDurationShort(item.seconds)}`;
  } else if (item.kind === 'running') {
    time = clock(item.start);
    meta = `en cours · ${formatDurationShort(item.seconds)}`;
  } else if (item.kind === 'planned') {
    meta = 'prévu aujourd’hui';
  } else {
    meta = 'à rendre aujourd’hui';
  }
  const title = item.kind === 'deadline' ? `Échéance : ${item.title}` : item.title;
  return (
    <li className={`dbt-tl-item dbt-tl-item--${item.kind}`}>
      <span className="dbt-tl-time">{time}</span>
      <div className="dbt-tl-rail">
        <Link to={`/tasks/${item.taskId}`} state={{ backgroundLocation: location }} className="dbt-tl-card">
          <span className="dbt-tl-title">{title}</span>
          <span className="dbt-tl-meta">{meta}</span>
        </Link>
      </div>
    </li>
  );
}

function TaskCard({ task, tone, today, location, dragging, onDragStart, onDragEnd }) {
  const info = task.status === 'TERMINEE' ? null : deadlineInfo(task.deadline, today);
  const classes = ['dbt-task'];
  if (tone === 'progress' && task.has_active_session) classes.push('dbt-task--active');
  if (dragging) classes.push('dbt-task--dragging');
  return (
    <Link
      to={`/tasks/${task.id}`}
      state={{ backgroundLocation: location }}
      className={classes.join(' ')}
      draggable
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(task.id));
        onDragStart(task);
      }}
      onDragEnd={onDragEnd}
    >
      {task.status === 'A_REPRENDRE' && <span className="pill pill--st pill--st-redo dbt-task-tag">À reprendre</span>}
      <span className="dbt-task-title">{task.title}</span>
      {task.list_name && <span className="dbt-task-project">{task.list_name}</span>}
      {task.redo?.motif && <span className="dbt-task-redo">{task.redo.motif}</span>}
      {task.status === 'DECLAREE' && <span className="dbt-task-meta">Pas encore validée par l’admin</span>}
      {task.status === 'TERMINEE' && <span className="dbt-task-meta">En attente de la confirmation de l’admin</span>}
      {info && (
        <span className={`dbt-task-due dbt-task-due--${info.urgency}`}>
          {info.urgency === 'normal' ? `Échéance ${info.label}` : info.label}
        </span>
      )}
    </Link>
  );
}

function Dashboard() {
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();
  const location = useLocation();

  const [myDay, setMyDay] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [entries, setEntries] = useState([]);
  const [session, setSession] = useState(null);
  const [weekConfirmed, setWeekConfirmed] = useState(0);
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(Date.now());
  const [createOpen, setCreateOpen] = useState(false);

  const today = businessDayNow();
  const firstName = user?.first_name || user?.full_name?.split(' ')[0] || '';

  const load = useCallback(async () => {
    if (!user?.id) return;
    const day = businessDayNow();
    const [dayResult, tasksResult, timelogResult, sessionResult, activityResult] = await Promise.allSettled([
      taskService.getMyDay(),
      taskService.getTasks(),
      statsService.getWeeklyTimelog(user.id, day),
      sessionService.getMyCurrentSession(),
      taskService.getMyActivity(),
    ]);
    if (dayResult.status === 'fulfilled') setMyDay(dayResult.value || []);
    if (tasksResult.status === 'fulfilled') setTasks(tasksResult.value || []);
    if (timelogResult.status === 'fulfilled') {
      setEntries(timelogResult.value?.entries_by_day?.[day] || []);
      const weekStart = timelogResult.value?.week_start_date;
      if (weekStart) {
        statsService
          .getMyStats(weekStart, day)
          .then((stats) => setWeekConfirmed(Number(stats?.summary?.tasks_confirmed) || 0))
          .catch(() => {});
      }
    }
    if (sessionResult.status === 'fulfilled') setSession(sessionResult.value);
    if (activityResult.status === 'fulfilled') setActivity(activityResult.value || []);
    setNow(Date.now());
    setLoading(false);
  }, [user?.id]);

  useEffect(() => {
    if (user?.role === 'ADMIN') {
      navigate('/admin', { replace: true });
      return undefined;
    }
    if (user?.role !== 'EMPLOYEE') return undefined;

    load();
    const tick = window.setInterval(() => setNow(Date.now()), TICK_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    window.addEventListener('timelog:changed', load);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(tick);
      window.removeEventListener('timelog:changed', load);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user?.role, navigate, load]);

  const timeline = useMemo(() => buildTimeline({ entries, myDay, tasks, today, now }), [entries, myDay, tasks, today, now]);
  const columns = useMemo(() => groupTasksByColumn(tasks), [tasks]);
  const [dragTask, setDragTask] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  // Tâche glissée dans « À valider » : on demande d'abord « À valider » ou « Terminée ».
  const [finishTask, setFinishTask] = useState(null);

  const endDrag = () => {
    setDragTask(null);
    setDropTarget(null);
  };

  const dropOn = async (columnKey) => {
    const task = dragTask;
    endDrag();
    if (!task) return;
    const { action, reason } = boardMove(task, columnKey);
    if (!action) {
      if (reason) notifyError(reason);
      return;
    }
    if (action === 'complete') {
      setFinishTask(task);
      return;
    }
    const previous = tasks;
    setTasks((list) =>
      list.map((item) => {
        if (item.id === task.id) return { ...item, status: 'EN_COURS', has_active_session: true };
        return { ...item, has_active_session: false };
      })
    );
    try {
      const result = await taskService.startTimelog(task.id);
      notifySuccess(
        result?.switchedFromTaskId
          ? `Chrono précédent arrêté (${formatDurationShort(result.switchedFromDuration)}), chrono démarré sur « ${task.title} »`
          : `Chrono démarré sur « ${task.title} »`
      );
    } catch (err) {
      setTasks(previous);
      notifyError(apiErrorMessage(err, 'Impossible de déplacer la tâche'));
    } finally {
      load();
    }
  };

  // Choix fait dans la petite fenêtre : TERMINEE (« À valider ») ou CONFIRMEE (« Terminée »).
  const finishFromBoard = async (status) => {
    const task = finishTask;
    if (!task) return;
    const previous = tasks;
    setTasks((list) =>
      list.map((item) => (item.id === task.id ? { ...item, status, has_active_session: false } : item))
    );
    try {
      await taskService.completeTask(task.id, status);
      notifySuccess(
        status === 'CONFIRMEE'
          ? `« ${task.title} » est terminée`
          : `« ${task.title} » est « À valider » : l’admin va la vérifier`
      );
      setFinishTask(null);
    } catch (err) {
      setTasks(previous);
      notifyError(apiErrorMessage(err, 'Impossible de terminer la tâche'));
    } finally {
      load();
    }
  };
  const overdue = useMemo(() => countOverdue(tasks, today), [tasks, today]);
  const worked = workedSecondsToday(entries, now);
  const limitSeconds = Number(session?.daily_limit_seconds) || 0;
  const connectedSince = session?.login_at ? clock(session.login_at) : null;
  const dayValidated = myDay.length > 0 && myDay.every((item) => item.validated_at);

  if (user?.role !== 'EMPLOYEE') {
    return null;
  }

  return (
    <EmployeeLayout
      title="Dashboard"
      breadcrumb={[{ label: 'Accueil' }]}
      subtitle={firstName ? `Bonjour ${firstName}, voici votre journée` : 'Voici votre journée'}
      skeleton={loading ? 'dashboard' : null}
    >
      <div className="dbt-grid">
        <section className="dbt-card dbt-day" aria-labelledby="dbt-day-title">
          <p className="dbt-eyebrow">{longToday()}</p>
          <div className="dbt-day-head">
            <h2 id="dbt-day-title" className="dbt-day-title">
              Ma journée
            </h2>
            {dayValidated ? (
              <span className="dbt-badge dbt-badge--ok">
                <IconCheckCircle /> Validée
              </span>
            ) : (
              <Link to="/my-day" className="dbt-badge dbt-badge--todo">
                À valider
              </Link>
            )}
          </div>
          <p className="dbt-day-sub">
            {connectedSince ? `Connecté depuis ${connectedSince} · ` : ''}
            {formatDurationShort(worked)} travaillées
          </p>

          {timeline.length === 0 ? (
            <div className="dbt-empty">
              <p>Rien encore aujourd’hui.</p>
              <Link to="/my-day" className="app-link">
                Choisir mes tâches du jour <IconArrowRight />
              </Link>
            </div>
          ) : (
            <ol className="dbt-tl">
              {timeline.map((item) => (
                <TimelineItem key={item.key} item={item} location={location} />
              ))}
            </ol>
          )}
          <Link to="/my-day" className="app-link dbt-day-link">
            Voir ma journée complète <IconArrowRight />
          </Link>
        </section>

        <div className="dbt-main">
          <section className="dbt-kpis" aria-label="Chiffres clés">
            <div className="dbt-card dbt-kpi dbt-kpi--ring">
              <ProgressRing value={worked} max={limitSeconds || Math.max(worked, 1)} />
              <div>
                <p className="dbt-kpi-value">{formatDurationShort(worked)}</p>
                <p className="dbt-kpi-label">
                  {limitSeconds ? `sur ${hoursLabel(limitSeconds)} prévues` : 'travaillées aujourd’hui'}
                </p>
              </div>
            </div>
            <Link to="/stats" className="dbt-card dbt-kpi">
              <p className="dbt-kpi-value">
                {weekConfirmed} tâche{weekConfirmed > 1 ? 's' : ''}
              </p>
              <p className="dbt-kpi-label">terminée{weekConfirmed > 1 ? 's' : ''} cette semaine</p>
            </Link>
            <Link to="/tasks" className={`dbt-card dbt-kpi${overdue > 0 ? ' dbt-kpi--alert' : ''}`}>
              <p className="dbt-kpi-value">{overdue > 0 ? `${overdue} en retard` : 'Aucun retard'}</p>
              <p className="dbt-kpi-label">{overdue > 0 ? 'à traiter en priorité' : 'toutes les échéances sont tenues'}</p>
            </Link>
          </section>

          <section className="dbt-card" aria-labelledby="dbt-tasks-title">
            <div className="dbt-card-head">
              <h2 id="dbt-tasks-title" className="dbt-card-title">
                Mes tâches
              </h2>
              <div className="dbt-card-actions">
                <Link to="/tasks" className="app-link">
                  Toutes mes tâches <IconArrowRight />
                </Link>
                <button type="button" className="btn btn-primary dbt-new" onClick={() => setCreateOpen(true)}>
                  + Nouvelle tâche
                </button>
              </div>
            </div>
            <div className="dbt-board">
              {COLUMNS.map((column) => {
                const list = columns[column.key];
                const move = dragTask ? boardMove(dragTask, column.key) : null;
                const colClasses = [`dbt-col dbt-col--${column.tone}`];
                if (move?.action) colClasses.push('dbt-col--droppable');
                if (move?.action && dropTarget === column.key) colClasses.push('dbt-col--over');
                if (move && !move.action && move.reason) colClasses.push('dbt-col--blocked');
                return (
                  <div
                    key={column.key}
                    className={colClasses.join(' ')}
                    onDragOver={(event) => {
                      if (!dragTask) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = 'move';
                      if (dropTarget !== column.key) setDropTarget(column.key);
                    }}
                    onDragLeave={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget)) setDropTarget(null);
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      dropOn(column.key);
                    }}
                  >
                    <p className="dbt-col-title">
                      {column.label} · {list.length}
                    </p>
                    {list.length === 0 && <p className="dbt-col-empty">Rien ici.</p>}
                    {list.slice(0, COLUMN_LIMIT).map((task) => (
                      <TaskCard
                        key={task.id}
                        task={task}
                        tone={column.tone}
                        today={today}
                        location={location}
                        dragging={dragTask?.id === task.id}
                        onDragStart={setDragTask}
                        onDragEnd={endDrag}
                      />
                    ))}
                    {list.length > COLUMN_LIMIT && (
                      <Link to="/tasks" className="dbt-col-more">
                        + {list.length - COLUMN_LIMIT} autre{list.length - COLUMN_LIMIT > 1 ? 's' : ''}
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="dbt-card" aria-labelledby="dbt-activity-title">
            <h2 id="dbt-activity-title" className="dbt-card-title">
              Activité récente
            </h2>
            {activity.length === 0 && <p className="dbt-col-empty">Aucune activité récente.</p>}
            <ul className="dbt-activity">
              {activity.slice(0, 6).map((entry, index) => {
                const meta = ACTIVITY_META[entry.action];
                if (!meta) return null;
                const Icon = meta.icon;
                return (
                  <li key={`${entry.timestamp}-${index}`} className="dbt-activity-item">
                    <span className={`activity-icon activity-icon--${meta.variant}`}>
                      <Icon />
                    </span>
                    <span className="dbt-activity-text">{meta.label(entry)}</span>
                    <span className="dbt-activity-time">{formatRelativeTime(entry.timestamp)}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>

      <NewTaskModal open={createOpen} onClose={() => setCreateOpen(false)} onCreated={load} />
      {finishTask && (
        <FinishTaskDialog title={finishTask.title} onChoose={finishFromBoard} onClose={() => setFinishTask(null)} />
      )}
    </EmployeeLayout>
  );
}

export default Dashboard;
