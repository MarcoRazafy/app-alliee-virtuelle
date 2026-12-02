import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import * as dashboardService from '../../services/dashboardService';
import * as avatarService from '../../services/avatarService';
import * as dailyService from '../../services/dailyService';
import { getSocket } from '../../services/socket';
import EmployeeDetailPanel from '../../components/admin/EmployeeDetailPanel';
import { formatClock, formatDurationShort } from '../../utils/formatters';
import { notifyError } from '../../utils/toast';
import {
  IconWorkspace,
  IconPlay,
  IconAlert,
  IconSearch,
  IconArrowRight,
  IconCheckCircle,
  IconListUl,
} from '../../components/icons';
import '../../styles/admin.css';
import { PageSkeleton } from '../../components/Skeleton';
import AnimatedNumber from '../../components/AnimatedNumber';

const PRIORITY_META = {
  URGENT: { label: 'Urgent', cls: 'urgent' },
  HAUTE: { label: 'Haute', cls: 'haute' },
  NORMALE: { label: 'Normale', cls: 'normale' },
  FAIBLE: { label: 'Faible', cls: 'faible' },
};

const STATUS_FILTERS = [
  { value: '', label: 'Tout' },
  { value: 'VALIDEE', label: 'À faire' },
  { value: 'EN_COURS', label: 'En cours' },
  { value: 'TERMINEE', label: 'Effectuées' },
];

function LiveClock({ startTime }) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    function tick() {
      setElapsed(Math.max(0, Math.floor((Date.now() - new Date(startTime).getTime()) / 1000)));
    }
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [startTime]);

  return <span className="monitor-chrono-value">{formatClock(elapsed)}</span>;
}

function Initials({ name, avatarUrl }) {
  const initials = (name || '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
  return avatarUrl ? <img src={avatarUrl} alt="" className="monitor-avatar monitor-avatar--image" /> : <span className="monitor-avatar">{initials || '?'}</span>;
}

const COL_PREVIEW = 3;

function AdminDashboard() {
  const location = useLocation();
  const [data, setData] = useState(null);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [query, setQuery] = useState('');
  const [lastUpdate, setLastUpdate] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [avatarUrls, setAvatarUrls] = useState({});
  const [activeOnly, setActiveOnly] = useState(false);
  const [expandedCols, setExpandedCols] = useState(() => new Set());

  function toggleCol(event, key) {
    event.preventDefault();
    event.stopPropagation();
    setExpandedCols((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function moreToggle(key, total) {
    if (total <= COL_PREVIEW) return null;
    const open = expandedCols.has(key);
    return (
      <span
        role="button"
        tabIndex={0}
        className="monitor-more monitor-more--toggle"
        aria-expanded={open}
        onClick={(event) => toggleCol(event, key)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') toggleCol(event, key);
        }}
      >
        {open ? 'Voir moins' : `Voir plus (+${total - COL_PREVIEW})`}
      </span>
    );
  }

  const visibleOf = (tasks, key) => (expandedCols.has(key) ? tasks : tasks.slice(0, COL_PREVIEW));
  const [showInProgressPanel, setShowInProgressPanel] = useState(false);
  const [dailyCounts, setDailyCounts] = useState({ todo: 0, daily: 0 });

  function load() {
    setRefreshing(true);
    dashboardService
      .getRealtimeDashboard()
      .then((payload) => {
        setData(payload);
        setLastUpdate(new Date());
      })
      .catch((err) => {
        if (!err.isAuthError) notifyError(err.response?.data?.error || 'Impossible de charger le tableau de bord');
      })
      .finally(() => setRefreshing(false));

    dailyService
      .getOverview()
      .then((d) => {
        const emps = d.employees || [];
        setDailyCounts({
          todo: emps.reduce((sum, e) => sum + (e.todo?.length || 0), 0),
          daily: emps.reduce((sum, e) => sum + (e.daily?.length || 0), 0),
        });
      })
      .catch(() => {});
  }

  useEffect(() => {
    load();
    const poll = setInterval(load, 30000);
    const onTasksChanged = () => load();
    window.addEventListener('tasks:changed', onTasksChanged);
    return () => {
      clearInterval(poll);
      window.removeEventListener('tasks:changed', onTasksChanged);
    };
  }, []);

  useEffect(() => {
    const socket = getSocket();
    socket.on('notification:new', load);
    socket.on('presence:update', load);
    return () => {
      socket.off('notification:new', load);
      socket.off('presence:update', load);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const avatarCacheRef = useRef(new Map());
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    const cache = avatarCacheRef.current;
    return () => {
      mountedRef.current = false;
      cache.forEach((url) => url && URL.revokeObjectURL(url));
    };
  }, []);

  useEffect(() => {
    const cache = avatarCacheRef.current;
    const missing = (data?.employees || []).filter((employee) => employee.has_avatar && !cache.has(employee.id));
    missing.forEach((employee) => cache.set(employee.id, null));
    missing.forEach(async (employee) => {
      try {
        const url = URL.createObjectURL(await avatarService.getUserAvatarBlob(employee.id));
        if (!mountedRef.current) return URL.revokeObjectURL(url);
        cache.set(employee.id, url);
        setAvatarUrls((current) => ({ ...current, [employee.id]: url }));
      } catch {
        cache.delete(employee.id);
      }
      return undefined;
    });
  }, [data?.employees]);

  function resetFilters() {
    setStatusFilter('');
    setPriorityFilter('');
    setQuery('');
    setActiveOnly(false);
  }

  const showTodo = !statusFilter || statusFilter === 'VALIDEE';
  const showInProgress = !statusFilter || statusFilter === 'EN_COURS';
  const showDone = !statusFilter || statusFilter === 'TERMINEE';

  function byPriority(tasks) {
    return priorityFilter ? tasks.filter((task) => task.priority === priorityFilter) : tasks;
  }

  const visibleEmployees = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.employees.filter(
      (employee) =>
        (!q || employee.full_name.toLowerCase().includes(q)) && (!activeOnly || employee.is_connected)
    );
  }, [data, query, activeOnly]);

  const inProgressTasks = useMemo(() => {
    if (!data) return [];
    return data.employees.flatMap((employee) =>
      (employee.in_progress || []).map((task) => ({ ...task, employee_name: employee.full_name }))
    );
  }, [data]);

  if (!data) {
    return <PageSkeleton variant="dashboard" />;
  }

  const activeCount = data.stats.active_employees;
  const hasFilters = statusFilter || priorityFilter || query.trim() || activeOnly;

  return (
    <div className="admin-dash">
      <div className="admin-toolbar">
        <div className="admin-live-badge">
          <span className="admin-live-dot" />
          En direct
          {lastUpdate && (
            <span className="admin-live-time">
              · mis à jour à{' '}
              {lastUpdate.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}
        </div>
        <div className="admin-toolbar-actions">
          <button type="button" className="btn-outline" onClick={load} disabled={refreshing}>
            {refreshing ? <span className="btn-spinner btn-spinner--dark" /> : <IconArrowRight />}
            Actualiser
          </button>
          <Link to="/admin/create-task" state={{ backgroundLocation: location }} className="btn-primary">
            <IconArrowRight />
            Créer une tâche
          </Link>
        </div>
      </div>

      <div className="admin-kpi-grid">
        <div
          className={`admin-kpi-card admin-kpi-card--green admin-kpi-card--clickable${activeOnly ? ' admin-kpi-card--on' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => setActiveOnly((v) => !v)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveOnly((v) => !v); } }}
          title="Filtrer les employés actifs"
        >
          <span className="admin-kpi-icon">
            <IconWorkspace />
          </span>
          <div className="admin-kpi-copy">
            <p>Employés actifs</p>
            <AnimatedNumber as="strong" value={activeCount} />
            <span className="admin-kpi-hint">
              {activeOnly ? 'filtre actif · clic pour tout voir' : 'connectés en ce moment'}
            </span>
          </div>
        </div>
        <div
          className={`admin-kpi-card admin-kpi-card--blue admin-kpi-card--clickable${showInProgressPanel ? ' admin-kpi-card--on' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => setShowInProgressPanel((v) => !v)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setShowInProgressPanel((v) => !v); } }}
          title="Voir les tâches en cours"
        >
          <span className="admin-kpi-icon">
            <IconPlay />
          </span>
          <div className="admin-kpi-copy">
            <p>Tâches en cours</p>
            <AnimatedNumber as="strong" value={data.stats.tasks_in_progress} />
            <span className="admin-kpi-hint">
              {showInProgressPanel ? 'clic pour masquer' : 'chronos démarrés · clic pour voir'}
            </span>
          </div>
        </div>
        <Link
          to="/admin/late"
          className="admin-kpi-card admin-kpi-card--red admin-kpi-card--clickable"
          title="Voir les tâches en retard"
        >
          <span className="admin-kpi-icon">
            <IconAlert />
          </span>
          <div className="admin-kpi-copy">
            <p>Tâches en retard</p>
            <AnimatedNumber as="strong" value={data.stats.tasks_late} />
            <span className="admin-kpi-hint">échéances dépassées · voir</span>
          </div>
        </Link>
        <Link
          to="/admin/daily"
          className="admin-kpi-card admin-kpi-card--violet admin-kpi-card--clickable"
          title="Voir les To Do / Daily des employés"
        >
          <span className="admin-kpi-icon">
            <IconListUl />
          </span>
          <div className="admin-kpi-copy">
            <p>To Do / Daily</p>
            <strong title="À faire / Fait aujourd'hui (équipe)">
              {dailyCounts.todo}/{dailyCounts.daily}
            </strong>
            <span className="admin-kpi-hint">à faire / fait · voir</span>
          </div>
        </Link>
      </div>

      {showInProgressPanel && (
        <div className="side-card inprogress-panel">
          <div className="side-card-header">
            <p className="side-card-title">Tâches en cours · {inProgressTasks.length}</p>
            <Link to="/admin/validate" className="app-link">
              Voir toutes les tâches <IconArrowRight />
            </Link>
          </div>
          {inProgressTasks.length === 0 ? (
            <div className="empty-state">Aucune tâche en cours pour le moment.</div>
          ) : (
            <div className="inprogress-list">
              {inProgressTasks.map((task) => (
                <Link
                  key={task.id}
                  to={`/tasks/${task.id}`}
                  state={{ backgroundLocation: location }}
                  className="inprogress-item"
                >
                  <span className="inprogress-item-title">{task.title}</span>
                  <span className="inprogress-item-emp">{task.employee_name}</span>
                  {task.session_start_time && <LiveClock startTime={task.session_start_time} />}
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="admin-filter-bar">
        <div className="filter-search admin-filter-search">
          <IconSearch />
          <input
            type="text"
            placeholder="Rechercher un employé…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="filter-groups">
          <div className="filter-group">
            <span className="filter-group-label">Statut</span>
            {STATUS_FILTERS.map((option) => (
              <button
                key={option.value || 'all'}
                type="button"
                className={`filter-chip${statusFilter === option.value ? ' filter-chip--active' : ''}`}
                onClick={() => setStatusFilter(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="filter-group">
            <span className="filter-group-label">Priorité</span>
            <select className="filter-select" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
              <option value="">Toutes</option>
              <option value="URGENT">Urgent</option>
              <option value="HAUTE">Haute</option>
              <option value="NORMALE">Normale</option>
              <option value="FAIBLE">Faible</option>
            </select>
          </div>
          {hasFilters && (
            <button type="button" className="admin-filter-reset" onClick={resetFilters}>
              Réinitialiser
            </button>
          )}
        </div>
      </div>

      {visibleEmployees.length === 0 ? (
        <div className="empty-state">Aucun employé ne correspond à votre recherche.</div>
      ) : (
        <div className="monitor-grid">
          {visibleEmployees.map((employee) => {
            const todo = byPriority(employee.todo);
            const inProgress = byPriority(employee.in_progress).sort(
              (a, b) => Number(Boolean(b.session_start_time)) - Number(Boolean(a.session_start_time))
            );
            const isActive = employee.is_connected;

            return (
              <button
                key={employee.id}
                type="button"
                className={`monitor-card${isActive ? ' monitor-card--active' : ''}`}
                onClick={() => setSelectedEmployeeId(employee.id)}
              >
                <div className="monitor-card-head">
                  <Initials name={employee.full_name} avatarUrl={avatarUrls[employee.id]} />
                  <div className="monitor-card-identity">
                    <span className="monitor-card-name">{employee.full_name}</span>
                    <span className="monitor-card-position">{employee.position || 'Employé'}</span>
      </div>
                  <span className={`monitor-status${isActive ? ' monitor-status--active' : ''}`}>
                    <span className="monitor-status-dot" />
                    {isActive ? 'En activité' : 'Au repos'}
                  </span>
                </div>

                <div className="monitor-cols">
                  {showTodo && (
                    <div className="monitor-col">
                      <span className="monitor-col-label">À faire · {todo.length}</span>
                      {todo.length === 0 ? (
                        <span className="monitor-col-empty">—</span>
                      ) : (
                        visibleOf(todo, `${employee.id}:todo`).map((task) => (
                          <span key={task.id} className="monitor-task">
                            <span className={`priority-dot priority-dot--${PRIORITY_META[task.priority]?.cls || 'normale'}`} />
                            <span className="monitor-task-title">{task.title}</span>
                          </span>
                        ))
                      )}
                      {moreToggle(`${employee.id}:todo`, todo.length)}
                    </div>
                  )}

                  {showInProgress && (
                    <div className="monitor-col">
                      <span className="monitor-col-label">En cours · {inProgress.length}</span>
                      {inProgress.length === 0 ? (
                        <span className="monitor-col-empty">—</span>
                      ) : (
                        visibleOf(inProgress, `${employee.id}:progress`).map((task) => (
                          <span key={task.id} className="monitor-task monitor-task--live">
                            <span className="monitor-task-title">{task.title}</span>
                            {task.session_start_time && <LiveClock startTime={task.session_start_time} />}
                          </span>
                        ))
                      )}
                      {moreToggle(`${employee.id}:progress`, inProgress.length)}
                    </div>
                  )}

                  {showDone && (
                    <div className="monitor-col">
                      <span className="monitor-col-label">Effectuées · {employee.done.length}</span>
                      {employee.done.length === 0 ? (
                        <span className="monitor-col-empty">—</span>
                      ) : (
                        visibleOf(employee.done, `${employee.id}:done`).map((task) => (
                          <span key={task.id} className="monitor-task monitor-task--done">
                            <IconCheckCircle />
                            <span className="monitor-task-title">{task.title}</span>
                          </span>
                        ))
                      )}
                      {moreToggle(`${employee.id}:done`, employee.done.length)}
                    </div>
                  )}
                </div>

                <span className="monitor-card-cta">
                  Voir le détail <IconArrowRight />
                </span>
              </button>
            );
          })}
        </div>
      )}

      {selectedEmployeeId && (
        <EmployeeDetailPanel employeeId={selectedEmployeeId} onClose={() => setSelectedEmployeeId(null)} />
      )}
    </div>
  );
}

export default AdminDashboard;
