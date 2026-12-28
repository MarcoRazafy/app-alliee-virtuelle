import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import * as taskService from '../services/taskService';
import * as dailyService from '../services/dailyService';
import * as avatarService from '../services/avatarService';
import DragDropTasks from '../components/DragDropTasks';
import EmployeeLayout from '../components/employee/EmployeeLayout';
import NewTaskModal from '../components/employee/NewTaskModal';
import { notifySuccess, notifyError } from '../utils/toast';
import useAuthStore from '../store/authStore';
import '../styles/daily.css';
import { groupByProject } from '../utils/dailyGrouping';
import { IconSearch, IconPlus, IconCheck, IconSend, IconAlert, IconX } from '../components/icons';
import { matchesTerms } from '../utils/textSearch';
import { mergeFilteredMove } from '../utils/filteredDrag';

const isSelectable = (task) => task.status === 'VALIDEE' || task.status === 'EN_COURS';
const NO_SPACE = 'Sans espace';
const spaceOf = (task) => task.space_name || NO_SPACE;

function formatSubmit(ts) {
  if (!ts) return null;
  const d = new Date(ts);
  const date = d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return `${date} à ${time}`;
}

function formatTime(ts) {
  if (!ts) return null;
  return new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function plural(n, word) {
  return `${n} ${word}${n > 1 ? 's' : ''}`;
}

function sameOrder(a, b) {
  return a.length === b.length && a.every((t, i) => t.id === b[i].id);
}

function initialsOf(name) {
  return (name || '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
}

/* « Retirée du To do » + bouton Annuler : un seul toast à la fois */
function notifyUndo(message, onUndo) {
  toast(
    (t) => (
      <span className="day-undo-toast">
        <span>{message}</span>
        <button
          type="button"
          onClick={() => {
            toast.dismiss(t.id);
            onUndo();
          }}
        >
          Annuler
        </button>
      </span>
    ),
    { id: 'myday-undo', duration: 5000 }
  );
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

function tasksToText(title, dateLabel, tasks) {
  if (tasks.length === 0) return `${title} — ${dateLabel}\n\nAucune tâche.`;
  const blocks = groupByProject(tasks).map((g) => `${g.project}\n${g.tasks.map((t) => `• ${t.title}`).join('\n')}`);
  return `${title} — ${dateLabel}\n\n${blocks.join('\n\n')}`;
}

const svgProps = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

function IconSun() {
  return (
    <svg {...svgProps}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

function IconMoon() {
  return (
    <svg {...svgProps}>
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
  );
}

function IconDone() {
  return (
    <svg {...svgProps}>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 3 3 5-6" />
    </svg>
  );
}

function IconCopy() {
  return (
    <svg {...svgProps}>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function DayStepper({ step, onChange, todoDone, todoInfo, dailyEnabled, dailyInfo, dailyWarn }) {
  const steps = [
    { id: 'todo', num: 1, label: 'To do du matin', info: todoInfo, done: todoDone, enabled: true, icon: <IconSun /> },
    { id: 'daily', num: 2, label: 'Daily du soir', info: dailyInfo, done: false, enabled: dailyEnabled, icon: <IconMoon />, warn: dailyWarn },
  ];
  return (
    <div className="day-stepper" role="tablist" aria-label="Étapes de la journée">
      {steps.map((s) => {
        const active = step === s.id;
        return (
          <button
            key={s.id}
            type="button"
            role="tab"
            id={`day-step-${s.id}`}
            aria-selected={active}
            aria-controls={`day-panel-${s.id}`}
            disabled={!s.enabled}
            className={`day-step day-step--${s.id}${active ? ' day-step--active' : ''}${s.done ? ' day-step--done' : ''}`}
            onClick={() => onChange(s.id)}
          >
            <span className="day-step-icon">{s.icon}</span>
            <span className="day-step-text">
              <span className="day-step-label">
                {s.num} · {s.label}
              </span>
              <span className={`day-step-info${s.warn ? ' day-step-info--warn' : ''}`}>
                {s.done && (
                  <span className="day-step-ok" aria-hidden="true">
                    <IconCheck />
                  </span>
                )}
                {s.info}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* Consigne + recherche + filtres par espace, au-dessus des deux listes */
function DayTools({ hint, hintTone = 'ok', search }) {
  return (
    <div className="day-tools">
      {hint && (
        <p className={`day-hint day-hint--${hintTone}`}>
          {hintTone === 'warn' ? <IconAlert /> : <IconDone />}
          <span>{hint}</span>
        </p>
      )}
      {search && (
        <>
          <div className="day-search-row">
            <div className="filter-search day-search">
              <IconSearch />
              <input
                type="search"
                value={search.query}
                onChange={(e) => search.onQuery(e.target.value)}
                placeholder={search.placeholder}
                aria-label={search.label}
              />
              {search.query && (
                <button type="button" className="day-search-clear" aria-label="Effacer la recherche" onClick={() => search.onQuery('')}>
                  <IconX />
                </button>
              )}
            </div>
            <span className="day-result" aria-live="polite">
              {search.resultText}
            </span>
          </div>
          {search.groups.length > 1 && (
            <div className="day-chips" role="group" aria-label="Filtrer par espace">
              <button type="button" className="day-chip-btn" aria-pressed={!search.group} onClick={() => search.onGroup('')}>
                Tous <span>{search.total}</span>
              </button>
              {search.groups.map((g) => (
                <button
                  key={g.name}
                  type="button"
                  className="day-chip-btn"
                  aria-pressed={search.group === g.name}
                  onClick={() => search.onGroup(search.group === g.name ? '' : g.name)}
                >
                  {g.name} <span>{g.count}</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ListHeader({ icon, tone, title, sub, status }) {
  return (
    <div className="day-list-header">
      <div>
        <h2 className="day-list-title">
          <span className={`day-list-icon day-list-icon--${tone}`}>{icon}</span>
          {title}
        </h2>
        {sub && <p className="day-list-sub">{sub}</p>}
      </div>
      {status}
    </div>
  );
}

function StatusChip({ tone, children }) {
  return (
    <span className={`day-status day-status--${tone}`}>
      {tone === 'warn' ? <IconAlert /> : <IconCheck />}
      {children}
    </span>
  );
}

function AdminColumn({ label, tasks, sentAt, emptyText, location }) {
  return (
    <div className="day-admin-col">
      <p className="day-admin-label">
        <strong>
          {label} · {tasks.length}
        </strong>
        {sentAt && <span className="day-admin-sent">Envoyé le {formatSubmit(sentAt)}</span>}
      </p>
      {tasks.length === 0 ? (
        <span className="day-admin-empty">{emptyText}</span>
      ) : (
        groupByProject(tasks).map((group) => (
          <div key={group.project} className="day-admin-group">
            <p className="day-admin-project">{group.project}</p>
            <ul className="day-admin-list">
              {group.tasks.map((task) => (
                <li key={task.id}>
                  <Link to={`/tasks/${task.id}`} state={{ backgroundLocation: location }} className="daily-recap-link">
                    {task.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </div>
  );
}

function CopyMenu({ onCopy }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!wrapRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const choices = [
    { kind: 'todo', icon: <IconSun />, label: 'Copier le To do', sub: 'Liste du matin, par projet' },
    { kind: 'daily', icon: <IconMoon />, label: 'Copier le Daily', sub: 'Ce que vous avez fait' },
    { kind: 'both', icon: <IconCopy />, label: 'Copier les deux', sub: 'Pour un email ou un message' },
  ];

  return (
    <div className="day-copy" ref={wrapRef}>
      <button type="button" className="btn-outline day-copy-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <IconCopy /> Copier
      </button>
      {open && (
        <div className="day-copy-menu" role="menu">
          {choices.map((c) => (
            <button
              key={c.kind}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onCopy(c.kind);
              }}
            >
              {c.icon}
              <span>
                {c.label}
                <small>{c.sub}</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* Reproduit la carte de l'employé sur la page « Daily » de l'admin */
function AdminPreview({ user, avatarUrl, todoTasks, todoSentAt, dailyTasks, dailySentAt, dirty, location, onCopy }) {
  return (
    <section className="day-admin" aria-labelledby="day-admin-title">
      <div className="day-admin-head">
        <div className="day-admin-who">
          {avatarUrl ? (
            <img src={avatarUrl} alt="" className="day-admin-avatar" />
          ) : (
            <span className="day-admin-avatar day-admin-avatar--initials" aria-hidden="true">
              {initialsOf(user?.full_name) || '?'}
            </span>
          )}
          <div className="day-admin-id">
            <span id="day-admin-title" className="day-admin-eyebrow">
              Ce que voit l'admin
            </span>
            <strong className="day-admin-name">{user?.full_name || 'Vous'}</strong>
            <span className="day-admin-role">{user?.position ? `${user.position} · page « Daily » de l'admin` : 'Page « Daily » de l\'admin'}</span>
          </div>
        </div>
        <CopyMenu onCopy={onCopy} />
      </div>
      {dirty && (
        <p className="day-admin-warn" role="status">
          <IconAlert />
          <span>
            Vos changements ne sont pas encore envoyés : l'admin voit encore l'ancien Daily. Cliquez sur « Envoyer le
            daily ».
          </span>
        </p>
      )}
      <div className="day-admin-cols">
        <AdminColumn label="To do" tasks={todoTasks} sentAt={todoSentAt} emptyText="Journée non validée" location={location} />
        <AdminColumn label="Daily" tasks={dailyTasks} sentAt={dailySentAt} emptyText="—" location={location} />
      </div>
    </section>
  );
}

function MyDay() {
  const now = new Date();
  const today = now.toLocaleDateString('fr-FR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const location = useLocation();
  const navigate = useNavigate();
  const [available, setAvailable] = useState([]);
  const [selected, setSelected] = useState([]);
  const [validated, setValidated] = useState(false);
  const [tasksLoaded, setTasksLoaded] = useState(false);
  const [noTasksAvailable, setNoTasksAvailable] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const setDayValidated = useAuthStore((state) => state.setDayValidated);
  const storedDayValidated = useAuthStore((state) => state.dayValidated);
  const user = useAuthStore((state) => state.user);
  const [dailyAvailable, setDailyAvailable] = useState([]);
  const [dailySelected, setDailySelected] = useState([]);
  const [dailySent, setDailySent] = useState([]);
  const [savingDaily, setSavingDaily] = useState(false);
  const [dailySubmittedAt, setDailySubmittedAt] = useState(null);
  const [todoQuery, setTodoQuery] = useState('');
  const [dailyQuery, setDailyQuery] = useState('');
  const [todoGroup, setTodoGroup] = useState('');
  const [dailyGroup, setDailyGroup] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [step, setStep] = useState(null);
  const [avatarUrl, setAvatarUrl] = useState(null);
  const taskMatches = (task, query, group) =>
    (!group || spaceOf(task) === group) &&
    matchesTerms([task.title, task.space_name, task.folder_name, task.list_name], query);
  const todoMatches = (task) => taskMatches(task, todoQuery, todoGroup);
  const dailyMatches = (task) => taskMatches(task, dailyQuery, dailyGroup);
  const todoFiltering = Boolean(todoQuery.trim() || todoGroup);
  const dailyFiltering = Boolean(dailyQuery.trim() || dailyGroup);
  const todoSaveRef = useRef({ running: false, next: null });
  const dailyDirty = !sameOrder(dailySelected, dailySent);

  const load = useCallback(async () => {
    const [allTasks, myDay] = await Promise.all([taskService.getTasks(), taskService.getMyDay()]);

    const selectableTasks = allTasks.filter(isSelectable);

    const selectedIds = new Set(myDay.map((item) => item.task_id));
    setSelected(
      myDay.map((item) => ({
        id: item.task_id,
        title: item.task_data.title,
        priority: item.task_data.priority,
        deadline: item.task_data.deadline,
        list_name: item.task_data.list_name,
        folder_name: item.task_data.folder_name,
        space_name: item.task_data.space_name,
        validated_at: item.validated_at,
      }))
    );
    setAvailable(selectableTasks.filter((task) => !selectedIds.has(task.id)));

    const isValidated = myDay.length > 0 && myDay.every((item) => item.validated_at);
    setValidated(isValidated);
    const hasNoTask = selectableTasks.length === 0;
    setNoTasksAvailable(hasNoTask);
    setTasksLoaded(true);
    setDayValidated(isValidated || hasNoTask);
  }, [setDayValidated]);

  useEffect(() => {
    load().catch((err) => notifyError(err.response?.data?.error || 'Impossible de charger les tâches'));
  }, [load]);

  /* photo de profil pour l'aperçu « Ce que voit l'admin » */
  useEffect(() => {
    if (!user?.has_avatar) return undefined;
    let objectUrl;
    let cancelled = false;
    avatarService
      .getMyAvatarBlob()
      .then((blob) => {
        if (cancelled || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setAvatarUrl(objectUrl);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [user?.has_avatar]);

  const platformAccessible = validated || storedDayValidated === true || (tasksLoaded && noTasksAvailable);
  const platformAccessibleRef = useRef(platformAccessible);
  platformAccessibleRef.current = platformAccessible;
  useEffect(() => {
    if (!platformAccessible) return undefined;
    const poll = setInterval(() => {
      if (platformAccessibleRef.current && !todoSaveRef.current.running) load().catch(() => {});
    }, 15000);
    return () => clearInterval(poll);
  }, [platformAccessible, load]);

  /* Le serveur ajoute aussitôt au Daily les tâches ajoutées au To do : on suit ici. */
  function addToDaily(tasks) {
    if (tasks.length === 0) return;
    const ids = new Set(tasks.map((t) => t.id));
    const append = (cur) => {
      const present = new Set(cur.map((t) => t.id));
      return [...cur, ...tasks.filter((t) => !present.has(t.id))];
    };
    setDailySelected(append);
    setDailySent(append);
    setDailyAvailable((cur) => cur.filter((t) => !ids.has(t.id)));
    setDailySubmittedAt((cur) => cur || new Date().toISOString());
  }

  function queueTodoSave(taskIds) {
    const state = todoSaveRef.current;
    state.next = taskIds;
    if (state.running) return;
    state.running = true;
    (async () => {
      try {
        while (state.next) {
          const ids = state.next;
          state.next = null;
          await taskService.setMyDay(ids);
        }
      } catch (err) {
        notifyError(err.response?.data?.error || "Impossible d'enregistrer la modification");
        await load().catch(() => {});
      } finally {
        state.running = false;
      }
    })();
  }

  function applyTodo(newAvailable, newSelected) {
    const before = new Set(selected.map((t) => t.id));
    setAvailable(newAvailable);
    setSelected(newSelected);
    if (validated) {
      queueTodoSave(newSelected.map((t) => t.id));
      addToDaily(newSelected.filter((t) => !before.has(t.id)));
    }
  }

  function handleUpdate({ available: filteredAvailable, selected: filteredSelected }) {
    const newAvailable = todoFiltering ? mergeFilteredMove(available, filteredAvailable, todoMatches) : filteredAvailable;
    const newSelected = todoFiltering ? mergeFilteredMove(selected, filteredSelected, todoMatches) : filteredSelected;
    const prevAvailable = available;
    const prevSelected = selected;
    applyTodo(newAvailable, newSelected);
    const keep = new Set(newSelected.map((t) => t.id));
    const removed = prevSelected.filter((t) => !keep.has(t.id));
    if (removed.length === 1) {
      notifyUndo(`« ${removed[0].title} » retirée du To do`, () => applyTodo(prevAvailable, prevSelected));
    }
  }

  useEffect(() => {
    let cancelled = false;
    dailyService
      .getMyDailyDone()
      .then((data) => {
        if (cancelled) return;
        setDailySelected(data.done || []);
        setDailySent(data.done || []);
        setDailyAvailable(data.available || []);
        setDailySubmittedAt((data.done || [])[0]?.created_at || null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  function handleDailyUpdate({ available: filteredAvailable, selected: filteredSelected }) {
    const prevAvailable = dailyAvailable;
    const prevSelected = dailySelected;
    const newSelected = dailyFiltering ? mergeFilteredMove(dailySelected, filteredSelected, dailyMatches) : filteredSelected;
    setDailyAvailable(dailyFiltering ? mergeFilteredMove(dailyAvailable, filteredAvailable, dailyMatches) : filteredAvailable);
    setDailySelected(newSelected);
    const keep = new Set(newSelected.map((t) => t.id));
    const removed = prevSelected.filter((t) => !keep.has(t.id));
    if (removed.length === 1) {
      notifyUndo(`« ${removed[0].title} » retirée du Daily`, () => {
        setDailyAvailable(prevAvailable);
        setDailySelected(prevSelected);
      });
    }
  }

  function openTask(task) {
    navigate(`/tasks/${task.id}`, { state: { backgroundLocation: location } });
  }

  async function handleTaskCreated(created) {
    try {
      const allTasks = await taskService.getTasks();
      const task = allTasks.find((t) => t.id === created?.id);
      if (!task || !isSelectable(task)) return;
      const append = (cur) => (cur.some((t) => t.id === task.id) ? cur : [...cur, task]);
      setAvailable(append);
      setDailyAvailable(append);
      setNoTasksAvailable(false);
      setDayValidated(validated);
    } catch (err) {
      notifyError(err.response?.data?.error || "Tâche créée, mais la liste n'a pas pu être actualisée");
    }
  }

  async function handleValidateDaily() {
    setSavingDaily(true);
    try {
      const sending = dailySelected;
      await dailyService.saveMyDailyDone({ task_ids: sending.map((t) => t.id) });
      setDailySent(sending);
      setDailySubmittedAt(new Date().toISOString());
      notifySuccess('Daily validé et envoyé');
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de valider le daily');
    } finally {
      setSavingDaily(false);
    }
  }

  async function handleValidate() {
    if (selected.length < 1) {
      notifyError('Sélectionnez au moins une tâche avant de valider');
      return;
    }
    setIsValidating(true);
    try {
      await taskService.setMyDay(selected.map((task) => task.id));
      await taskService.validateMyDay();
      setValidated(true);
      setDayValidated(true);
      addToDaily(selected);
      setStep('todo');
      notifySuccess('Votre journée est validée : ses tâches sont aussi dans votre Daily');
    } catch (err) {
      notifyError(err.response?.data?.error || 'Impossible de valider la journée');
    } finally {
      setIsValidating(false);
    }
  }

  async function handleCopy(kind) {
    const todoText = tasksToText('To do', today, validated ? selected : []);
    const dailyText = tasksToText('Daily', today, dailySelected);
    const text = kind === 'todo' ? todoText : kind === 'daily' ? dailyText : `${todoText}\n\n${dailyText}`;
    const ok = await copyToClipboard(text);
    if (!ok) {
      notifyError('Copie impossible sur ce navigateur');
      return;
    }
    notifySuccess(kind === 'both' ? 'To do et Daily copiés' : kind === 'todo' ? 'To do copié' : 'Daily copié');
  }

  /* Tâches du To do retirées du Daily : en tête de « Autres tâches faites ? » */
  const todoIds = new Set(selected.map((t) => t.id));
  const sortedDailyAvailable = [...dailyAvailable].sort((a, b) => Number(todoIds.has(b.id)) - Number(todoIds.has(a.id)));

  const shownAvailable = todoFiltering ? available.filter(todoMatches) : available;
  const shownSelected = todoFiltering ? selected.filter(todoMatches) : selected;
  const shownDailyAvailable = dailyFiltering ? sortedDailyAvailable.filter(dailyMatches) : sortedDailyAvailable;
  const shownDailySelected = dailyFiltering ? dailySelected.filter(dailyMatches) : dailySelected;

  function groupsOf(tasks) {
    const counts = new Map();
    tasks.forEach((t) => counts.set(spaceOf(t), (counts.get(spaceOf(t)) || 0) + 1));
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => (a.name === NO_SPACE) - (b.name === NO_SPACE) || a.name.localeCompare(b.name, 'fr'));
  }
  const todoPool = [...selected, ...available];
  const dailyPool = [...dailySelected, ...dailyAvailable];
  const resultText = (filtering, shown, total) =>
    filtering ? plural(shown, 'résultat') : plural(total, 'tâche');

  const todoSubmittedAt = selected.reduce(
    (max, t) => (t.validated_at && (!max || t.validated_at > max) ? t.validated_at : max),
    null
  );

  const dailyEnabled = validated || (platformAccessible && (dailyAvailable.length > 0 || dailySelected.length > 0));
  const currentStep = step === 'daily' && dailyEnabled ? 'daily' : step === 'todo' ? 'todo' : validated ? 'daily' : 'todo';

  const todoInfo = !tasksLoaded
    ? 'Chargement…'
    : validated
    ? `Validé à ${formatTime(todoSubmittedAt) || '—'} · ${plural(selected.length, 'tâche')}`
    : noTasksAvailable
      ? 'Aucune tâche assignée'
      : selected.length > 0
        ? `${plural(selected.length, 'tâche choisie')} · à valider`
        : 'Choisissez vos tâches du jour';
  const dailyInfo = !tasksLoaded
    ? 'Chargement…'
    : !dailyEnabled
    ? 'Disponible après la validation du To do'
    : dailyDirty
      ? 'Modifications non envoyées'
      : dailySubmittedAt
        ? `Envoyé à ${formatTime(dailySubmittedAt)} · ${plural(dailySelected.length, 'tâche')}`
        : 'À envoyer avant de partir';

  let todoHint = null;
  let todoHintTone = 'ok';
  if (tasksLoaded && noTasksAvailable) {
    todoHint = 'Aucune tâche ne vous est assignée pour le moment. Vous pouvez visiter librement toutes les pages de la plateforme.';
  } else if (validated) {
    todoHint = (
      <>
        To do validé. Vous pouvez encore <strong>ajouter (+) ou retirer (✕)</strong> des tâches : c'est enregistré aussitôt et repris
        dans votre Daily.
      </>
    );
  } else if (tasksLoaded && !platformAccessible) {
    todoHintTone = 'warn';
    todoHint = (
      <>
        Ajoutez au moins une tâche à <strong>« Mes tâches aujourd'hui »</strong> (bouton +, glisser ou double-clic) puis validez pour
        accéder au reste de l'application.
      </>
    );
  }

  const showAdminPreview = validated || dailySent.length > 0;
  const adminPreview = showAdminPreview && (
    <AdminPreview
      user={user}
      avatarUrl={avatarUrl}
      todoTasks={validated ? selected : []}
      todoSentAt={validated ? todoSubmittedAt : null}
      dailyTasks={dailySent}
      dailySentAt={dailySent.length > 0 ? dailySubmittedAt : null}
      dirty={dailyDirty}
      location={location}
      onCopy={handleCopy}
    />
  );

  const secondaryActions = (
    <>
      {platformAccessible && (
        <Link to="/workspace" className="btn-outline">
          <span className="day-label-long">Accéder à mon espace</span>
          <span className="day-label-short">Mon espace</span>
        </Link>
      )}
      <button type="button" className="btn-outline" onClick={() => setCreateOpen(true)}>
        <IconPlus /> Nouvelle tâche
      </button>
    </>
  );

  return (
    <EmployeeLayout
      title="Ma journée"
      breadcrumb={[{ label: 'Accueil', to: '/dashboard' }, { label: 'Ma journée' }]}
      subtitle={today}
    >
      <DayStepper
        step={currentStep}
        onChange={setStep}
        todoDone={validated}
        todoInfo={todoInfo}
        dailyEnabled={dailyEnabled}
        dailyInfo={dailyInfo}
        dailyWarn={dailyEnabled && dailyDirty}
      />

      {currentStep === 'todo' && (
        <div id="day-panel-todo" role="tabpanel" aria-labelledby="day-step-todo" className="day-panel">
          <DayTools
            hint={todoHint}
            hintTone={todoHintTone}
            search={
              noTasksAvailable
                ? null
                : {
                    query: todoQuery,
                    onQuery: setTodoQuery,
                    placeholder: 'Rechercher une tâche, un projet…',
                    label: 'Rechercher une tâche du To do',
                    resultText: resultText(todoFiltering, shownAvailable.length + shownSelected.length, todoPool.length),
                    groups: groupsOf(todoPool),
                    group: todoGroup,
                    onGroup: setTodoGroup,
                    total: todoPool.length,
                  }
            }
          />

          {!noTasksAvailable && (
            <DragDropTasks
              availableTasks={shownAvailable}
              selectedTasks={shownSelected}
              onUpdate={handleUpdate}
              onOpenTask={openTask}
              validated={false}
              availableTitle="Mes autres tâches"
              selectedTitle="Mes tâches aujourd'hui"
              selectedLabel="To do"
              selectedMarker="number"
              removeLabel="du To do"
              selectedTotal={todoFiltering ? selected.length : undefined}
              availableTotal={todoFiltering ? available.length : undefined}
              selectedEmptyLabel={todoFiltering ? 'Aucune tâche ne correspond.' : 'Ajoutez vos tâches du jour (bouton +, glisser ou double-clic).'}
              availableEmptyLabel={todoFiltering ? 'Aucune tâche ne correspond.' : 'Aucune tâche disponible.'}
              selectedHeader={
                <ListHeader
                  icon={<IconSun />}
                  tone="sun"
                  title="Mes tâches aujourd'hui"
                  sub={
                    validated
                      ? `Votre plan du jour, validé à ${formatTime(todoSubmittedAt) || '—'}.`
                      : "Choisissez les tâches que vous allez faire aujourd'hui."
                  }
                  status={
                    validated ? (
                      <StatusChip tone="ok">Validé à {formatTime(todoSubmittedAt) || '—'}</StatusChip>
                    ) : (
                      selected.length > 0 && <StatusChip tone="warn">À valider</StatusChip>
                    )
                  }
                />
              }
            />
          )}

          {adminPreview}

          <div className="day-actionbar">
            <div className="day-actionbar-secondary">{secondaryActions}</div>
            {!platformAccessible && (
              <button className="btn-primary" onClick={handleValidate} disabled={selected.length < 1 || isValidating}>
                {isValidating && <span className="btn-spinner" />}
                {isValidating ? 'Validation...' : 'Valider ma journée'}
              </button>
            )}
            {validated && dailyEnabled && (
              <button type="button" className="btn-primary" onClick={() => setStep('daily')}>
                Passer au Daily du soir <IconMoon />
              </button>
            )}
          </div>
        </div>
      )}

      {currentStep === 'daily' && (
        <div id="day-panel-daily" role="tabpanel" aria-labelledby="day-step-daily" className="day-panel">
          <DayTools
            hint={
              <>
                Votre To do est déjà dans le Daily. <strong>Retirez ce que vous n'avez pas fait</strong> (✕), ajoutez ce que vous avez
                fait en plus (+), puis envoyez.
              </>
            }
            search={{
              query: dailyQuery,
              onQuery: setDailyQuery,
              placeholder: 'Rechercher une tâche, un projet…',
              label: 'Rechercher une tâche du daily',
              resultText: resultText(dailyFiltering, shownDailyAvailable.length + shownDailySelected.length, dailyPool.length),
              groups: groupsOf(dailyPool),
              group: dailyGroup,
              onGroup: setDailyGroup,
              total: dailyPool.length,
            }}
          />

          <DragDropTasks
            availableTasks={shownDailyAvailable}
            selectedTasks={shownDailySelected}
            onUpdate={handleDailyUpdate}
            onOpenTask={openTask}
            validated={false}
            availableTitle="Autres tâches faites ?"
            selectedTitle="Faites aujourd'hui"
            selectedLabel="Daily"
            selectedMarker="check"
            removeLabel="du daily"
            noteFor={(task) => (todoIds.has(task.id) ? 'Retirée du Daily · ' : null)}
            selectedTotal={dailyFiltering ? dailySelected.length : undefined}
            availableTotal={dailyFiltering ? dailyAvailable.length : undefined}
            selectedEmptyLabel={dailyFiltering ? 'Aucune tâche ne correspond.' : 'Ajoutez ici les tâches faites (bouton +, glisser ou double-clic).'}
            availableEmptyLabel={dailyFiltering ? 'Aucune tâche ne correspond.' : 'Aucune tâche disponible.'}
            selectedHeader={
              <ListHeader
                icon={<IconDone />}
                tone="done"
                title="Faites aujourd'hui"
                sub="C'est la liste que l'admin recevra ce soir."
                status={
                  dailyDirty ? (
                    <StatusChip tone="warn">Modifications non envoyées</StatusChip>
                  ) : (
                    dailySubmittedAt && <StatusChip tone="ok">Envoyé à {formatTime(dailySubmittedAt)}</StatusChip>
                  )
                }
              />
            }
          />

          {adminPreview}

          <div className="day-actionbar">
            <div className="day-actionbar-secondary">{secondaryActions}</div>
            <span className={`day-actionbar-hint${dailyDirty ? ' day-actionbar-hint--warn' : ''}`} aria-live="polite">
              {dailyDirty ? 'Modifications non envoyées' : plural(dailySelected.length, 'tâche')}
            </span>
            <button type="button" className="btn-primary" onClick={handleValidateDaily} disabled={savingDaily}>
              {savingDaily ? <span className="btn-spinner" /> : <IconSend />}
              {savingDaily ? 'Envoi…' : 'Envoyer le daily'}
            </button>
          </div>
        </div>
      )}

      <NewTaskModal open={createOpen} onClose={() => setCreateOpen(false)} onCreated={handleTaskCreated} />
    </EmployeeLayout>
  );
}

export default MyDay;
