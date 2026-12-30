import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import * as userService from '../../services/userService';
import DayAvatar from './DayAvatar';
import EmployeeDayView from './EmployeeDayView';
import EmployeeTaskRow from './EmployeeTaskRow';
import Skeleton from '../Skeleton';
import { IconAlert, IconChat, IconChevronRight, IconPlus, IconUser, IconX } from '../icons';
import { ownActivityText } from '../../utils/activityLabels';
import {
  TASK_FILTERS,
  formatMoment,
  lateSummary,
  personDay,
  presenceText,
  taskGroups,
} from '../../utils/employeePanel';
import { userStatusLabel } from '../../utils/taskStatus';
import { roleOf } from '../../utils/teamDay';
import '../../styles/employee-panel.css';

const GROUP_PREVIEW = 8;
const ACTIVITY_PREVIEW = 15;
const LOAD_ERROR = 'Impossible de charger les tâches et l’activité de cette personne.';

const firstToReview = (tasks, exceptId) =>
  tasks.find((task) => task.status === 'TERMINEE' && task.id !== exceptId)?.id || null;

/** La fiche d'une personne, ouverte depuis la vue d'ensemble : sa journée, ses tâches, son activité. */
function EmployeeDetailPanel({ employeeId, day, now, avatarUrl, onClose }) {
  const location = useLocation();
  const panelRef = useRef(null);
  const openedOnceRef = useRef(false);
  const [detail, setDetail] = useState(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState('day');
  const [filter, setFilter] = useState('all');
  const [openTaskId, setOpenTaskId] = useState(null);
  const [allActivity, setAllActivity] = useState(false);

  const person = day.employees.find((employee) => employee.id === employeeId);
  const summary = useMemo(() => (person ? personDay(person, day, now) : null), [person, day, now]);
  const user = detail?.user || person;

  const load = useCallback(async () => {
    try {
      const data = await userService.getUserDetail(employeeId);
      setDetail(data);
      setFailed(false);
      // À la première ouverture, la première tâche rendue est déjà dépliée : on peut la valider tout de suite.
      if (!openedOnceRef.current) {
        openedOnceRef.current = true;
        setOpenTaskId(firstToReview(data.tasks));
      }
    } catch (err) {
      if (!err.isAuthError) setFailed(true);
    }
  }, [employeeId]);

  useEffect(() => {
    load();
    window.addEventListener('tasks:changed', load);
    return () => window.removeEventListener('tasks:changed', load);
  }, [load]);

  useEffect(() => {
    const opener = document.activeElement;
    panelRef.current?.focus();
    return () => opener?.focus?.({ preventScroll: true });
  }, []);

  useEffect(() => {
    function onKey(event) {
      // Une tâche ouverte par-dessus la fiche se ferme d'abord, seule.
      if (event.key === 'Escape' && window.location.pathname === location.pathname) onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, location.pathname]);

  const tasks = useMemo(() => detail?.tasks || [], [detail]);
  const late = useMemo(() => lateSummary(tasks, day.date), [tasks, day.date]);
  const toReview = useMemo(() => taskGroups(tasks, 'review', day.date)[0]?.tasks || [], [tasks, day.date]);
  const planned = useMemo(() => {
    const ids = new Set(detail?.daily_task_ids || []);
    return tasks.filter((task) => ids.has(task.id) && !toReview.includes(task));
  }, [detail, tasks, toReview]);

  function handleReviewed(taskId) {
    setOpenTaskId(firstToReview(tasks, taskId));
    // La liste se recharge, et les chiffres de la vue d'ensemble avec elle.
    window.dispatchEvent(new Event('tasks:changed'));
  }

  function showTasks(nextFilter) {
    setTab('tasks');
    setFilter(nextFilter);
    setOpenTaskId(null);
  }

  const renderTasks = (list) => (
    <ul className="epan-tasks">
      {list.map((task) => (
        <EmployeeTaskRow
          key={task.id}
          task={task}
          today={day.date}
          open={openTaskId === task.id}
          onToggle={() => setOpenTaskId((current) => (current === task.id ? null : task.id))}
          runningSince={summary?.entries.find((entry) => entry.running && entry.taskId === task.id)?.start}
          onReviewed={handleReviewed}
        />
      ))}
    </ul>
  );

  const renderGroup = (key, label, list, onMore) => (
    <section key={key}>
      <h3 className={`epan-group${key === 'late' ? ' epan-group--late' : ''}`}>
        {label} <span>{list.length}</span>
      </h3>
      {renderTasks(onMore ? list.slice(0, GROUP_PREVIEW) : list)}
      {onMore && list.length > GROUP_PREVIEW && (
        <button type="button" className="epan-link epan-more" onClick={onMore}>
          {list.length === GROUP_PREVIEW + 1 ? 'Voir la dernière' : `Voir les ${list.length - GROUP_PREVIEW} autres`}
        </button>
      )}
    </section>
  );

  const waiting = failed ? (
    <div className="epan-empty" role="alert">
      <p>{LOAD_ERROR}</p>
      <button type="button" className="epan-btn" onClick={load}>
        Réessayer
      </button>
    </div>
  ) : (
    <div className="epan-loading" aria-label="Chargement">
      {[0, 1, 2, 3].map((index) => (
        <Skeleton key={index} h={44} r={10} />
      ))}
    </div>
  );

  const dayView = (
    <>
      {person ? (
        <EmployeeDayView person={person} day={day} now={now} summary={summary} />
      ) : (
        <p className="epan-muted epan-muted--padded">La journée des comptes inactifs n’est pas suivie.</p>
      )}
      {!detail ? (
        waiting
      ) : (
        <>
          {late.count > 0 && (
            <button type="button" className="epan-warning" onClick={() => showTasks('late')}>
              <IconAlert />
              <span>
                <strong>{late.count === 1 ? '1 tâche en retard' : `${late.count} tâches en retard`}</strong>
                {late.count === 1 ? ', de ' : ', la plus ancienne de '}
                {late.oldest === 1 ? '1 jour' : `${late.oldest} jours`}
              </span>
              <IconChevronRight />
            </button>
          )}
          {toReview.length > 0 && renderGroup('review', 'À valider', toReview, () => showTasks('review'))}
          {planned.length > 0 && renderGroup('planned', 'Prévues aujourd’hui', planned)}
        </>
      )}
    </>
  );

  const groups = taskGroups(tasks, filter, day.date);
  const tasksView = !detail ? (
    waiting
  ) : tasks.length === 0 ? (
    <div className="epan-empty">
      <p>Aucune tâche pour l’instant.</p>
    </div>
  ) : (
    <>
      <div className="epan-filters" role="group" aria-label="Filtrer les tâches">
        {TASK_FILTERS.map((item) => (
          <button key={item.key} type="button" aria-pressed={filter === item.key} onClick={() => showTasks(item.key)}>
            {item.label}
          </button>
        ))}
      </div>
      {groups.length === 0 ? (
        <div className="epan-empty">
          <p>Aucune tâche dans ce filtre.</p>
        </div>
      ) : (
        groups.map((group) =>
          renderGroup(group.key, group.label, group.tasks, filter === 'all' ? () => showTasks(group.key) : null)
        )
      )}
    </>
  );

  const activity = detail?.recent_activity || [];
  const activityView = !detail ? (
    waiting
  ) : activity.length === 0 ? (
    <div className="epan-empty">
      <p>Aucune activité récente.</p>
    </div>
  ) : (
    <>
      <ul className="epan-activity">
        {(allActivity ? activity : activity.slice(0, ACTIVITY_PREVIEW)).map((entry, index) => (
          <li key={`${entry.timestamp}-${index}`}>
            <span>
              {ownActivityText(entry.action)}
              {entry.task_title && (
                <Link to={`/tasks/${entry.entity_id}`} state={{ backgroundLocation: location }}>
                  {entry.task_title}
                </Link>
              )}
            </span>
            <time dateTime={entry.timestamp}>{formatMoment(entry.timestamp, now)}</time>
          </li>
        ))}
      </ul>
      {!allActivity && activity.length > ACTIVITY_PREVIEW && (
        <button type="button" className="epan-link epan-more" onClick={() => setAllActivity(true)}>
          Voir les {activity.length - ACTIVITY_PREVIEW} autres
        </button>
      )}
    </>
  );

  const isActive = !user?.status || user.status === 'ACTIF';

  return (
    <>
      <div className="epan-overlay" onClick={onClose} />
      <aside className="epan" role="dialog" aria-label={`Fiche de ${user?.full_name || 'la personne'}`} ref={panelRef} tabIndex={-1}>
        <header className="epan-head">
          <DayAvatar name={user?.full_name} online={person?.is_connected} url={avatarUrl} className="epan-avatar" />
          <div className="epan-identity">
            <h2>{user?.full_name || 'Chargement…'}</h2>
            {user && (
              <p>
                {roleOf(user)} · {person ? presenceText(person, summary.sessions) : `compte ${userStatusLabel(user.status).toLowerCase()}`}
              </p>
            )}
          </div>
          <button type="button" className="epan-close" onClick={onClose} aria-label="Fermer la fiche">
            <IconX />
          </button>
        </header>

        <div className="epan-actions">
          {isActive && (
            <Link
              to="/admin/create-task"
              state={{ backgroundLocation: location, prefill: { assigned_to: employeeId } }}
              className="epan-btn epan-btn--main"
            >
              <IconPlus /> Donner une tâche
            </Link>
          )}
          <Link to="/admin/messaging" state={{ employeeId }} className="epan-btn">
            <IconChat /> Message
          </Link>
          <Link to={`/admin/users/${employeeId}`} className="epan-btn">
            <IconUser /> Profil
          </Link>
        </div>

        <div className="epan-tabs" role="tablist" aria-label="Contenu de la fiche">
          {[
            ['day', 'Aujourd’hui'],
            ['tasks', 'Tâches', detail ? tasks.length : null],
            ['activity', 'Activité'],
          ].map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              role="tab"
              id={`epan-tab-${key}`}
              aria-selected={tab === key}
              aria-controls="epan-content"
              onClick={() => setTab(key)}
            >
              {label}
              {count != null && <span>{count}</span>}
            </button>
          ))}
        </div>

        <div className="epan-content" id="epan-content" role="tabpanel" aria-labelledby={`epan-tab-${tab}`} key={tab}>
          {{ day: dayView, tasks: tasksView, activity: activityView }[tab]}
        </div>
      </aside>
    </>
  );
}

export default EmployeeDetailPanel;
