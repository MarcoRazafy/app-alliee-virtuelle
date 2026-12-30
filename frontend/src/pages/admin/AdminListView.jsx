import { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import HierarchyTree from '../../components/admin/HierarchyTree';
import ClientReport from '../../components/admin/ClientReport';
import * as taskService from '../../services/taskService';
import * as hierarchyService from '../../services/hierarchyService';
import { notifySuccess, notifyError } from '../../utils/toast';
import MoveTasksDialog from '../../components/MoveTasksDialog';
import useStickyPanelTop from '../../hooks/useStickyPanelTop';
import {
  IconAlert,
  IconArrowLeft,
  IconArrowRight,
  IconChecklist,
  IconChevronDown,
  IconExternalLink,
  IconFolder,
  IconPlus,
  IconTrash,
} from '../../components/icons';
import { STATUS_ORDER, confirmedPercent, defaultSpaceId, spaceOverview, statusSegments } from '../../utils/projectOverview';
import { deadlineCell, isLateTask } from '../../utils/myTasksView';
import { businessDayNow } from '../../utils/businessDay';
import '../../styles/admin.css';

const STATUS_GROUPS = [
  { key: 'DECLAREE', label: 'Non validée', pill: 'declared' },
  { key: 'VALIDEE', label: 'À faire', pill: 'todo' },
  { key: 'EN_COURS', label: 'En cours', pill: 'progress' },
  { key: 'TERMINEE', label: 'À valider', pill: 'done' },
  { key: 'CONFIRMEE', label: 'Terminée', pill: 'confirmed' },
];

const PRIORITY_CLS = { URGENT: 'urgent', HAUTE: 'haute', NORMALE: 'normale', FAIBLE: 'faible' };

/** Barre empilée des statuts (couleur + motif pour « À valider », détail au survol et pour les lecteurs d'écran). */
function StatusBar({ counts, label }) {
  const segments = statusSegments(counts);
  const summary = STATUS_ORDER.map((s) => `${Number(counts?.[s.key] || 0)} ${s.label.toLowerCase()}`).join(', ');
  return (
    <div className="lists-sbar" role="img" aria-label={`${label} : ${summary}`}>
      {segments.map((seg, index) => (
        <span
          key={seg.key}
          className={`lists-sbar-seg lists-sbar-seg--${seg.tone}`}
          style={{ width: `${seg.percent}%`, animationDelay: `${index * 60}ms` }}
          title={`${seg.label} : ${seg.count}`}
        />
      ))}
    </div>
  );
}

function StatusLegend() {
  return (
    <div className="lists-legend" aria-hidden="true">
      {STATUS_ORDER.map((s) => (
        <span key={s.key}>
          <i className={`lists-sbar-seg--${s.tone}`} />
          {s.label}
        </span>
      ))}
    </div>
  );
}

function SpaceOverview({ space, onOpenList }) {
  const { lists, totals, folderCount } = useMemo(() => spaceOverview(space), [space]);
  return (
    <div className="lists-overview">
      <div className="lists-content-header">
        <div>
          <span className="lists-content-eyebrow">{space.name}</span>
          <h2 className="lists-content-title">Vue d’ensemble</h2>
        </div>
      </div>

      {lists.length === 0 ? (
        <div className="lists-empty lists-empty--inline">
          <span className="lists-empty-icon">
            <IconFolder />
          </span>
          <h3>{folderCount === 0 ? 'Cet espace est vide' : 'Aucune liste dans cet espace'}</h3>
          <p>
            {folderCount === 0
              ? 'Ajoutez un projet depuis le menu ⋮ de l’espace, puis une liste pour y ranger des tâches.'
              : 'Ajoutez une liste depuis le menu ⋮ d’un projet pour y ranger des tâches.'}
          </p>
        </div>
      ) : (
        <>
          <div className="lists-kpis">
            <div className="lists-kpi">
              <span>Listes</span>
              <strong>{totals.lists}</strong>
            </div>
            <div className="lists-kpi">
              <span>Tâches</span>
              <strong>{totals.tasks}</strong>
            </div>
            <div className="lists-kpi lists-kpi--warn">
              <span>Non validées</span>
              <strong>{totals.declared}</strong>
            </div>
            <div className={`lists-kpi${totals.late > 0 ? ' lists-kpi--late' : ''}`}>
              <span>En retard</span>
              <strong>{totals.late}</strong>
            </div>
          </div>

          <div className="lists-ov">
            <div className="lists-ov-head">
              <h3>Avancement par liste</h3>
              <StatusLegend />
            </div>
            <ul className="lists-ov-list">
              {lists.map((list) => (
                <li key={list.id}>
                  <button type="button" className="lists-ov-row" onClick={() => onOpenList(list)}>
                    <span className="lists-ov-name">
                      <strong>{list.name}</strong>
                      <small>{list.folderName}</small>
                    </span>
                    <span className="lists-ov-bar">
                      <StatusBar counts={list.status_counts} label={list.name} />
                    </span>
                    <span className="lists-ov-count">
                      {list.task_count} tâche{list.task_count > 1 ? 's' : ''}
                    </span>
                    <span className="lists-ov-late">
                      {list.late_count > 0 ? (
                        <span className="lists-late">{list.late_count} en retard</span>
                      ) : (
                        <span className="lists-ok">À jour</span>
                      )}
                    </span>
                    <span className="lists-ov-go" aria-hidden="true">
                      <IconArrowRight />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}

function AdminListView() {
  const navigate = useNavigate();
  const location = useLocation();
  const [selectedListId, setSelectedListId] = useState(null);
  const [selectedList, setSelectedList] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [treeRefreshKey, setTreeRefreshKey] = useState(0);
  // Logo changé depuis le rapport : seule l'arborescence (photo du client) est rechargée.
  const [treeLogoKey, setTreeLogoKey] = useState(0);
  const [deletingProject, setDeletingProject] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [moveOpen, setMoveOpen] = useState(false);
  const [tree, setTree] = useState([]);
  const [selectedSpaceId, setSelectedSpaceId] = useState(null);
  // Espace clients : client (dossier) dont on affiche le rapport « État des projets ».
  const [selectedClient, setSelectedClient] = useState(null);
  const [collapsedGroups, setCollapsedGroups] = useState(() => new Set(['CONFIRMEE']));
  const today = businessDayNow();

  const selectedSpace = tree.find((space) => space.id === selectedSpaceId) || null;
  const listSpace = selectedList ? tree.find((space) => space.id === selectedList.spaceId) : null;
  const listFolder = listSpace?.folders.find((folder) => folder.id === selectedList?.folderId) || null;
  const listCounts = useMemo(
    () => Object.fromEntries(STATUS_ORDER.map((s) => [s.key, tasks.filter((t) => t.status === s.key).length])),
    [tasks]
  );
  const lateCount = useMemo(() => tasks.filter((task) => isLateTask(task, today)).length, [tasks, today]);

  function handleTreeLoaded(data) {
    setTree(data);
    setSelectedSpaceId((current) => (current && data.some((space) => space.id === current) ? current : defaultSpaceId(data)));
  }

  function toggleGroupOpen(key) {
    setCollapsedGroups((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const selectedTasks = tasks.filter((task) => selectedIds.includes(task.id));

  function toggleSelected(taskId) {
    setSelectedIds((current) => (current.includes(taskId) ? current.filter((id) => id !== taskId) : [...current, taskId]));
  }

  function toggleGroup(groupTasks, allChecked) {
    const ids = groupTasks.map((task) => task.id);
    setSelectedIds((current) => (allChecked ? current.filter((id) => !ids.includes(id)) : [...new Set([...current, ...ids])]));
  }

  function loadTasks(listId) {
    taskService
      .getTasks({ list_id: listId, active_only: true })
      .then(setTasks)
      .catch((err) => notifyError(err.response?.data?.error || 'Impossible de charger les tâches'));
  }

  // Sur tablette et mobile, l'arbre et le contenu sont empilés (voir admin.css, 980 px) :
  // après un choix dans l'arbre, on amène le contenu à l'écran.
  const contentRef = useRef(null);
  const treePanelRef = useRef(null);
  useStickyPanelTop(treePanelRef);
  function revealContent() {
    if (!window.matchMedia('(max-width: 980px)').matches) return;
    requestAnimationFrame(() => {
      contentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function handleSelectList(listId, list) {
    if (list?.spaceId) setSelectedSpaceId(list.spaceId);
    const space = tree.find((s) => s.id === list?.spaceId);
    setSelectedClient(space?.is_client_space && list?.folderId ? { id: list.folderId, spaceId: space.id } : null);
    setSelectedIds([]);
    setSelectedListId(listId);
    setSelectedList(list);
    loadTasks(listId);
    revealContent();
  }

  useEffect(() => {
    const pre = location.state?.selectList;
    if (pre?.id) handleSelectList(pre.id, pre);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  useEffect(() => {
    function onTasksChanged() {
      setTreeRefreshKey((k) => k + 1);
      if (selectedListId) loadTasks(selectedListId);
    }
    window.addEventListener('tasks:changed', onTasksChanged);
    return () => window.removeEventListener('tasks:changed', onTasksChanged);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedListId]);

  function goToCreateTask(list) {
    if (!list) return;
    navigate('/admin/create-task', {
      state: {
        backgroundLocation: location,
        prefill: {
          placement: { spaceId: list.spaceId, folderId: list.folderId, listId: list.id },
        },
      },
    });
  }

  function clearHierarchySelection() {
    setSelectedIds([]);
    setSelectedListId(null);
    setSelectedList(null);
    setTasks([]);
  }

  async function handleDeleteProject() {
    if (!selectedList || deletingProject) return;
    const confirmed = window.confirm(
      `Supprimer le projet « ${selectedList.name} » ?\n\nIl disparaîtra de l’arborescence, mais ses tâches et ses fichiers resteront conservés dans l’historique.`
    );
    if (!confirmed) return;

    setDeletingProject(true);
    try {
      await hierarchyService.deleteList(selectedList.id);
      notifySuccess('Projet supprimé');
      clearHierarchySelection();
      setTreeRefreshKey((value) => value + 1);
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de supprimer le projet');
    } finally {
      setDeletingProject(false);
    }
  }

  function handleSelectSpace(space) {
    clearHierarchySelection();
    setSelectedClient(null);
    setSelectedSpaceId(space.id);
    revealContent();
  }

  function handleSelectClient(folder, space) {
    clearHierarchySelection();
    setSelectedSpaceId(space.id);
    setSelectedClient({ id: folder.id, spaceId: space.id });
    revealContent();
  }

  // Tableau de bord d'un seul projet du client (projet, ou liste sans projet).
  function openProjectDashboard(clientId, spaceId, project) {
    clearHierarchySelection();
    setSelectedSpaceId(spaceId);
    setSelectedClient({ id: clientId, spaceId, project: { id: project.id, name: project.name } });
    revealContent();
  }

  return (
    <div className={`lists-shell${selectedList ? ' lists-shell--detail' : ''}`}>
      <aside className="lists-panel lists-panel--tree" ref={treePanelRef}>
        <HierarchyTree
          onSelectList={handleSelectList}
          onAddTask={(listId, list) => goToCreateTask(list)}
          onHierarchyDeleted={() => {
            clearHierarchySelection();
            setSelectedClient(null);
          }}
          selectedListId={selectedListId}
          selectedSpaceId={selectedSpaceId}
          onSelectSpace={handleSelectSpace}
          onTreeLoaded={handleTreeLoaded}
          onSelectClient={handleSelectClient}
          selectedClientId={selectedClient?.id || null}
          onSelectClientProject={(project, folder, space) => openProjectDashboard(folder.id, space.id, project)}
          selectedClientProjectId={selectedClient?.project?.id || null}
          refreshKey={treeRefreshKey}
          logoRefreshKey={treeLogoKey}
          onClientLogoChanged={() => setTreeRefreshKey((k) => k + 1)}
        />
      </aside>

      <section className="lists-panel lists-panel--content" ref={contentRef}>
        {!selectedList && selectedClient && (
          <ClientReport
            key={`${selectedClient.id}:${selectedClient.project?.id || ''}`}
            folderId={selectedClient.id}
            projectId={selectedClient.project?.id || null}
            refreshKey={treeRefreshKey}
            onOpenDashboard={(project) => openProjectDashboard(selectedClient.id, selectedClient.spaceId, project)}
            onBack={() => setSelectedClient({ id: selectedClient.id, spaceId: selectedClient.spaceId })}
            onBrandingSaved={() => setTreeLogoKey((k) => k + 1)}
            onOpenProject={(project) => {
              // Un projet ouvre sa première liste ; une liste sans projet s'ouvre directement.
              const listId = project.list_ids?.[0];
              if (!listId) return;
              const folder = tree
                .find((s) => s.id === selectedClient.spaceId)
                ?.folders.find((f) => f.id === selectedClient.id);
              const list = folder?.lists.find((l) => l.id === listId) || { id: listId, name: project.name };
              handleSelectList(listId, { ...list, spaceId: selectedClient.spaceId, folderId: selectedClient.id });
            }}
          />
        )}
        {!selectedList && !selectedClient && selectedSpace && (
          <SpaceOverview
            space={selectedSpace}
            onOpenList={(list) => handleSelectList(list.id, list)}
          />
        )}
        {!selectedList && !selectedSpace && (
          <div className="lists-empty">
            <span className="lists-empty-icon">
              <IconChecklist />
            </span>
            <h3>Aucun espace pour le moment</h3>
            <p>Créez un espace avec « + Nouvel espace », puis un projet et une liste pour y ranger des tâches.</p>
          </div>
        )}
        {selectedList && (
          <>
            <div className="lists-content-header">
              <div>
                <button type="button" className="lists-back" onClick={clearHierarchySelection}>
                  <IconArrowLeft />{' '}
                  {selectedClient && listFolder
                    ? `État des projets de ${listFolder.name}`
                    : listSpace
                      ? `Vue d’ensemble de ${listSpace.name}`
                      : 'Vue d’ensemble'}
                </button>
                <nav className="lists-crumb" aria-label="Emplacement">
                  {listSpace && (
                    <button type="button" onClick={() => handleSelectSpace(listSpace)}>
                      {listSpace.name}
                    </button>
                  )}
                  {listFolder &&
                    (selectedClient ? (
                      <button type="button" onClick={clearHierarchySelection}>
                        {listFolder.name}
                      </button>
                    ) : (
                      <span>{listFolder.name}</span>
                    ))}
                  {(() => {
                    const project = listFolder?.projects?.find((p) => p.id === selectedList.project_id);
                    if (!project) return null;
                    return selectedClient ? (
                      <button type="button" onClick={() => openProjectDashboard(selectedClient.id, selectedClient.spaceId, project)}>
                        {project.name}
                      </button>
                    ) : (
                      <span>{project.name}</span>
                    );
                  })()}
                </nav>
                <h2 className="lists-content-title">{selectedList.name}</h2>
              </div>
              <div className="lists-content-actions">
                {selectedTasks.length > 0 && (
                  <div className="mt-bulk-bar">
                    <span>
                      {selectedTasks.length} sélectionnée{selectedTasks.length > 1 ? 's' : ''}
                    </span>
                    <button type="button" className="mt-bulk-clear" onClick={() => setSelectedIds([])}>
                      Annuler
                    </button>
                    <button type="button" className="btn-outline mt-bulk-move" onClick={() => setMoveOpen(true)}>
                      <IconFolder /> Déplacer vers un projet…
                    </button>
                  </div>
                )}
                <button type="button" className="btn btn-primary lists-add-task" onClick={() => goToCreateTask(selectedList)}>
                  <IconPlus /> Ajouter une tâche
                </button>
                <button
                  type="button"
                  className="lists-delete-project-btn"
                  onClick={handleDeleteProject}
                  disabled={deletingProject}
                >
                  <IconTrash />
                  {deletingProject ? 'Suppression…' : 'Supprimer le projet'}
                </button>
              </div>
            </div>

            <div className="lists-summary">
              <div className="lists-summary-line">
                <span>
                  <strong>{tasks.length}</strong> tâche{tasks.length > 1 ? 's' : ''} · {confirmedPercent(listCounts)} % terminées
                </span>
                {lateCount > 0 && (
                  <span className="lists-late">
                    <IconAlert /> {lateCount} en retard
                  </span>
                )}
              </div>
              <StatusBar counts={listCounts} label={selectedList.name} />
              <StatusLegend />
            </div>

            {tasks.length === 0 && (
              <p className="lists-group-empty">Aucune tâche dans cette liste. Utilisez « Ajouter une tâche » pour commencer.</p>
            )}

            {STATUS_GROUPS.map((group) => {
              const groupTasks = tasks.filter((t) => t.status === group.key);
              if (groupTasks.length === 0) return null;
              const groupChecked = groupTasks.every((t) => selectedIds.includes(t.id));
              const open = !collapsedGroups.has(group.key);
              return (
                <div key={group.key} className="lists-group">
                  <div className="lists-group-header">
                    <button
                      type="button"
                      className={`lists-group-toggle${open ? ' lists-group-toggle--open' : ''}`}
                      onClick={() => toggleGroupOpen(group.key)}
                      aria-expanded={open}
                      aria-controls={`lists-group-${group.key}`}
                    >
                      <IconChevronDown />
                      <span className={`pill pill--${group.pill}`}>{group.label}</span>
                      <span className="lists-group-count">{groupTasks.length}</span>
                    </button>
                    {group.key === 'CONFIRMEE' && (
                      <span className="lists-auto-hide-hint">Masquées automatiquement après 5 jours</span>
                    )}
                  </div>

                  {open && (
                    <div className="task-table-wrap" id={`lists-group-${group.key}`}>
                      <table className="task-table">
                        <thead>
                          <tr>
                            <th className="mt-select-col">
                              <input
                                type="checkbox"
                                checked={groupChecked}
                                onChange={() => toggleGroup(groupTasks, groupChecked)}
                                aria-label={`Sélectionner toutes les tâches « ${group.label} »`}
                              />
                            </th>
                            <th>Tâche</th>
                            <th>Assigné à</th>
                            <th>Échéance</th>
                            <th>Priorité</th>
                            <th aria-label="Ouvrir" />
                          </tr>
                        </thead>
                        <tbody>
                          {groupTasks.map((task) => (
                            <tr
                              key={task.id}
                              className={selectedIds.includes(task.id) ? 'mt-row--selected' : undefined}
                              onClick={() => navigate(`/tasks/${task.id}`, { state: { backgroundLocation: location } })}
                              style={{ cursor: 'pointer' }}
                            >
                              <td className="mt-select-col" onClick={(event) => event.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  checked={selectedIds.includes(task.id)}
                                  onChange={() => toggleSelected(task.id)}
                                  aria-label={`Sélectionner « ${task.title} »`}
                                />
                              </td>
                              <td>
                                <Link
                                  to={`/tasks/${task.id}`}
                                  state={{ backgroundLocation: location }}
                                  className="task-table-title"
                                >
                                  {task.title}
                                </Link>
                              </td>
                              <td>{task.assigned_to_name || '—'}</td>
                              <td>
                                {(() => {
                                  const due = deadlineCell(task, today);
                                  return <span className={`lists-due lists-due--${due.tone}`}>{due.text}</span>;
                                })()}
                              </td>
                              <td>
                                <span className="lists-priority">
                                  <span
                                    className={`priority-dot priority-dot--${PRIORITY_CLS[task.priority] || 'normale'}`}
                                  />
                                  {task.priority}
                                </span>
                              </td>
                              <td>
                                <Link
                                  to={`/tasks/${task.id}`}
                                  state={{ backgroundLocation: location }}
                                  className="icon-link-btn"
                                  title="Ouvrir la tâche"
                                >
                                  <IconExternalLink />
                                </Link>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}
      </section>

      {moveOpen && (
        <MoveTasksDialog
          taskIds={selectedTasks.map((task) => task.id)}
          excludeListId={selectedListId}
          onClose={() => setMoveOpen(false)}
          onMoved={() => {
            setMoveOpen(false);
            setSelectedIds([]);
          }}
        />
      )}
    </div>
  );
}

export default AdminListView;
