import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import * as taskService from '../services/taskService';
import * as dailyService from '../services/dailyService';
import DragDropTasks from '../components/DragDropTasks';
import EmployeeLayout from '../components/employee/EmployeeLayout';
import NewTaskModal from '../components/employee/NewTaskModal';
import { notifySuccess, notifyError } from '../utils/toast';
import useAuthStore from '../store/authStore';
import '../styles/daily.css';
import { groupByProject, shortProjectLabel } from '../utils/dailyGrouping';
import { IconSearch, IconPlus, IconCheck, IconSend } from '../components/icons';
import { matchesTerms } from '../utils/textSearch';
import { mergeFilteredMove } from '../utils/filteredDrag';

const isSelectable = (task) => task.status === 'VALIDEE' || task.status === 'EN_COURS';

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

function DayStepper({ step, onChange, todoDone, todoInfo, dailyEnabled, dailyInfo }) {
  const steps = [
    { id: 'todo', num: 1, label: 'To do du matin', info: todoInfo, done: todoDone, enabled: true },
    { id: 'daily', num: 2, label: 'Daily du soir', info: dailyInfo, done: false, enabled: dailyEnabled },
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
            className={`day-step${active ? ' day-step--active' : ''}${s.done ? ' day-step--done' : ''}`}
            onClick={() => onChange(s.id)}
          >
            <span className="day-step-dot" aria-hidden="true">{s.done ? <IconCheck /> : s.num}</span>
            <span className="day-step-text">
              <span className="day-step-label">
                {s.num} · {s.label}
              </span>
              <span className="day-step-info">{s.info}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function RecapCard({ title, tasks, sentAt, pending, location }) {
  return (
    <section className="day-recap" aria-label={title}>
      <h3 className="day-recap-title">
        {title} <span className="day-recap-meta">· {plural(tasks.length, 'tâche')}</span>
        {pending ? (
          <span className="day-recap-status day-recap-status--pending">Non envoyé</span>
        ) : (
          sentAt && <span className="day-recap-status">Envoyé le {formatSubmit(sentAt)}</span>
        )}
      </h3>
      {groupByProject(tasks).map((group) => (
        <div key={group.project} className="day-recap-group">
          <p className="day-recap-project" title={group.project}>
            {shortProjectLabel(group.project)}
          </p>
          <ul className="day-recap-list">
            {group.tasks.map((task) => (
              <li key={task.id}>
                <Link to={`/tasks/${task.id}`} state={{ backgroundLocation: location }} className="daily-recap-link">
                  {task.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function TaskSearch({ value, onChange, hidden, placeholder, label }) {
  return (
    <div className="myday-search">
      <div className="filter-search">
        <IconSearch />
        <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} />
      </div>
      {value.trim() && (
        <span className="myday-search-info">
          {hidden > 0 ? `${hidden} tâche${hidden > 1 ? 's' : ''} masquée${hidden > 1 ? 's' : ''} par la recherche` : 'Toutes les tâches correspondent'}
        </span>
      )}
    </div>
  );
}

function MyDay() {
  const now = new Date();
  const today = now.toLocaleDateString('fr-FR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const todayShort = now.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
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
  const [dailyDirty, setDailyDirty] = useState(false);
  const [savingDaily, setSavingDaily] = useState(false);
  const [dailySubmittedAt, setDailySubmittedAt] = useState(null);
  const [todoQuery, setTodoQuery] = useState('');
  const [dailyQuery, setDailyQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [step, setStep] = useState(null);
  const taskMatches = (task, query) =>
    matchesTerms([task.title, task.space_name, task.folder_name, task.list_name], query);
  const todoMatches = (task) => taskMatches(task, todoQuery);
  const dailyMatches = (task) => taskMatches(task, dailyQuery);
  const todoSaveRef = useRef({ running: false, next: null });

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

  function addToDaily(tasks) {
    if (tasks.length === 0) return;
    const ids = new Set(tasks.map((t) => t.id));
    setDailySelected((cur) => {
      const present = new Set(cur.map((t) => t.id));
      return [...cur, ...tasks.filter((t) => !present.has(t.id))];
    });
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

  function handleUpdate({ available: filteredAvailable, selected: filteredSelected }) {
    const newAvailable = todoQuery ? mergeFilteredMove(available, filteredAvailable, todoMatches) : filteredAvailable;
    const newSelected = todoQuery ? mergeFilteredMove(selected, filteredSelected, todoMatches) : filteredSelected;
    const before = new Set(selected.map((t) => t.id));
    setAvailable(newAvailable);
    setSelected(newSelected);
    if (validated) {
      queueTodoSave(newSelected.map((t) => t.id));
      addToDaily(newSelected.filter((t) => !before.has(t.id)));
    }
  }

  useEffect(() => {
    let cancelled = false;
    dailyService
      .getMyDailyDone()
      .then((data) => {
        if (cancelled) return;
        setDailySelected(data.done || []);
        setDailyAvailable(data.available || []);
        setDailySubmittedAt((data.done || [])[0]?.created_at || null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  function handleDailyUpdate({ available: filteredAvailable, selected: filteredSelected }) {
    setDailyAvailable(dailyQuery ? mergeFilteredMove(dailyAvailable, filteredAvailable, dailyMatches) : filteredAvailable);
    setDailySelected(dailyQuery ? mergeFilteredMove(dailySelected, filteredSelected, dailyMatches) : filteredSelected);
    setDailyDirty(true);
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
      await dailyService.saveMyDailyDone({ task_ids: dailySelected.map((t) => t.id) });
      setDailyDirty(false);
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

  const shownAvailable = todoQuery ? available.filter(todoMatches) : available;
  const shownSelected = todoQuery ? selected.filter(todoMatches) : selected;
  const shownDailyAvailable = dailyQuery ? dailyAvailable.filter(dailyMatches) : dailyAvailable;
  const shownDailySelected = dailyQuery ? dailySelected.filter(dailyMatches) : dailySelected;
  const todoHidden = available.length + selected.length - shownAvailable.length - shownSelected.length;
  const dailyHidden = dailyAvailable.length + dailySelected.length - shownDailyAvailable.length - shownDailySelected.length;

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

  const secondaryActions = (
    <>
      {platformAccessible && (
        <Link to="/workspace" className="btn-outline">
          Accéder à mon espace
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
      />

      {currentStep === 'todo' && (
        <div id="day-panel-todo" role="tabpanel" aria-labelledby="day-step-todo" className="day-panel">
          {tasksLoaded && !platformAccessible && (
            <div className="info-banner">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
                <path d="M12 8v5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <circle cx="12" cy="16" r="1" fill="currentColor" />
              </svg>
              <span>
                Ajoutez au moins une tâche à <strong>« Mes tâches aujourd'hui »</strong> (bouton +, glisser ou
                double-clic) puis validez pour accéder au reste de l'application.
              </span>
            </div>
          )}

          {tasksLoaded && noTasksAvailable && (
            <div className="info-banner info-banner--success">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
                <path d="M8.5 12.5l2.5 2.5 4.5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>
                Aucune tâche ne vous est assignée pour le moment. Vous pouvez visiter librement toutes les pages de la
                plateforme.
              </span>
            </div>
          )}

          {validated && (
            <div className="info-banner info-banner--success">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
                <path d="M8.5 12.5l2.5 2.5 4.5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>
                To do validé. Vous pouvez encore ajouter ou retirer des tâches : c'est enregistré aussitôt et repris
                dans votre Daily.
              </span>
            </div>
          )}

          {!noTasksAvailable && (
            <>
              <TaskSearch
                value={todoQuery}
                onChange={setTodoQuery}
                hidden={todoHidden}
                placeholder="Rechercher dans mes tâches du jour…"
                label="Rechercher une tâche du To Do"
              />
              <DragDropTasks
                availableTasks={shownAvailable}
                selectedTasks={shownSelected}
                onUpdate={handleUpdate}
                onOpenTask={openTask}
                validated={false}
              />
            </>
          )}

          {validated && selected.length > 0 && (
            <RecapCard title={`To do du ${todayShort}`} tasks={selected} sentAt={todoSubmittedAt} location={location} />
          )}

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
                Passer au Daily du soir
              </button>
            )}
          </div>
        </div>
      )}

      {currentStep === 'daily' && (
        <div id="day-panel-daily" role="tabpanel" aria-labelledby="day-step-daily" className="day-panel">
          <div className="info-banner info-banner--success">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
              <path d="M8.5 12.5l2.5 2.5 4.5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>
              Votre To do est déjà dans le Daily. <strong>Retirez ce que vous n'avez pas fait</strong>, ajoutez ce que
              vous avez fait en plus, puis envoyez.
            </span>
          </div>

          <TaskSearch
            value={dailyQuery}
            onChange={setDailyQuery}
            hidden={dailyHidden}
            placeholder="Rechercher dans le daily…"
            label="Rechercher une tâche du daily"
          />
          <DragDropTasks
            availableTasks={shownDailyAvailable}
            selectedTasks={shownDailySelected}
            onUpdate={handleDailyUpdate}
            onOpenTask={openTask}
            validated={false}
            availableTitle="Autres tâches faites ?"
            selectedTitle="Faites aujourd'hui (Daily)"
            selectedEmptyLabel="Ajoutez ici les tâches faites (bouton +, glisser ou double-clic)."
          />

          {dailySelected.length > 0 && (
            <RecapCard
              title={`Daily du ${todayShort}`}
              tasks={dailySelected}
              sentAt={dailySubmittedAt}
              pending={dailyDirty || !dailySubmittedAt}
              location={location}
            />
          )}

          <div className="day-actionbar">
            <div className="day-actionbar-secondary">{secondaryActions}</div>
            <span className="day-actionbar-hint" aria-live="polite">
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
