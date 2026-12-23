import { useEffect, useState, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import * as taskService from '../services/taskService';
import EmployeeLayout from '../components/employee/EmployeeLayout';
import Pagination from '../components/Pagination';
import { formatDurationShort } from '../utils/formatters';
import { STATUS_PILL, displayStatusOf, priorityLabel } from '../utils/taskStatus';
import { IconExternalLink, IconChecklist, IconTrash, IconFolder, IconSearch, IconClock, IconX } from '../components/icons';
import { businessDayNow } from '../utils/businessDay';
import { STATUS_TABS, statusCounts, matchesTab, isLateTask, deadlineCell } from '../utils/myTasksView';
import '../styles/my-tasks.css';
import NewTaskModal from '../components/employee/NewTaskModal';
import MoveTasksDialog from '../components/MoveTasksDialog';
import { htmlToText } from '../utils/sanitizeHtml';
import { notifySuccess, notifyError } from '../utils/toast';
import useAuthStore from '../store/authStore';

const SORT_OPTIONS = [
  { value: 'recent', label: 'Plus récentes' },
  { value: 'oldest', label: 'Plus anciennes' },
  { value: 'deadline_asc', label: 'Échéance proche' },
  { value: 'deadline_desc', label: 'Échéance lointaine' },
];

const PRIORITY_OPTIONS = [
  { value: 'URGENT', label: 'Urgent' },
  { value: 'HAUTE', label: 'Haute' },
  { value: 'NORMALE', label: 'Normale' },
  { value: 'FAIBLE', label: 'Faible' },
];

const DEADLINE_OPTIONS = [
  { value: '', label: 'Toutes les échéances' },
  { value: 'today', label: "Aujourd'hui" },
  { value: 'week', label: 'Les 7 prochains jours' },
  { value: 'month', label: 'Ce mois-ci' },
  { value: 'past', label: 'Échéance passée' },
];

const PRIORITY_TONE = { URGENT: 'urgent', HAUTE: 'haute', NORMALE: 'normale', FAIBLE: 'faible' };

function shortPath(task) {
  const parts = [task.space_name, task.folder_name, task.list_name].filter(Boolean);
  return (parts.length > 2 ? parts.slice(-2) : parts).join(' › ');
}

function byDate(field, direction) {
  return (a, b) => {
    const va = a[field] ? new Date(a[field]).getTime() : null;
    const vb = b[field] ? new Date(b[field]).getTime() : null;
    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    return direction === 'asc' ? va - vb : vb - va;
  };
}

function sortTasks(list, sort) {
  const rows = [...list];
  if (sort === 'oldest') return rows.sort(byDate('created_at', 'asc'));
  if (sort === 'deadline_asc') return rows.sort(byDate('deadline', 'asc'));
  if (sort === 'deadline_desc') return rows.sort(byDate('deadline', 'desc'));
  return rows.sort(byDate('created_at', 'desc'));
}

function matchesDeadlineRange(task, range) {
  if (!range) return true;

  const deadline = task?.deadline;
  if (!deadline) return false;

  if (range === 'late') return isLateTask(task, businessDayNow());

  const date = new Date(deadline);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dateOnly = new Date(date.getFullYear(), date.getMonth(), date.getDate());

  if (range === 'today') return dateOnly.getTime() === startOfToday.getTime();
  if (range === 'past') return dateOnly.getTime() < startOfToday.getTime();
  if (range === 'week') {
    const weekEnd = new Date(startOfToday);
    weekEnd.setDate(weekEnd.getDate() + 7);
    return dateOnly >= startOfToday && dateOnly < weekEnd;
  }
  if (range === 'month') {
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  }
  return true;
}

function MyTasks() {
  const location = useLocation();
  const [tasks, setTasks] = useState([]);
  const [sort, setSort] = useState('recent');
  const [selectedIds, setSelectedIds] = useState([]);
  const [deleting, setDeleting] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const user = useAuthStore((state) => state.user);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ search: '', tab: 'all', priorities: [], deadlineRange: '' });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const todayYMD = businessDayNow();
  const [page, setPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  const [createOpen, setCreateOpen] = useState(false);

  async function loadTasks() {
    try {
      const data = await taskService.getTasks();
      const enriched = await Promise.all(
        data.map(async (task) => {
          const displayStatus = displayStatusOf(task);
          if (task.status === 'TERMINEE' || task.status === 'CONFIRMEE') {
            const history = await taskService.getTimelogHistory(task.id);
            const total = history.reduce((sum, s) => sum + (s.duration_seconds || 0), 0);
            return { ...task, totalDuration: total, displayStatus };
          }
          return { ...task, displayStatus };
        })
      );
      setTasks(enriched);
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de charger les tâches');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTasks();
    const onTasksChanged = () => loadTasks();
    window.addEventListener('tasks:changed', onTasksChanged);
    return () => window.removeEventListener('tasks:changed', onTasksChanged);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredTasks = useMemo(() => {
    const rows = tasks.filter((task) => {
      const search = filters.search.toLowerCase();
      const matchesSearch =
        !search ||
        task.title.toLowerCase().includes(search) ||
        htmlToText(task.description || '').toLowerCase().includes(search);
      const matchesStatus = matchesTab(task, filters.tab, todayYMD);
      const matchesPriority = filters.priorities.length === 0 || filters.priorities.includes(task.priority);
      const matchesDeadline = matchesDeadlineRange(task, filters.deadlineRange);
      return matchesSearch && matchesStatus && matchesPriority && matchesDeadline;
    });
    return sortTasks(rows, sort);
  }, [tasks, filters, sort, todayYMD]);

  const counts = useMemo(() => statusCounts(tasks, todayYMD), [tasks, todayYMD]);
  const visibleTabs = STATUS_TABS.filter((tab) => tab.value === 'all' || counts[tab.value] > 0 || filters.tab === tab.value);
  const advancedCount = filters.priorities.length + (filters.deadlineRange ? 1 : 0);

  function updateFilters(patch) {
    setFilters((cur) => ({ ...cur, ...patch }));
  }

  function togglePriority(value) {
    setFilters((cur) => ({
      ...cur,
      priorities: cur.priorities.includes(value) ? cur.priorities.filter((v) => v !== value) : [...cur.priorities, value],
    }));
  }

  function clearAdvanced() {
    updateFilters({ priorities: [], deadlineRange: '' });
  }

  useEffect(() => {
    setPage(1);
  }, [filters, sort]);

  const paginatedTasks = filteredTasks.slice((page - 1) * itemsPerPage, page * itemsPerPage);

  const isMine = (task) => Boolean(user?.id && task.created_by === user.id);

  const selectedInView = filteredTasks.filter((t) => selectedIds.includes(t.id));
  const allSelected = filteredTasks.length > 0 && selectedInView.length === filteredTasks.length;
  const canDeleteSelection = selectedInView.length > 0 && selectedInView.every(isMine);

  function toggleSelected(taskId) {
    setSelectedIds((cur) => (cur.includes(taskId) ? cur.filter((id) => id !== taskId) : [...cur, taskId]));
  }

  function toggleSelectAll() {
    setSelectedIds(allSelected ? [] : filteredTasks.map((t) => t.id));
  }

  async function deleteSelected() {
    if (!canDeleteSelection || deleting) return;
    const count = selectedInView.length;
    const message =
      `Supprimer ${count} tâche${count > 1 ? 's' : ''} que vous avez créée${count > 1 ? 's' : ''} ?\n\n` +
      'Cette action est définitive et supprime aussi leurs commentaires, chronos et pièces jointes.';
    if (!window.confirm(message)) return;

    setDeleting(true);
    try {
      for (const task of selectedInView) {
        await taskService.deleteTask(task.id);
      }
      setSelectedIds([]);
      await loadTasks();
      notifySuccess(`${count} tâche${count > 1 ? 's supprimées' : ' supprimée'}`);
    } catch (err) {
      await loadTasks();
      notifyError(err.response?.data?.error || 'Suppression impossible');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <EmployeeLayout
      title="Mes tâches"
      breadcrumb={[{ label: 'Accueil', to: '/dashboard' }, { label: 'Mes tâches' }]}
      subtitle="Retrouvez et filtrez l'ensemble de vos tâches assignées"
      skeleton={loading ? 'list' : null}
    >
      <div className="mtk-head">
        <p className="mtk-summary">
          {counts.all} tâche{counts.all > 1 ? 's' : ''}
          {counts.late > 0 && (
            <>
              {' · '}
              <span className="mtk-late-text">{counts.late} en retard</span>
            </>
          )}
        </p>
        <button type="button" className="btn-primary" onClick={() => setCreateOpen(true)}>
          <IconChecklist /> Créer une tâche
        </button>
      </div>

      <div className="mtk-tabs" role="group" aria-label="Filtrer par statut">
        {visibleTabs.map((tab) => (
          <button
            key={tab.value}
            type="button"
            className={`mtk-tab${tab.value === 'late' ? ' mtk-tab--late' : ''}`}
            aria-pressed={filters.tab === tab.value}
            onClick={() => updateFilters({ tab: tab.value })}
          >
            {tab.value === 'late' && <IconClock />}
            {tab.label}
            <span className="mtk-tab-count">{counts[tab.value]}</span>
          </button>
        ))}
      </div>

      <div className="mtk-toolbar">
        <div className="filter-search mtk-search">
          <IconSearch />
          <input
            type="search"
            placeholder="Rechercher une tâche…"
            value={filters.search}
            onChange={(e) => updateFilters({ search: e.target.value })}
            aria-label="Rechercher une tâche"
          />
        </div>
        <button
          type="button"
          className={`btn-outline mtk-filter-btn${filtersOpen ? ' mtk-filter-btn--open' : ''}`}
          aria-expanded={filtersOpen}
          aria-controls="mtk-filter-panel"
          onClick={() => setFiltersOpen((v) => !v)}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M3 5h18M6 12h12M10 19h4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          Filtres
          {advancedCount > 0 && <span className="mtk-tab-count">{advancedCount}</span>}
        </button>
        <label className="mtk-sort">
          <span>Trier :</span>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Trier les tâches">
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {filtersOpen && (
        <div id="mtk-filter-panel" className="mtk-filter-panel">
          <div className="mtk-filter-field">
            <span className="mtk-filter-label">Priorité</span>
            <div className="mtk-filter-options">
              {PRIORITY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`mtk-prio mtk-prio--${PRIORITY_TONE[opt.value]}`}
                  aria-pressed={filters.priorities.includes(opt.value)}
                  onClick={() => togglePriority(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <label className="mtk-filter-field">
            <span className="mtk-filter-label">Échéance</span>
            <select value={filters.deadlineRange} onChange={(e) => updateFilters({ deadlineRange: e.target.value })}>
              {DEADLINE_OPTIONS.map((opt) => (
                <option key={opt.value || 'all'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {advancedCount > 0 && (
        <div className="mtk-chips" aria-label="Filtres actifs">
          {filters.priorities.length > 0 && (
            <span className="mtk-chip">
              Priorité : {filters.priorities.map(priorityLabel).join(', ')}
              <button type="button" aria-label="Retirer le filtre priorité" onClick={() => updateFilters({ priorities: [] })}>
                <IconX />
              </button>
            </span>
          )}
          {filters.deadlineRange && (
            <span className="mtk-chip">
              Échéance : {DEADLINE_OPTIONS.find((o) => o.value === filters.deadlineRange)?.label}
              <button type="button" aria-label="Retirer le filtre échéance" onClick={() => updateFilters({ deadlineRange: '' })}>
                <IconX />
              </button>
            </span>
          )}
          <button type="button" className="mtk-chips-clear" onClick={clearAdvanced}>
            Tout effacer
          </button>
        </div>
      )}

      {selectedInView.length > 0 && (
        <div className="mtk-bulk" role="region" aria-label="Actions sur la sélection">
          <strong>
            {selectedInView.length} tâche{selectedInView.length > 1 ? 's' : ''} sélectionnée{selectedInView.length > 1 ? 's' : ''}
          </strong>
          <button type="button" className="btn-outline" onClick={() => setMoveOpen(true)}>
            <IconFolder /> Déplacer vers un projet…
          </button>
          {canDeleteSelection && (
            <button type="button" className="btn-danger" onClick={deleteSelected} disabled={deleting}>
              <IconTrash /> {deleting ? 'Suppression…' : 'Supprimer'}
            </button>
          )}
          <button type="button" className="mtk-bulk-cancel" onClick={() => setSelectedIds([])}>
            Annuler
          </button>
        </div>
      )}

      <div className="side-card mtk-card">
        {filteredTasks.length === 0 && <div className="empty-state">Aucune tâche ne correspond à ces filtres.</div>}
        {filteredTasks.length > 0 && (
          <div className="task-table-wrap">
            <table className="task-table mtk-table">
              <thead>
                <tr>
                  <th className="mt-select-col">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      aria-label="Sélectionner toutes les tâches affichées"
                      title="Sélectionner toutes les tâches affichées"
                    />
                  </th>
                  <th>Tâche</th>
                  <th>Échéance</th>
                  <th>Statut</th>
                  <th>Priorité</th>
                  <th>Temps passé</th>
                  <th>
                    <span className="mtk-sr-only">Ouvrir</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {paginatedTasks.map((task) => {
                  const dl = deadlineCell(task, todayYMD);
                  const path = shortPath(task);
                  return (
                    <tr key={task.id} className={selectedIds.includes(task.id) ? 'mt-row--selected' : undefined}>
                      <td className="mt-select-col">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(task.id)}
                          onChange={() => toggleSelected(task.id)}
                          aria-label={`Sélectionner « ${task.title} »`}
                        />
                      </td>
                      <td className="mtk-cell-task">
                        <span className="mt-title-cell">
                          {isMine(task) && (
                            <span className="mt-mine-dot" title="Tâche que vous avez créée" aria-label="Tâche que vous avez créée" />
                          )}
                          <Link to={`/tasks/${task.id}`} state={{ backgroundLocation: location }} className="task-table-title">
                            {task.title}
                          </Link>
                        </span>
                        {path && <span className="mtk-path">{path}</span>}
                      </td>
                      <td data-label="Échéance">
                        <span className={`mtk-deadline mtk-deadline--${dl.tone}`}>{dl.text}</span>
                      </td>
                      <td data-label="Statut">
                        <span className={`pill ${STATUS_PILL[task.displayStatus]?.className || ''}`}>
                          {STATUS_PILL[task.displayStatus]?.label || task.displayStatus}
                        </span>
                      </td>
                      <td data-label="Priorité">
                        <span className={`mtk-prio mtk-prio--${PRIORITY_TONE[task.priority] || 'normale'}`}>
                          {priorityLabel(task.priority)}
                        </span>
                      </td>
                      <td data-label="Temps passé">
                        {task.totalDuration != null ? formatDurationShort(task.totalDuration) : <span className="mtk-dim">—</span>}
                      </td>
                      <td className="mtk-cell-open">
                        <Link
                          to={`/tasks/${task.id}`}
                          state={{ backgroundLocation: location }}
                          className="icon-link-btn"
                          aria-label={`Ouvrir la tâche « ${task.title} »`}
                        >
                          <IconExternalLink />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {filteredTasks.length > 0 && (
        <Pagination
          page={page}
          totalItems={filteredTasks.length}
          itemsPerPage={itemsPerPage}
          onPageChange={setPage}
          onItemsPerPageChange={setItemsPerPage}
        />
      )}

      <NewTaskModal open={createOpen} onClose={() => setCreateOpen(false)} onCreated={loadTasks} />
      {moveOpen && (
        <MoveTasksDialog
          taskIds={selectedInView.map((t) => t.id)}
          onClose={() => setMoveOpen(false)}
          onMoved={() => {
            setMoveOpen(false);
            setSelectedIds([]);
          }}
        />
      )}
    </EmployeeLayout>
  );
}

export default MyTasks;
