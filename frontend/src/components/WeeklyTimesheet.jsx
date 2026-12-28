import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as statsService from '../services/statsService';
import { formatDurationShort } from '../utils/formatters';
import { businessDayNow } from '../utils/businessDay';
import * as taskService from '../services/taskService';
import MultiSelectFilter from './MultiSelectFilter';
import { notifyError, notifySuccess } from '../utils/toast';
import {
  IconArrowLeft,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconPencil,
  IconTrash,
} from './icons';
import '../styles/weekly-connections.css';
import { toDatetimeLocal, datetimeLocalToIso } from '../utils/datetimeLocal';

function shiftDate(dateString, days) {
  const [y, m, d] = String(dateString).split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseLocal(dateString) {
  const [y, m, d] = String(dateString).split('-').map(Number);
  return new Date(y, m - 1, d);
}

function dayLabel(dateString) {
  const label = parseLocal(dateString).toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function rangeLabel(days) {
  if (!days || days.length === 0) return '';
  const first = parseLocal(days[0]);
  const last = parseLocal(days[days.length - 1]);
  const opts = { day: 'numeric', month: 'short' };
  return `${first.toLocaleDateString('fr-FR', opts)} – ${last.toLocaleDateString('fr-FR', opts)}`;
}

function clockTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export default function WeeklyTimesheet({ employee, project, initialWeek, onBack, readOnly = false }) {
  const navigate = useNavigate();
  const [weekStart, setWeekStart] = useState(initialWeek || businessDayNow());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [collapsed, setCollapsed] = useState(() => new Set());

  const load = useCallback(
    async (dateInWeek) => {
      setLoading(true);
      try {
        const result = project
          ? await statsService.getProjectTimelog(project.id, dateInWeek)
          : await statsService.getWeeklyTimelog(employee.id, dateInWeek);
        setData(result);
        setWeekStart(result.week_start_date);
      } catch (err) {
        notifyError(err.response?.data?.error || 'Impossible de charger le relevé de temps');
      } finally {
        setLoading(false);
      }
    },
    [employee?.id, project?.id]
  );

  useEffect(() => {
    load(initialWeek || businessDayNow());
  }, [load, initialWeek]);

  const [peopleFilter, setPeopleFilter] = useState([]);

  const peopleOptions = useMemo(() => {
    if (!project) return [];
    const byId = new Map();
    Object.values(data?.entries_by_day || {})
      .flat()
      .forEach((entry) => {
        const names = [...(entry.people || []), entry.employee_name];
        (entry.people_ids || []).forEach((id, index) => {
          if (id && !byId.has(id)) byId.set(id, names[index] || '');
        });
      });
    return [...byId.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  }, [project, data]);

  const view = useMemo(() => {
    if (!data || !project || peopleFilter.length === 0) return data;
    const entriesByDay = {};
    const totalsByDay = {};
    data.days.forEach((day) => {
      entriesByDay[day] = (data.entries_by_day[day] || []).filter((entry) =>
        (entry.people_ids || []).some((id) => peopleFilter.includes(id))
      );
      totalsByDay[day] = entriesByDay[day].reduce((sum, entry) => sum + entry.duration_seconds, 0);
    });
    return {
      ...data,
      entries_by_day: entriesByDay,
      totals_by_day: totalsByDay,
      total_seconds: Object.values(totalsByDay).reduce((sum, n) => sum + n, 0),
    };
  }, [data, project, peopleFilter]);

  const days = data?.days || [];
  const today = businessDayNow();
  const isCurrentWeek = days.includes(today);

  const entryCount = useMemo(
    () => days.reduce((sum, day) => sum + (view?.entries_by_day?.[day]?.length || 0), 0),
    [days, view]
  );

  const [editingEntry, setEditingEntry] = useState(null);
  const [savingEntry, setSavingEntry] = useState(false);

  async function saveEntry(event) {
    event.preventDefault();
    if (!editingEntry || savingEntry) return;
    setSavingEntry(true);
    try {
      await taskService.updateTimelogEntry(editingEntry.id, {
        start_time: datetimeLocalToIso(editingEntry.start),
        end_time: datetimeLocalToIso(editingEntry.end),
      });
      setEditingEntry(null);
      await load(weekStart);
      notifySuccess('Temps corrigé');
    } catch (err) {
      notifyError(err.response?.data?.error || 'Correction impossible');
    } finally {
      setSavingEntry(false);
    }
  }

  async function removeEntry(entry) {
    if (!window.confirm(`Supprimer ce temps sur « ${entry.task_title} » ?\n\nIl sera retiré du total.`)) return;
    try {
      await taskService.deleteTimelogEntry(entry.id);
      await load(weekStart);
      notifySuccess('Temps supprimé');
    } catch (err) {
      notifyError(err.response?.data?.error || 'Suppression impossible');
    }
  }

  function toggleDay(day) {
    setCollapsed((cur) => {
      const next = new Set(cur);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });
  }

  return (
    <section className="astat-panel wkc-panel">
      <header className="wkc-head wkc-head--detail">
        <div className="wkc-detail-identity">
          {onBack && (
            <button type="button" className="wkc-nav-btn" onClick={onBack} aria-label="Retour" title="Retour">
              <IconArrowLeft />
            </button>
          )}
          <div>
            <p className="astat-panel-eyebrow">
              Relevé de temps{project ? ` · projet${(data?.project?.path || []).length ? ` · ${data.project.path.join(' › ')}` : ''}` : ''}
            </p>
            <h2>{project ? data?.project?.name || project.name : data?.user?.full_name || employee.full_name}</h2>
          </div>
        </div>

        <div className="wkc-nav">
          <button
            type="button"
            className="wkc-nav-btn"
            onClick={() => load(shiftDate(weekStart, -7))}
            aria-label="Semaine précédente"
            title="Semaine précédente"
          >
            <IconChevronLeft />
          </button>
          <span className="wkc-nav-label">{rangeLabel(days)}</span>
          <button
            type="button"
            className="wkc-nav-btn"
            onClick={() => load(shiftDate(weekStart, 7))}
            aria-label="Semaine suivante"
            title="Semaine suivante"
          >
            <IconChevronRight />
          </button>
          <label className="wkc-jump" title="Aller à une semaine">
            <input
              type="date"
              value={weekStart}
              onChange={(e) => e.target.value && load(e.target.value)}
              aria-label="Aller à la semaine contenant cette date"
            />
          </label>
          <button
            type="button"
            className="wkc-today-btn"
            onClick={() => load(businessDayNow())}
            disabled={isCurrentWeek}
          >
            Cette semaine
          </button>
          {project && !readOnly && peopleOptions.length > 1 && (
            <MultiSelectFilter
              allLabel="Tous les employés"
              baseLabel="Employés"
              selected={peopleFilter}
              onChange={setPeopleFilter}
              options={peopleOptions}
              searchable
            />
          )}
          <span className="wkc-week-total">
            <IconClock /> {formatDurationShort(view?.total_seconds || 0)}
          </span>
        </div>
      </header>

      <div className="wkc-sheet">
        {loading && !data ? (
          <p className="wkc-empty">Chargement…</p>
        ) : entryCount === 0 ? (
          <p className="wkc-empty">
            {peopleFilter.length > 0
              ? 'Aucun temps des employés choisis sur ce projet cette semaine.'
              : 'Aucun temps enregistré sur cette semaine.'}
          </p>
        ) : (
          days.map((day) => {
            const entries = view.entries_by_day[day] || [];
            const open = !collapsed.has(day);
            return (
              <div key={day} className="wkc-day">
                <button
                  type="button"
                  className="wkc-day-head"
                  onClick={() => toggleDay(day)}
                  aria-expanded={open}
                >
                  <span className={`wkc-day-chevron${open ? ' wkc-day-chevron--open' : ''}`}>
                    <IconChevronDown />
                  </span>
                  <span className={`wkc-day-label${day === today ? ' wkc-day-label--today' : ''}`}>
                    {dayLabel(day)}
                  </span>
                  <span className="wkc-day-count">
                    {entries.length} {entries.length > 1 ? 'entrées' : 'entrée'}
                  </span>
                  {data.connection_by_day && (
                    <span className="wkc-day-connection" title="Temps de connexion ce jour-là">
                      <IconClock /> {formatDurationShort(data.connection_by_day[day] || 0)}
                    </span>
                  )}
                  <span className="wkc-day-total">{formatDurationShort(view.totals_by_day[day] || 0)}</span>
                </button>

                {open &&
                  (entries.length === 0 ? (
                    <p className="wkc-day-empty">Aucun temps ce jour-là.</p>
                  ) : (
                    <table className="wkc-sheet-table">
                      <thead>
                        <tr>
                          <th className="wkc-sheet-th-task">Tâche</th>
                          <th>Début</th>
                          <th>Fin</th>
                          <th>Temps</th>
                          {!readOnly && <th className="wkc-sheet-th-actions" aria-label="Actions" />}
                        </tr>
                      </thead>
                      <tbody>
                        {entries.map((entry) => (
                          <Fragment key={entry.id}>
                            <tr
                              className="wkc-sheet-row"
                              onClick={() => navigate(`/tasks/${entry.task_id}`)}
                              title="Ouvrir la tâche"
                            >
                              <td className="wkc-sheet-task">
                                <span className="wkc-sheet-title">{entry.task_title}</span>
                                {project
                                  ? entry.people?.length > 0 && (
                                      <span className="wkc-sheet-path wkc-sheet-people">{entry.people.join(', ')}</span>
                                    )
                                  : entry.path.length > 0 && (
                                      <span className="wkc-sheet-path">{entry.path.join(' › ')}</span>
                                    )}
                              </td>
                              <td className="wkc-sheet-time">{clockTime(entry.start_time)}</td>
                              <td className="wkc-sheet-time">
                                {entry.running ? (
                                  <span className="wkc-running">en cours</span>
                                ) : (
                                  clockTime(entry.end_time)
                                )}
                              </td>
                              <td className="wkc-sheet-duration">{formatDurationShort(entry.duration_seconds)}</td>
                              {!readOnly && (
                              <td className="wkc-sheet-actions" onClick={(e) => e.stopPropagation()}>
                                {!entry.running && (
                                  <button
                                    type="button"
                                    className="icon-link-btn wkc-sheet-action"
                                    onClick={() =>
                                      setEditingEntry({
                                        id: entry.id,
                                        start: toDatetimeLocal(entry.start_time),
                                        end: toDatetimeLocal(entry.end_time),
                                      })
                                    }
                                    aria-label="Corriger ce temps"
                                    title="Corriger les heures"
                                  >
                                    <IconPencil />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="icon-link-btn icon-link-btn--danger wkc-sheet-action"
                                  onClick={() => removeEntry(entry)}
                                  aria-label="Supprimer ce temps"
                                  title="Supprimer"
                                >
                                  <IconTrash />
                                </button>
                              </td>
                              )}
                            </tr>

                            {!readOnly && editingEntry?.id === entry.id && (
                              <tr className="wkc-sheet-edit-row">
                                <td colSpan={5}>
                                  <form className="wkc-sheet-edit" onSubmit={saveEntry}>
                                    <label>
                                      Début
                                      <input
                                        type="datetime-local"
                                        value={editingEntry.start}
                                        onChange={(e) =>
                                          setEditingEntry((c) => ({ ...c, start: e.target.value }))
                                        }
                                        required
                                      />
                                    </label>
                                    <label>
                                      Fin
                                      <input
                                        type="datetime-local"
                                        value={editingEntry.end}
                                        onChange={(e) =>
                                          setEditingEntry((c) => ({ ...c, end: e.target.value }))
                                        }
                                        required
                                      />
                                    </label>
                                    <div className="wkc-sheet-edit-actions">
                                      <button
                                        type="button"
                                        className="wkc-today-btn"
                                        onClick={() => setEditingEntry(null)}
                                      >
                                        Annuler
                                      </button>
                                      <button type="submit" className="btn-primary" disabled={savingEntry}>
                                        {savingEntry ? 'Enregistrement…' : 'Enregistrer'}
                                      </button>
                                    </div>
                                  </form>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        ))}
                      </tbody>
                    </table>
                  ))}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
