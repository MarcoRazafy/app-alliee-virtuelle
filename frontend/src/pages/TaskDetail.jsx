import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom';
import * as taskService from '../services/taskService';
import * as userService from '../services/userService';
import * as avatarService from '../services/avatarService';
import * as externalUserService from '../services/externalUserService';
import AttachmentUpload from '../components/AttachmentUpload';
import TaskLinks from '../components/TaskLinks';
import TaskNote from '../components/TaskNote';
import CommentSection from '../components/CommentSection';
import EmployeeLayout from '../components/employee/EmployeeLayout';
import AdminLayout from '../components/admin/AdminLayout';
import { formatClock, formatDurationShort, formatDateTime, formatDate } from '../utils/formatters';
import { STATUS_PILL, isWorkable, priorityPillClass } from '../utils/taskStatus';
import RedoNotice from '../components/RedoNotice';
import { notifySuccess, notifyError } from '../utils/toast';
import useAuthStore from '../store/authStore';
import {
  IconPlay,
  IconStop,
  IconCheckCircle,
  IconArrowLeft,
  IconTrash,
  IconPencil,
  IconRestore,
  IconUser,
  IconChat,
  IconClock,
  IconCalendarWeek,
  IconAlert,
  IconX,
  IconPaperclip,
  IconFolder,
} from '../components/icons';
import { sanitizeHtml, linkifyHtml } from '../utils/sanitizeHtml';
import { createPortal } from 'react-dom';
import RichTextEditor from '../components/RichTextEditor';
import StatusDropdown from '../components/StatusDropdown';
import FinishTaskDialog from '../components/FinishTaskDialog';
import AssigneePicker from '../components/AssigneePicker';
import ProjectPicker from '../components/ProjectPicker';
import { useProjectLists } from '../components/MoveTasksDialog';
import '../styles/task-detail.css';
import { toDatetimeLocal, datetimeLocalToIso } from '../utils/datetimeLocal';

const EDIT_PRIORITIES = ['FAIBLE', 'NORMALE', 'HAUTE', 'URGENT'];

function assigneeInitials(name) {
  return String(name || '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');
}

function AssigneeAvatar({ user }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let obj;
    if (user.has_avatar) {
      avatarService
        .getUserAvatarBlob(user.id)
        .then((blob) => {
          obj = URL.createObjectURL(blob);
          setUrl(obj);
        })
        .catch(() => setUrl(null));
    } else {
      setUrl(null);
    }
    return () => {
      if (obj) URL.revokeObjectURL(obj);
    };
  }, [user.id, user.has_avatar]);

  return url ? (
    <img src={url} alt="" className="tk-assignee-avatar" />
  ) : (
    <span className="tk-assignee-avatar tk-assignee-avatar--initials">{assigneeInitials(user.full_name) || '?'}</span>
  );
}

function PropRow({ icon, label, children, full = false }) {
  return (
    <div className={`tk-prop${full ? ' tk-prop--full' : ''}`}>
      <span className="tk-prop-label">
        {icon}
        {label}
      </span>
      {full ? (
        <div className="tk-prop-value tk-prop-value--block">{children}</div>
      ) : (
        <span className="tk-prop-value">{children}</span>
      )}
    </div>
  );
}

function TaskDetail({ taskId, isModal = false, onClose }) {
  const params = useParams();
  const id = taskId || params.id;
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const user = useAuthStore((state) => state.user);
  const isAdmin = user?.role === 'ADMIN';
  const Layout = isAdmin ? AdminLayout : EmployeeLayout;

  const [task, setTask] = useState(null);
  const [history, setHistory] = useState([]);
  const [activeSession, setActiveSession] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const [notFound, setNotFound] = useState(false);
  const [breadcrumbData, setBreadcrumbData] = useState(null);
  const [manualTime, setManualTime] = useState({ start: '', end: '' });
  const [addingManualTime, setAddingManualTime] = useState(false);
  const addingManualTimeRef = useRef(false);
  const [editingSession, setEditingSession] = useState(null);
  const [employees, setEmployees] = useState([]);
  // Choix fait dans la liste « Ajouter / transférer à… » : { kind: 'employee' | 'external', id, full_name }.
  const [pick, setPick] = useState(null);
  const [externals, setExternals] = useState([]);
  const [editingTitle, setEditingTitle] = useState(false);

  const [titleDraft, setTitleDraft] = useState('');
  const [editingDesc, setEditingDesc] = useState(false);
  const [descDraft, setDescDraft] = useState('');
  const [showAssignManage, setShowAssignManage] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);
  // Petite fenêtre « À valider ou Terminée » ouverte par le bouton ✓.
  const [finishing, setFinishing] = useState(false);
  const [editingDeadline, setEditingDeadline] = useState(false);
  const [editingStart, setEditingStart] = useState(false);
  const [moving, setMoving] = useState(false);
  const projects = useProjectLists(Boolean(user));

  const loadData = useCallback(async () => {
    try {
      const [taskData, historyData, detailData] = await Promise.all([
        taskService.getTask(id),
        taskService.getTimelogHistory(id),
        taskService.getTaskDetail(id).catch(() => null),
      ]);
      setTask(taskData);
      setHistory(historyData);
      const running = historyData.find((session) => !session.end_time && session.employee_id === user?.id);
      setActiveSession(running || null);
      if (detailData) setBreadcrumbData(detailData.breadcrumb);
    } catch (err) {
      if (err.response?.status === 404) setNotFound(true);
      else notifyError(err.response?.data?.error || 'Impossible de charger la tâche');
    }
  }, [id, user?.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const poll = setInterval(() => {
      if (!editingTitle && !editingDesc) loadData();
    }, 5000);
    return () => clearInterval(poll);
  }, [loadData, editingTitle, editingDesc]);

  useEffect(() => {
    if (notFound && !isModal) {
      notifyError('Tâche introuvable');
      const timeout = setTimeout(() => navigate(isAdmin ? '/admin/validate' : '/tasks'), 2000);
      return () => clearTimeout(timeout);
    }
    return undefined;
  }, [notFound, navigate, isAdmin, isModal]);

  useEffect(() => {
    if (!activeSession) return undefined;
    const interval = setInterval(() => {
      const startedAt = new Date(activeSession.start_time).getTime();
      setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, [activeSession]);

  useEffect(() => {
    if (!isAdmin) return;
    userService
      .getAllUsers({ role: 'EMPLOYEE', status: 'ACTIF' })
      .then(setEmployees)
      .catch(() => setEmployees([]));
    externalUserService
      .listExternalUsers()
      .then(setExternals)
      .catch(() => setExternals([]));
  }, [isAdmin]);

  async function handleStart() {
    try {
      const result = await taskService.startTimelog(id);
      if (result.switchedFromTaskId) {
        notifySuccess(`Chrono précédent arrêté (${formatDurationShort(result.switchedFromDuration)}), nouveau chrono démarré`);
      } else {
        notifySuccess('Chrono démarré');
      }
      await loadData();
    } catch (err) {
      if (err.response?.status === 409) notifyError('Le chrono est déjà actif sur cette tâche');
      else notifyError(err.response?.data?.error || 'Impossible de démarrer le chrono');
    }
  }

  async function handleStop() {
    try {
      const result = await taskService.stopTimelog(id);
      notifySuccess(`Chrono arrêté - ${formatDurationShort(result.duration)} enregistrées`);
      await loadData();
    } catch (err) {
      notifyError(err.response?.data?.error || "Impossible d'arrêter le chrono");
    }
  }

  async function handleComplete(status) {
    try {
      await taskService.completeTask(id, status);
      notifySuccess(status === 'CONFIRMEE' ? 'Tâche terminée !' : 'Tâche envoyée « À valider » : l’admin va la vérifier');
      setFinishing(false);
      await loadData();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de terminer la tâche');
    }
  }

  function startEditSession(session) {
    setEditingSession({
      id: session.id,
      start: toDatetimeLocal(session.start_time),
      end: toDatetimeLocal(session.end_time),
    });
  }

  async function handleSaveSession(e) {
    e.preventDefault();
    if (!editingSession) return;
    try {
      await taskService.updateTimelogEntry(editingSession.id, {
        start_time: datetimeLocalToIso(editingSession.start),
        end_time: datetimeLocalToIso(editingSession.end),
      });
      setEditingSession(null);
      notifySuccess('Session corrigée');
      await loadData();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Correction impossible');
    }
  }

  async function handleDeleteSession(session) {
    if (!window.confirm('Supprimer cette session de chrono ?\n\nLe temps correspondant sera retiré du total.')) return;
    try {
      await taskService.deleteTimelogEntry(session.id);
      notifySuccess('Session supprimée');
      await loadData();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Suppression impossible');
    }
  }

  async function handleAddManualTime(event) {
    event.preventDefault();
    if (!manualTime.start || !manualTime.end || addingManualTimeRef.current) return;
    addingManualTimeRef.current = true;
    setAddingManualTime(true);
    try {
      await taskService.addManualTimelog(id, {
        start_time: datetimeLocalToIso(manualTime.start),
        end_time: datetimeLocalToIso(manualTime.end),
      });
      notifySuccess('Temps ajouté');
      setManualTime({ start: '', end: '' });
      await loadData();
    } catch (err) {
      notifyError(err.response?.data?.error || "Impossible d'ajouter le temps");
    } finally {
      addingManualTimeRef.current = false;
      setAddingManualTime(false);
    }
  }

  function handleRedoTask() {
    const today = new Date().toISOString().slice(0, 10);
    const deadline = task.deadline && String(task.deadline).slice(0, 10) >= today ? String(task.deadline).slice(0, 10) : '';
    navigate('/admin/create-task', {
      state: {
        backgroundLocation: location.state?.backgroundLocation || location,
        prefill: {
          title: task.title || '',
          description: task.description || '',
          priority: task.priority || 'NORMALE',
          assigned_to: task.assigned_to || '',
          deadline,
          list_id: breadcrumbData?.list?.id || '',
        },
      },
    });
  }

  async function handleDeleteTask() {
    const confirmMessage = `Supprimer la tâche « ${task?.title || ''} » ?\n\nCette action est définitive et supprime aussi ses sous-tâches, commentaires, chronos et pièces jointes.`;
    if (!window.confirm(confirmMessage)) return;
    try {
      await taskService.deleteTask(id);
      notifySuccess('Tâche supprimée');
      navigate('/admin/lists');
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de supprimer la tâche');
    }
  }

  async function handleReassign() {
    if (pick?.kind !== 'employee') return;
    try {
      await taskService.reassignTask(id, pick.id);
      notifySuccess('Tâche transférée');
      setPick(null);
      await loadData();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de transférer la tâche');
    }
  }

  async function handleAddAssignee() {
    if (!pick) return;
    try {
      if (pick.kind === 'external') {
        await externalUserService.addExternalToTask(id, pick.id);
        notifySuccess(`${pick.full_name} (externe) ajouté à la tâche`);
      } else {
        await taskService.addTaskAssignee(id, pick.id);
        notifySuccess('Personne ajoutée à la tâche');
      }
      setPick(null);
      await loadData();
    } catch (err) {
      notifyError(err.response?.data?.error || "Impossible d'ajouter la personne");
    }
  }

  // « Créer et ajouter » du petit formulaire : l'externe est enregistré puis mis sur la tâche.
  async function handleCreateExternal(fields) {
    let created;
    try {
      created = await externalUserService.createExternalUser(fields);
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de créer l’externe');
      throw err;
    }
    setExternals((list) => [...list, created]);
    try {
      await externalUserService.addExternalToTask(id, created.id);
      notifySuccess(`${created.full_name} (externe) créé et ajouté à la tâche`);
      setPick(null);
      await loadData();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Externe créé, mais impossible de l’ajouter à la tâche');
    }
  }

  async function handleRemoveExternal(external) {
    try {
      await externalUserService.removeExternalFromTask(id, external.id);
      notifySuccess(`${external.full_name} retiré de la tâche`);
      await loadData();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de retirer l’externe');
    }
  }

  async function handleRemoveAssignee(userId) {
    try {
      await taskService.removeTaskAssignee(id, userId);
      notifySuccess('Personne retirée');
      await loadData();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de retirer la personne');
    }
  }

  async function handleMoveTask(listId) {
    if (!listId || moving || listId === breadcrumbData?.list?.id) return;
    setMoving(true);
    try {
      const result = await taskService.moveTasks([id], listId);
      notifySuccess(`Tâche déplacée vers « ${result.list.name} »`);
      await loadData();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Déplacement impossible');
    } finally {
      setMoving(false);
    }
  }

  async function savePatch(partial) {
    try {
      await taskService.updateTask(id, {
        title: task.title,
        description: task.description,
        priority: task.priority,
        deadline: task.deadline ? String(task.deadline).slice(0, 10) : '',
        start_date: task.start_date ? String(task.start_date).slice(0, 10) : '',
        ...partial,
      });
      await loadData();
      return true;
    } catch (err) {
      const data = err.response?.data;
      notifyError(data?.errors?.join(', ') || data?.error || 'Impossible de modifier la tâche');
      return false;
    }
  }

  const startYMD = task?.start_date ? String(task.start_date).slice(0, 10) : '';
  const deadlineYMD = task?.deadline ? String(task.deadline).slice(0, 10) : '';

  function handleStartChange(value) {
    if (!value) return;
    if (deadlineYMD && value > deadlineYMD) {
      notifyError("La date de début ne peut pas être postérieure à l'échéance.");
      return;
    }
    savePatch({ start_date: value });
    setEditingStart(false);
  }

  function handleDeadlineChange(value) {
    if (!value) return;
    if (startYMD && value < startYMD) {
      notifyError("L'échéance ne peut pas être antérieure à la date de début.");
      return;
    }
    savePatch({ deadline: value });
    setEditingDeadline(false);
  }

  async function commitTitle() {
    const trimmed = titleDraft.trim();
    setEditingTitle(false);
    if (trimmed && trimmed !== task.title) await savePatch({ title: trimmed });
  }

  async function commitDesc() {
    setEditingDesc(false);
    if (descDraft === (task.description || '')) return;
    try {
      await taskService.updateTaskDescription(id, descDraft);
      await loadData();
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de modifier la description');
    }
  }

  function startEditDesc() {
    if (!canEditDescription) return;
    setDescDraft(task.description || '');
    setEditingDesc(true);
  }

  const layoutProps = isAdmin
    ? {}
    : {
        title: task?.title || 'Détail de la tâche',
        breadcrumb: [{ label: 'Accueil', to: '/dashboard' }, { label: 'Mes tâches', to: '/tasks' }, { label: task?.title || '' }],
      };

  if (notFound) {
    const body = (
      <div className="empty-state">
        Tâche introuvable{isModal ? '.' : `. Retour à ${isAdmin ? 'la liste des tâches' : 'Mes tâches'}...`}
      </div>
    );
    return isModal ? body : <Layout {...layoutProps}>{body}</Layout>;
  }
  if (!task) {
    const body = <p style={{ padding: isModal ? '24px' : 0 }}>Chargement...</p>;
    return isModal ? body : <Layout {...layoutProps}>{body}</Layout>;
  }

  const totalSeconds = history.reduce((sum, session) => sum + (session.duration_seconds || 0), 0);
  const sortedHistory = [...history].sort((a, b) => new Date(b.start_time) - new Date(a.start_time));
  const HISTORY_PREVIEW = 3;
  const visibleHistory = showAllHistory ? sortedHistory : sortedHistory.slice(0, HISTORY_PREVIEW);
  const displayStatus = task.status;
  const assignees =
    task.assignees && task.assignees.length
      ? task.assignees
      : task.assigned_to
        ? [{ id: task.assigned_to, full_name: task.assignee_name || 'Employé' }]
        : [];
  const externalAssignees = task.external_assignees || [];
  const canTime = isWorkable(task) || task.status === 'TERMINEE';
  const isAssignee = assignees.some((a) => a.id === user?.id);
  const canAccessAll = Boolean(user?.can_access_all_tasks);
  const canAttach = isAdmin || isAssignee || canAccessAll;
  const canEditDescription = isAdmin || isAssignee || canAccessAll;
  const isCreator = Boolean(task?.created_by && task.created_by === user?.id);
  const canEditTask = isAdmin || isCreator || canAccessAll;
  const canDeleteTask = isAdmin || isCreator;
  const canMoveTask = isAdmin || isCreator || isAssignee || canAccessAll;
  const projectPath = breadcrumbData
    ? `${breadcrumbData.space.name} › ${breadcrumbData.folder.name} › ${breadcrumbData.list.name}`
    : '';
  const canTrackTime = isAdmin || isAssignee;
  // Un employé autorisé par un admin corrige son propre temps sur ses tâches.
  const canEditOwnTime = !isAdmin && isAssignee && Boolean(user?.can_edit_own_time);
  const canEditTimeOf = (session) => isAdmin || (canEditOwnTime && session.employee_id === user?.id);

  const content = (
    <>
      {isAdmin && !isModal && (
        <div className="tk-topbar">
          <Link to="/admin/validate" className="app-link">
            <IconArrowLeft /> Retour à la liste des tâches
          </Link>
        </div>
      )}

      <div className="tk-layout">
        <div className="tk-main">
          <div className="side-card tk-card">
            {breadcrumbData && (
              <span className="tk-breadcrumb">
                {breadcrumbData.space.name} › {breadcrumbData.folder.name} › {breadcrumbData.list.name}
              </span>
            )}

            {canEditTask && editingTitle ? (
              <input
                className="tk-title-input"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                  if (e.key === 'Escape') setEditingTitle(false);
                }}
                autoFocus
              />
            ) : (
              <h1
                className={`detail-task-title${canEditTask ? ' tk-editable' : ''}`}
                onClick={() => {
                  if (canEditTask) {
                    setTitleDraft(task.title || '');
                    setEditingTitle(true);
                  }
                }}
                title={canEditTask ? 'Cliquer pour modifier' : undefined}
              >
                {task.title}
              </h1>
            )}

            <RedoNotice redo={task.redo} status={task.status} />

            <div className="tk-props">
              <PropRow icon={<IconFolder />} label="Projet" full>
                {canMoveTask ? (
                  <div className={`tk-project-move${moving ? ' tk-project-move--busy' : ''}`}>
                    <ProjectPicker projects={projects} value={breadcrumbData?.list?.id || ''} onChange={handleMoveTask} />
                  </div>
                ) : (
                  <span>{projectPath || 'Aucun projet'}</span>
                )}
              </PropRow>

              <PropRow icon={<IconCheckCircle />} label="Statut">
                {isAdmin ? (
                  <StatusDropdown taskId={id} status={task.status} displayStatus={displayStatus} onChanged={loadData} />
                ) : (
                  <span className={`pill ${STATUS_PILL[displayStatus]?.className || ''}`}>
                    {STATUS_PILL[displayStatus]?.label || displayStatus}
                  </span>
                )}
              </PropRow>

              <PropRow icon={<IconUser />} label="Assignés">
                <span className="tk-assignees">
                  {assignees.length === 0 && <span className="tk-empty">Non assignée</span>}
                  {assignees.map((a) =>
                    isAdmin ? (
                      <button
                        key={a.id}
                        type="button"
                        className="tk-assignee-chip"
                        onClick={() => navigate('/admin/messaging', { state: { employeeId: a.id } })}
                        title={`Discuter avec ${a.full_name}`}
                      >
                        <AssigneeAvatar user={a} />
                        <span className="tk-assignee-name">{a.full_name}</span>
                      </button>
                    ) : (
                      <span key={a.id} className="tk-assignee-chip">
                        <AssigneeAvatar user={a} />
                        <span className="tk-assignee-name">{a.full_name}</span>
                      </span>
                    )
                  )}
                  {externalAssignees.map((ext) => (
                    <span
                      key={`ext-${ext.id}`}
                      className="tk-assignee-chip"
                      title={ext.company ? `Externe · ${ext.company}` : 'Externe (sans compte)'}
                    >
                      <span className="tk-assignee-avatar tk-assignee-avatar--initials ext-avatar">
                        {assigneeInitials(ext.full_name) || '?'}
                      </span>
                      <span className="tk-assignee-name">{ext.full_name}</span>
                      <span className="ext-badge">Externe</span>
                    </span>
                  ))}
                  {isAdmin && (
                    <button type="button" className="tk-prop-edit" onClick={() => setShowAssignManage((v) => !v)}>
                      {showAssignManage ? 'Fermer' : 'Gérer'}
                    </button>
                  )}
                </span>
              </PropRow>

              {task.creator_name && (
                <PropRow icon={<IconUser />} label="Créée par">
                  {task.created_by && task.created_by !== user?.id ? (
                    <button
                      type="button"
                      className="tk-creator tk-creator--link"
                      onClick={() =>
                        navigate(isAdmin ? '/admin/messaging' : '/messaging', {
                          state: { employeeId: task.created_by },
                        })
                      }
                      title={`Poser une question à ${task.creator_name}`}
                    >
                      <AssigneeAvatar
                        user={{
                          id: task.created_by,
                          full_name: task.creator_name,
                          has_avatar: task.creator_has_avatar,
                        }}
                      />
                      <span className="tk-assignee-name">{task.creator_name}</span>
                      <span
                        className={`tk-creator-role${task.creator_role === 'ADMIN' ? ' tk-creator-role--admin' : ''}`}
                      >
                        {task.creator_role === 'ADMIN' ? 'Admin' : 'Employé'}
                      </span>
                      <span className="tk-creator-ask">
                        <IconChat /> Poser une question
                      </span>
                    </button>
                  ) : (
                    <span className="tk-creator">
                      <AssigneeAvatar
                        user={{
                          id: task.created_by,
                          full_name: task.creator_name,
                          has_avatar: task.creator_has_avatar,
                        }}
                      />
                      <span className="tk-assignee-name">{task.creator_name}</span>
                      <span
                        className={`tk-creator-role${task.creator_role === 'ADMIN' ? ' tk-creator-role--admin' : ''}`}
                      >
                        {task.creator_role === 'ADMIN' ? 'Admin' : 'Employé'}
                      </span>
                    </span>
                  )}
                </PropRow>
              )}

              <PropRow icon={<IconAlert />} label="Priorité">
                {canEditTask ? (
                  <div className="tk-priority-picker">
                    {EDIT_PRIORITIES.map((p) => (
                      <button
                        key={p}
                        type="button"
                        className={`priority-option priority-option--${p.toLowerCase()}${task.priority === p ? ' priority-option--active' : ''}`}
                        onClick={() => task.priority !== p && savePatch({ priority: p })}
                      >
                        <span className={`priority-dot priority-dot--${p.toLowerCase()}`} />
                        {p}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className={`pill ${priorityPillClass(task.priority)}`}>{task.priority}</span>
                )}
              </PropRow>

              <PropRow icon={<IconCalendarWeek />} label="Dates">
                <span className="tk-dates">
                  {canEditTask && editingStart ? (
                    <input
                      type="date"
                      className="tk-date-input"
                      autoFocus
                      value={startYMD}
                      max={deadlineYMD || undefined}
                      onChange={(e) => handleStartChange(e.target.value)}
                      onBlur={() => setEditingStart(false)}
                      title="Date de début"
                    />
                  ) : canEditTask ? (
                    <button
                      type="button"
                      className="tk-date-part"
                      onClick={() => setEditingStart(true)}
                      title="Modifier la date de début"
                    >
                      <IconCalendarWeek />
                      {task.start_date ? formatDate(task.start_date) : <span className="tk-empty">Début</span>}
                    </button>
                  ) : (
                    <span className="tk-date-part">
                      <IconCalendarWeek />
                      {task.start_date ? formatDate(task.start_date) : <span className="tk-empty">Début</span>}
                    </span>
                  )}
                  <span className="tk-date-arrow" aria-hidden="true">→</span>
                  {canEditTask && editingDeadline ? (
                    <input
                      type="date"
                      className="tk-date-input"
                      autoFocus
                      value={deadlineYMD}
                      min={startYMD || undefined}
                      onChange={(e) => handleDeadlineChange(e.target.value)}
                      onBlur={() => setEditingDeadline(false)}
                      title="Échéance"
                    />
                  ) : canEditTask ? (
                    <button
                      type="button"
                      className="tk-date-part tk-date-due"
                      onClick={() => setEditingDeadline(true)}
                      title="Modifier l’échéance"
                    >
                      <IconCalendarWeek />
                      {task.deadline ? formatDate(task.deadline) : <span className="tk-empty">Échéance</span>}
                    </button>
                  ) : (
                    <span className="tk-date-part tk-date-due">
                      <IconCalendarWeek />
                      {task.deadline ? formatDate(task.deadline) : <span className="tk-empty">Échéance</span>}
                    </span>
                  )}
                </span>
              </PropRow>

              <PropRow icon={<IconClock />} label="Suivre le temps">
                <span className="tk-time">
                  <span className="tk-time-total">{formatDurationShort(totalSeconds)}</span>
                  {activeSession && <span className="tk-time-live">· {formatClock(elapsed)} en cours</span>}
                  {canTrackTime && (
                    <span className="tk-time-actions">
                      {activeSession ? (
                        <button type="button" className="tk-icon-btn tk-icon-btn--stop" onClick={handleStop} title="Arrêter le chrono">
                          <IconStop />
                        </button>
                      ) : (
                        <button type="button" className="tk-icon-btn tk-icon-btn--play" onClick={handleStart} disabled={!canTime} title="Démarrer le chrono">
                          <IconPlay />
                        </button>
                      )}
                      {!isAdmin && (
                        <button
                          type="button"
                          className="tk-icon-btn tk-icon-btn--done"
                          onClick={() => setFinishing(true)}
                          disabled={!['EN_COURS', 'A_REPRENDRE'].includes(task.status)}
                          title="Terminer la tâche"
                          aria-label="Terminer la tâche"
                        >
                          <IconCheckCircle />
                        </button>
                      )}
                      {finishing && (
                        <FinishTaskDialog title={task.title} onChoose={handleComplete} onClose={() => setFinishing(false)} />
                      )}
                    </span>
                  )}
                </span>
              </PropRow>

              {(task.client_name || task.client_email) && (
                <PropRow icon={<IconUser />} label="Client">
                  {task.client_name}
                  {task.client_name && task.client_email && ' — '}
                  {task.client_email}
                </PropRow>
              )}

              <div className="tk-prop tk-prop--full">
                {canAttach ? (
                  <label className="tk-prop-label tk-attach-trigger" htmlFor="tk-attach-input" title="Cliquer pour joindre un fichier">
                    <IconPaperclip />
                    Pièces jointes
                  </label>
                ) : (
                  <span className="tk-prop-label">
                    <IconPaperclip />
                    Pièces jointes
                  </span>
                )}
                <div className="tk-prop-value tk-prop-value--block">
                  <AttachmentUpload taskId={id} canUpload={canAttach} inputId="tk-attach-input" hideTrigger />
                  <TaskLinks taskId={id} canAdd={canAttach} />
                </div>
              </div>
            </div>

            {isAdmin && showAssignManage && (
              <div className="tk-assign-manage">
                <div className="assignee-chips">
                  {(task.assignees || []).map((a) => (
                    <span key={a.id} className="assignee-chip">
                      {a.full_name}
                      {(task.assignees || []).length > 1 && (
                        <button
                          type="button"
                          className="assignee-chip-x"
                          onClick={() => handleRemoveAssignee(a.id)}
                          aria-label={`Retirer ${a.full_name}`}
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                  {externalAssignees.map((ext) => (
                    <span key={`ext-${ext.id}`} className="assignee-chip assignee-chip--external">
                      {ext.full_name}
                      <span className="ext-badge">Externe</span>
                      <button
                        type="button"
                        className="assignee-chip-x"
                        onClick={() => handleRemoveExternal(ext)}
                        aria-label={`Retirer ${ext.full_name} (externe)`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <AssigneePicker
                  employees={employees}
                  externals={externals}
                  takenEmployeeIds={(task.assignees || []).map((a) => a.id)}
                  takenExternalIds={externalAssignees.map((ext) => ext.id)}
                  value={pick}
                  onChange={setPick}
                  onCreateExternal={handleCreateExternal}
                />
                <div className="tk-assign-actions">
                  <button type="button" className="btn-primary" onClick={handleAddAssignee} disabled={!pick}>
                    + Ajouter
                  </button>
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={handleReassign}
                    disabled={pick?.kind !== 'employee'}
                    title={pick?.kind === 'external' ? 'Un externe vient toujours en plus de l’équipe' : undefined}
                  >
                    Transférer (seul)
                  </button>
                </div>
                <p className="tk-assign-hint">
                  «&nbsp;Ajouter&nbsp;» : la personne <strong>partage</strong> la tâche. «&nbsp;Transférer&nbsp;» : la tâche passe
                  à cette <strong>seule</strong> personne de l’équipe. Un <strong>externe</strong> (sans compte) vient toujours
                  en plus. Terminer la tâche la termine <strong>pour tout le monde</strong>.
                </p>
              </div>
            )}

            <div className="tk-desc-block">
              <p className="tk-section-label">Description</p>
              {canEditDescription && editingDesc ? (
                <div className="tk-desc-edit">
                  <RichTextEditor value={descDraft} onChange={setDescDraft} placeholder="Description de la tâche…" />
                  <div className="tk-desc-actions">
                    <button type="button" className="btn-outline" onClick={() => setEditingDesc(false)}>
                      Annuler
                    </button>
                    <button type="button" className="btn-primary" onClick={commitDesc}>
                      Enregistrer
                    </button>
                  </div>
                </div>
              ) : task.description ? (
                <div
                  className={`detail-description rich-text${canEditDescription ? ' tk-editable' : ''}`}
                  onClick={startEditDesc}
                  title={canEditDescription ? 'Cliquer pour modifier' : undefined}
                  dangerouslySetInnerHTML={{ __html: linkifyHtml(sanitizeHtml(task.description)) }}
                />
              ) : canEditDescription ? (
                <button
                  type="button"
                  className="tk-desc-empty"
                  onClick={() => {
                    setDescDraft('');
                    setEditingDesc(true);
                  }}
                >
                  + Ajouter une description
                </button>
              ) : (
                <p className="tk-empty">Aucune description.</p>
              )}
            </div>

          <div className="tk-card-section">
            <p className="side-card-title" style={{ marginBottom: '16px' }}>
              Suivi du temps
            </p>
            {sortedHistory.length === 0 ? (
              <div className="empty-state">Aucune session enregistrée.</div>
            ) : (
              <>
                <div className="task-table-wrap">
                  <table className="task-table">
                    <thead>
                      <tr>
                        <th>Qui</th>
                        <th>Début</th>
                        <th>Fin</th>
                        <th>Durée</th>
                        {(isAdmin || canEditOwnTime) && <th className="tk-session-actions-col" />}
                      </tr>
                    </thead>
                    <tbody>
                      {visibleHistory.map((session, index) => (
                        <tr key={session.id || index}>
                          <td>{session.employee_name || '—'}</td>
                          <td>{formatDateTime(session.start_time)}</td>
                          <td>{session.end_time ? formatDateTime(session.end_time) : 'en cours'}</td>
                          <td>{session.duration_seconds != null ? formatDurationShort(session.duration_seconds) : '-'}</td>
                          {(isAdmin || canEditOwnTime) && (
                            <td className="tk-session-actions-col">
                              {session.end_time && session.id && canEditTimeOf(session) && (
                                <>
                                  <button
                                    type="button"
                                    className="icon-link-btn"
                                    onClick={() => startEditSession(session)}
                                    aria-label="Corriger cette session"
                                    title="Corriger les heures"
                                  >
                                    <IconPencil />
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-link-btn icon-link-btn--danger"
                                    onClick={() => handleDeleteSession(session)}
                                    aria-label="Supprimer cette session"
                                    title="Supprimer la session"
                                  >
                                    <IconTrash />
                                  </button>
                                </>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {editingSession && (
                  <form className="manual-time-form tk-session-edit" onSubmit={handleSaveSession}>
                    <p className="manual-time-hint">Corriger les heures de cette session :</p>
                    <div className="tk-session-edit-fields">
                    <label>
                      Début
                      <input
                        type="datetime-local"
                        value={editingSession.start}
                        onChange={(e) => setEditingSession((c) => ({ ...c, start: e.target.value }))}
                        required
                      />
                    </label>
                    <label>
                      Fin
                      <input
                        type="datetime-local"
                        value={editingSession.end}
                        onChange={(e) => setEditingSession((c) => ({ ...c, end: e.target.value }))}
                        required
                      />
                    </label>
                    </div>
                    <div className="tk-session-edit-actions">
                      <button type="button" className="btn-outline" onClick={() => setEditingSession(null)}>
                        Annuler
                      </button>
                      <button type="submit" className="btn-primary">Enregistrer</button>
                    </div>
                  </form>
                )}

                {sortedHistory.length > HISTORY_PREVIEW && (
                  <button
                    type="button"
                    className="tk-history-toggle"
                    onClick={() => setShowAllHistory((v) => !v)}
                  >
                    {showAllHistory
                      ? 'Afficher moins'
                      : `Afficher plus (${sortedHistory.length - HISTORY_PREVIEW})`}
                  </button>
                )}
                <p style={{ marginTop: '12px', fontSize: '13.5px' }}>
                  <strong>Total : {formatDurationShort(totalSeconds)}</strong>
                </p>
              </>
            )}

            {(isAdmin || canEditOwnTime) && task.assigned_to && (
              <form className="manual-time-form" onSubmit={handleAddManualTime}>
                <p className="manual-time-hint">Chrono oublié ? Ajoutez le temps manuellement :</p>
                <div className="manual-time-fields">
                  <label>
                    <span>Début</span>
                    <input type="datetime-local" value={manualTime.start} onChange={(e) => setManualTime((m) => ({ ...m, start: e.target.value }))} required />
                  </label>
                  <label>
                    <span>Fin</span>
                    <input type="datetime-local" value={manualTime.end} onChange={(e) => setManualTime((m) => ({ ...m, end: e.target.value }))} required />
                  </label>
                  <button type="submit" className="btn-outline" disabled={addingManualTime}>
                    {addingManualTime ? 'Ajout…' : 'Ajouter le temps'}
                  </button>
                </div>
              </form>
            )}
          </div>

          <TaskNote
            taskId={id}
            note={task.note}
            canEdit={canAttach}
            onSaved={(note) => setTask((t) => ({ ...t, note }))}
          />
          </div>

        </div>

        <aside className="tk-rail">
          <div className="side-card tk-rail-card">
            <p className="side-card-title" style={{ marginBottom: '16px' }}>
              Commentaires
            </p>
            <CommentSection taskId={id} focusCommentId={searchParams.get('comment')} />
          </div>
        </aside>
      </div>

      {(isAdmin || canDeleteTask) && (
        <div className="tk-footer">
          {isAdmin && ['CONFIRMEE', 'TERMINEE'].includes(task.status) && (
            <button type="button" className="btn-outline" onClick={handleRedoTask} title="Recréer et réassigner cette tâche">
              <IconRestore /> Refaire
            </button>
          )}
          <button type="button" className="btn-danger" onClick={handleDeleteTask}>
            <IconTrash /> Supprimer
          </button>
        </div>
      )}
    </>
  );

  return isModal ? content : <Layout {...layoutProps}>{content}</Layout>;
}

export function TaskDetailModal() {
  const { id } = useParams();
  const navigate = useNavigate();
  const close = () => navigate(-1);

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') navigate(-1);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [navigate]);

  return createPortal(
    <div className="task-modal-overlay" onMouseDown={close}>
      <div className="task-modal" role="dialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()}>
        <button type="button" className="task-modal-close" onClick={close} aria-label="Fermer">
          <IconX />
        </button>
        <div className="task-modal-body">
          <TaskDetail key={id} isModal onClose={close} />
        </div>
      </div>
    </div>,
    document.body
  );
}

export default TaskDetail;
